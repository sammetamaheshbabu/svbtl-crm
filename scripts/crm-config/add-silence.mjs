/**
 * Add "stay silent when the message mentions X" conditions to automations
 * that already exist, without rewriting their replies.
 *
 *   node scripts/crm-config/add-silence.mjs config/edits.json
 *   node scripts/crm-config/add-silence.mjs config/edits.json --confirm
 *
 * The estate's idiom is a chain of `message_content` conditions, each
 * continuing down its own "no" branch, with the real steps at the bottom.
 * This prepends new links to that chain: the new conditions become the
 * root, and whatever was at the root is re-parented under the last one's
 * "no" branch, keeping its order.
 *
 * Idempotent — a word already somewhere in the automation's conditions is
 * skipped, so re-running adds nothing.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { select, insert, update, PROJECT } from './lib/db.mjs'
import { backup } from './backup.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const confirm = args.includes('--confirm')
const configArg = args.find((a) => !a.startsWith('--'))

if (!configArg) {
  console.error('Usage: node scripts/crm-config/add-silence.mjs <config.json> [--confirm]')
  process.exit(2)
}

const configPath = path.isAbsolute(configArg) ? configArg : path.join(HERE, configArg)
const { silence = [] } = JSON.parse(fs.readFileSync(configPath, 'utf8'))

const automations = await select('automations', 'select=id,name')
const byName = new Map(automations.map((a) => [a.name, a]))

console.log(`Project: ${PROJECT}\n`)

const work = []
for (const edit of silence) {
  const automation = byName.get(edit.automation)
  if (!automation) {
    console.error(`  ✗ no automation named "${edit.automation}"`)
    process.exit(1)
  }
  const steps = await select(
    'automation_steps',
    `select=id,parent_step_id,branch,step_type,step_config,position&automation_id=eq.${automation.id}`,
  )
  const already = new Set(
    steps
      .filter((s) => s.step_type === 'condition' && s.step_config?.subject === 'message_content')
      .map((s) => String(s.step_config.value).toLowerCase()),
  )
  const missing = edit.words.filter((w) => !already.has(w.toLowerCase()))
  const roots = steps.filter((s) => !s.parent_step_id).sort((a, b) => a.position - b.position)

  if (missing.length === 0) {
    console.log(`  = ${edit.automation}  (all ${edit.words.length} already there)`)
    continue
  }
  console.log(`  ~ ${edit.automation}`)
  console.log(`      + silent on: ${missing.join(', ')}`)
  console.log(`      ${roots.length} root step(s) move under the new chain`)
  work.push({ automation, missing, roots })
}

if (work.length === 0) {
  console.log('\nNothing to change.')
  process.exit(0)
}

if (!confirm) {
  console.log(`\nDRY RUN — ${work.length} automation(s) would change.`)
  console.log('Re-run with --confirm to write.')
  process.exit(0)
}

console.log('\nBacking up first…')
const { file } = await backup({ quiet: true })
console.log(`  ${path.basename(file)}\n`)

for (const { automation, missing, roots } of work) {
  // Build the new chain: c0 -no-> c1 -no-> … -no-> (old roots)
  const ids = missing.map(() => crypto.randomUUID())
  const rows = missing.map((word, i) => ({
    id: ids[i],
    automation_id: automation.id,
    parent_step_id: i === 0 ? null : ids[i - 1],
    branch: i === 0 ? null : 'no',
    step_type: 'condition',
    step_config: { subject: 'message_content', value: word },
    position: 0,
  }))
  await insert('automation_steps', rows)

  const tail = ids[ids.length - 1]
  for (const root of roots) {
    await update('automation_steps', `id=eq.${root.id}`, {
      parent_step_id: tail,
      branch: 'no',
    })
  }
  console.log(`  ✓ ${automation.name}  (+${missing.length} conditions)`)
}

console.log(`\nDone. ${work.length} automation(s) changed.`)
