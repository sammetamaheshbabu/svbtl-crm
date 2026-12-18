/**
 * Show the most recent automation runs, newest first.
 *
 *   node scripts/crm-config/watch-logs.mjs          # last 15
 *   node scripts/crm-config/watch-logs.mjs 40       # last 40
 *
 * Use it right after a live test from a handset: it tells you which
 * automation fired, how many steps ran, and the Meta error if a send
 * failed. Read-only.
 */
import { select } from './lib/db.mjs'

const limit = Number(process.argv[2]) || 15

const [logs, automations] = await Promise.all([
  select('automation_logs', `select=*&order=created_at.desc&limit=${limit}`),
  select('automations', 'select=id,name'),
])
const name = Object.fromEntries(automations.map((a) => [a.id, a.name]))

if (!logs.length) {
  console.log('No automation runs recorded yet.')
  process.exit(0)
}

for (const l of logs.reverse()) {
  const when = new Date(l.created_at).toLocaleString()
  const mark = l.status === 'success' ? '✓' : l.status === 'partial' ? '!' : '✗'
  // steps_executed is a JSON array of per-step records, not a count.
  const steps = Array.isArray(l.steps_executed) ? l.steps_executed : []
  const sent = steps.filter((x) => String(x.step_type ?? '').startsWith('send_')).length
  const reply = sent ? `replied (${sent})` : 'silent'
  console.log(
    `${mark} ${when}  ${(name[l.automation_id] ?? l.automation_id).padEnd(32)} ` +
      `${String(steps.length).padStart(2)} steps  ${reply.padEnd(12)} ${l.status}`,
  )
  if (l.error_message) console.log(`    ↳ ${l.error_message}`)
}
