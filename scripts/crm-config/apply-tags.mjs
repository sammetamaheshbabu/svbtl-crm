/**
 * Create the tags in config/tags.json that don't exist yet.
 *
 *   node scripts/crm-config/apply-tags.mjs             # dry run (default)
 *   node scripts/crm-config/apply-tags.mjs --confirm   # write
 *
 * Additive and idempotent: a tag whose name already exists is left exactly
 * as it is, colour included. Nothing is ever renamed or deleted here.
 * --confirm takes a fresh backup first.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { select, insert, accountContext, PROJECT } from './lib/db.mjs'
import { backup } from './backup.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const confirm = process.argv.includes('--confirm')

const { tags: wanted } = JSON.parse(
  fs.readFileSync(path.join(HERE, 'config', 'tags.json'), 'utf8'),
)

const existing = await select('tags', 'select=id,name,color&order=name.asc')
const byName = new Map(existing.map((t) => [t.name.toLowerCase(), t]))

const toCreate = wanted.filter((t) => !byName.has(t.name.toLowerCase()))
const alreadyThere = wanted.filter((t) => byName.has(t.name.toLowerCase()))

console.log(`Project: ${PROJECT}`)
console.log(`Tags now: ${existing.length}\n`)

for (const t of alreadyThere) {
  const live = byName.get(t.name.toLowerCase())
  const note = live.color === t.color ? '' : `  (colour differs: live ${live.color}, left alone)`
  console.log(`  = ${t.name}${note}`)
}
for (const t of toCreate) console.log(`  + ${t.name}  ${t.color}`)

if (toCreate.length === 0) {
  console.log('\nNothing to create.')
  process.exit(0)
}

if (!confirm) {
  console.log(`\nDRY RUN — would create ${toCreate.length} tag(s).`)
  console.log('Re-run with --confirm to write.')
  process.exit(0)
}

console.log('\nBacking up first…')
const { file } = await backup({ quiet: true })
console.log(`  ${path.basename(file)}`)

const ctx = await accountContext()
const created = await insert(
  'tags',
  toCreate.map((t) => ({ name: t.name, color: t.color, ...ctx })),
)

console.log(`\nCreated ${created.length} tag(s). Total now ${existing.length + created.length}.`)
for (const t of created) console.log(`  ✓ ${t.name}`)
