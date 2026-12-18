/**
 * Create or update automations from a config file.
 *
 *   node scripts/crm-config/apply-automations.mjs config/gooto.json
 *   node scripts/crm-config/apply-automations.mjs config/gooto.json --confirm
 *
 * Dry run by default: prints what would change and validates every reply
 * against WhatsApp's limits. --confirm backs up first, then writes.
 *
 * Matching is by automation NAME. An existing automation has its trigger
 * updated and its steps replaced wholesale; a new one is created. Nothing
 * is ever deleted — to retire an automation set "is_active": false.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { select, insert, update, deleteWhere, accountContext, PROJECT } from './lib/db.mjs'
import { backup } from './backup.mjs'
import { buildSteps, validateSend } from './lib/build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const confirm = args.includes('--confirm')
const configArg = args.find((a) => !a.startsWith('--'))

if (!configArg) {
  console.error('Usage: node scripts/crm-config/apply-automations.mjs <config.json> [--confirm]')
  process.exit(2)
}

const configPath = path.isAbsolute(configArg) ? configArg : path.join(HERE, configArg)
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
const specs = config.automations ?? []

// --- validate before touching anything -------------------------------------

const errors = []
for (const spec of specs) {
  if (!spec.name) errors.push('an automation has no name')
  if (spec.send) validateSend(spec.send, spec.name, errors)
  for (const side of ['yes', 'no']) {
    const arm = spec.branch_on_any_tag?.[side]
    if (arm?.send) validateSend(arm.send, `${spec.name} (${side} branch)`, errors)
  }
  if (!spec.send && !spec.branch_on_any_tag && !spec.keep_steps && !(spec.add_tags ?? []).length) {
    errors.push(`${spec.name}: no send and no add_tags — set keep_steps if that is deliberate`)
  }
  if (spec.trigger && !spec.trigger.keywords?.length) {
    errors.push(`${spec.name}: trigger has no keywords`)
  }
}
const names = specs.map((s) => s.name)
if (new Set(names).size !== names.length) errors.push('duplicate automation names in this config')

if (errors.length) {
  console.error('Config is invalid:\n')
  for (const e of errors) console.error(`  ✗ ${e}`)
  process.exit(1)
}

// --- resolve against live state --------------------------------------------

const [liveAutomations, liveTags] = await Promise.all([
  select('automations', 'select=id,name,trigger_type,trigger_config,is_active'),
  select('tags', 'select=id,name'),
])

const tagByName = new Map(liveTags.map((t) => [t.name.toLowerCase(), t.id]))
const tagId = (name) => {
  const id = tagByName.get(name.toLowerCase())
  if (!id) throw new Error(`Tag "${name}" does not exist — run apply-tags.mjs first`)
  return id
}
for (const spec of specs) for (const t of spec.add_tags ?? []) tagId(t)

const byName = new Map(liveAutomations.map((a) => [a.name, a]))

console.log(`Project: ${PROJECT}`)
console.log(`Config:  ${path.relative(process.cwd(), configPath)}`)
console.log(`Live automations: ${liveAutomations.length}\n`)

const creating = specs.filter((s) => !byName.has(s.name))
const updating = specs.filter((s) => byName.has(s.name))

for (const s of creating) {
  const send = s.send ?? s.branch_on_any_tag?.no?.send
  const kind = s.branch_on_any_tag
    ? 'any-tag split'
    : send?.sections
      ? 'list'
      : send?.buttons
        ? 'buttons'
        : 'text'
  const silence = s.silence_if?.length ? `, silent on ${s.silence_if.length} word(s)` : ''
  console.log(`  + ${s.name}`)
  console.log(`      ${s.trigger?.keywords.length ?? 0} keyword(s), ${s.trigger?.priority ?? 'normal'}, ${kind} reply${silence}`)
}
for (const s of updating) {
  console.log(`  ~ ${s.name}  ${s.keep_steps ? '(trigger/active only)' : '(trigger + steps replaced)'}`)
}

if (!confirm) {
  console.log(`\nDRY RUN — ${creating.length} to create, ${updating.length} to update.`)
  console.log('Re-run with --confirm to write.')
  process.exit(0)
}

// --- write -----------------------------------------------------------------

console.log('\nBacking up first…')
const { file } = await backup({ quiet: true })
console.log(`  ${path.basename(file)}\n`)

const ctx = await accountContext()

for (const spec of specs) {
  const triggerConfig = {
    keywords: spec.trigger.keywords,
    match_type: spec.trigger.match_type ?? 'word',
    ...(spec.trigger.priority ? { priority: spec.trigger.priority } : {}),
  }

  let id = byName.get(spec.name)?.id
  if (id) {
    await update('automations', `id=eq.${id}`, {
      trigger_type: 'keyword_match',
      trigger_config: triggerConfig,
      is_active: spec.is_active ?? true,
      description: spec.description ?? null,
    })
    if (spec.keep_steps) {
      console.log(`  ✓ ${spec.name}  (trigger/active only, steps untouched)`)
      continue
    }
    // Steps are replaced wholesale, so no child can be left orphaned.
    await deleteWhere('automation_steps', `automation_id=eq.${id}`)
  } else {
    const [created] = await insert('automations', [
      {
        name: spec.name,
        description: spec.description ?? null,
        trigger_type: 'keyword_match',
        trigger_config: triggerConfig,
        is_active: spec.is_active ?? true,
        ...ctx,
      },
    ])
    id = created.id
  }

  const rows = buildSteps(id, spec, tagId)
  if (rows.length) await insert('automation_steps', rows)
  console.log(`  ✓ ${spec.name}  (${rows.length} steps)`)
}

console.log(`\nDone. ${creating.length} created, ${updating.length} updated.`)
