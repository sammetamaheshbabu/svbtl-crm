/**
 * Full backup of everything the CRM-config scripts can change.
 *
 *   node scripts/crm-config/backup.mjs
 *
 * Writes backups/crm-config-<ISO>.json and refreshes backups/latest.json,
 * which simulate.mjs and the apply scripts read. Run this before every
 * write — the apply scripts call it themselves.
 */
import fs from 'node:fs'
import path from 'node:path'
import { select, REPO_ROOT, PROJECT } from './lib/db.mjs'

const TABLES = [
  ['automations', 'select=*&order=name.asc'],
  ['automation_steps', 'select=*&order=automation_id.asc,position.asc'],
  ['tags', 'select=*&order=name.asc'],
  ['quick_replies', 'select=*&order=title.asc'],
  ['message_templates', 'select=*'],
  ['flows', 'select=*'],
  ['flow_nodes', 'select=*'],
]

export async function backup({ quiet = false } = {}) {
  const dir = path.join(REPO_ROOT, 'backups')
  fs.mkdirSync(dir, { recursive: true })

  const data = { taken_at: new Date().toISOString(), project: PROJECT }
  for (const [table, query] of TABLES) {
    data[table] = await select(table, query)
    if (!quiet) console.log(`  ${table.padEnd(20)} ${data[table].length} rows`)
  }

  const stamp = data.taken_at.replace(/[:.]/g, '-')
  const file = path.join(dir, `crm-config-${stamp}.json`)
  const json = JSON.stringify(data, null, 2)
  fs.writeFileSync(file, json)
  fs.writeFileSync(path.join(dir, 'latest.json'), json)
  if (!quiet) console.log(`\nWritten: ${file}`)
  return { file, data }
}

export function readLatest() {
  const file = path.join(REPO_ROOT, 'backups', 'latest.json')
  if (!fs.existsSync(file)) {
    throw new Error('backups/latest.json missing — run: node scripts/crm-config/backup.mjs')
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

import { pathToFileURL } from 'node:url'

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`Backing up ${PROJECT}\n`)
  await backup()
}
