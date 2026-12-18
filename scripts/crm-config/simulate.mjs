/**
 * Offline simulation of inbound messages against the live automation set.
 *
 *   node scripts/crm-config/simulate.mjs              # all cases
 *   node scripts/crm-config/simulate.mjs --collisions # only problems
 *   node scripts/crm-config/simulate.mjs "cctv quote" # one message
 *
 * Reads backups/latest.json, so run backup.mjs first. For every message it
 * applies the engine's real matching rules (mirrored in lib/match.mjs and
 * hash-guarded against engine.ts), picks the winning priority tier, then
 * walks each winner's step tree to see what it would actually send.
 *
 * A case is a PROBLEM when two or more automations would both reply, or
 * when a menu row or button would get no reply at all.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readLatest } from './backup.mjs'
import { checkParity, triggerMatches, pickByKeywordPriority, evaluateCondition } from './lib/match.mjs'
import { buildSteps } from './lib/build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

/**
 * Merge one or more proposed config files into the live snapshot, so a
 * branch can be checked for collisions BEFORE it is written. An entry
 * whose name already exists replaces the live one, exactly as
 * apply-automations.mjs would.
 */
function mergeProposed(data, configPaths) {
  for (const rel of configPaths) {
    const file = path.isAbsolute(rel) ? rel : path.join(HERE, rel)
    const { automations: specs = [] } = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const spec of specs) {
      const existing = data.automations.find((a) => a.name === spec.name)
      const id = existing?.id ?? `proposed:${spec.name}`
      if (existing) {
        data.automation_steps = data.automation_steps.filter((s) => s.automation_id !== id)
        Object.assign(existing, {
          trigger_type: 'keyword_match',
          trigger_config: {
            keywords: spec.trigger.keywords,
            match_type: spec.trigger.match_type ?? 'word',
            ...(spec.trigger.priority ? { priority: spec.trigger.priority } : {}),
          },
          is_active: spec.is_active ?? true,
        })
      } else {
        data.automations.push({
          id,
          name: spec.name,
          trigger_type: 'keyword_match',
          trigger_config: {
            keywords: spec.trigger.keywords,
            match_type: spec.trigger.match_type ?? 'word',
            ...(spec.trigger.priority ? { priority: spec.trigger.priority } : {}),
          },
          is_active: spec.is_active ?? true,
        })
      }
      // Tag ids don't matter offline; only the shape of the tree does.
      data.automation_steps.push(...buildSteps(id, spec, (name) => `tag:${name}`))
    }
  }
}

// Tag states a real contact can be in when the message arrives.
const TAG_STATES = [
  ['no tags', []],
  ['Studio Customer', ['Studio Customer']],
  ['Studio Owner', ['Studio Owner']],
  ['SmartNest', ['New AioT', 'SmartNest']],
]

/**
 * Typed messages worth checking. The contested words come from the
 * 2026-10-31 narrowing recorded in CUSTOMIZATIONS.md, plus the new
 * GooTo / QE Bill vocabulary.
 */
const TYPED = [
  // greetings
  'hi', 'Hello', 'hey there', 'namaste', 'good morning', 'menu', 'start',
  // studio
  'I need a wedding photographer', 'pre-wedding shoot', 'birthday photos',
  'need a shoot for my restaurant', 'I am a photographer', 'studio website',
  // smartnest
  'CCTV for my shop', 'cctv amc', 'how much does cctv cost', 'camera not working',
  'CCTV for my apartment', 'CCTV for my marriage hall',
  // marketing
  'digital marketing', 'google ads', 'real estate marketing', 'need more leads',
  // the contested ones
  'cctv quote', 'please send a quote', 'quotation for cctv',
  'I want a quotation', 'quotation software', 'corporate event', 'product launch',
  // gooto
  'gooto', 'gooto.live', 'live streaming for my wedding', 'wedding live stream',
  'stream my event online', 'I run a streaming agency', 'webcast',
  // qe bill
  'qe bill', 'qebill', 'gst billing software', 'invoice software',
  'delivery challan', 'proforma invoice', 'free billing app', 'is it really free',
  // other products
  'my pg hub', 'pg management software', 'rollcast', 'thermal printer',
  'pocket crm', 'edusms', 'need a mobile app', 'build me a website',
  // nothing should match
  'thanks', 'ok', 'please call me tomorrow at 5',
]

function stepTree(steps) {
  const byParent = new Map()
  for (const s of steps) {
    const key = s.parent_step_id ?? `root:${s.branch ?? 'null'}`
    const k = s.parent_step_id ? `${s.parent_step_id}:${s.branch ?? 'yes'}` : 'root'
    const bucket = byParent.get(k) ?? []
    bucket.push(s)
    byParent.set(k, bucket)
    void key
  }
  for (const bucket of byParent.values()) bucket.sort((a, b) => a.position - b.position)
  return byParent
}

/** Walk the tree the way executeStepsFrom does and collect what happens. */
function walk(tree, scope, ctx, out, depth = 0) {
  if (depth > 40) return
  for (const step of tree.get(scope) ?? []) {
    if (step.step_type === 'condition') {
      const taken = evaluateCondition(step.step_config, ctx)
      if (taken === null) {
        out.undecidable.push(step.step_config.subject)
        continue
      }
      walk(tree, `${step.id}:${taken ? 'yes' : 'no'}`, ctx, out, depth + 1)
      continue
    }
    if (step.step_type === 'add_tag') out.tags.push(step.step_config.tag_id)
    if (step.step_type === 'send_message' || step.step_type === 'send_buttons') {
      out.sends.push(step.step_config.kind ?? 'text')
    }
  }
}

function run(data, messageText, tagNames, interactiveReplyId = undefined) {
  const tagIds = data.tags.filter((t) => tagNames.includes(t.name)).map((t) => t.id)
  const ctx = { message_text: messageText, interactive_reply_id: interactiveReplyId }

  const matched = data.automations.filter((a) => a.is_active && triggerMatches(a, ctx))
  const winners = pickByKeywordPriority(matched)

  return winners.map((a) => {
    const steps = data.automation_steps.filter((s) => s.automation_id === a.id)
    const out = { sends: [], tags: [], undecidable: [] }
    walk(stepTree(steps), 'root', { messageText, tagIds }, out)
    return { name: a.name, replies: out.sends.length > 0, out }
  })
}

/** Apply config/edits.json silence words in memory, as add-silence.mjs would. */
function mergeSilence(data, configPaths) {
  for (const rel of configPaths) {
    const file = path.isAbsolute(rel) ? rel : path.join(HERE, rel)
    const { silence = [] } = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const edit of silence) {
      const automation = data.automations.find((a) => a.name === edit.automation)
      if (!automation) throw new Error(`no automation named "${edit.automation}"`)
      const steps = data.automation_steps.filter((s) => s.automation_id === automation.id)
      const already = new Set(
        steps
          .filter((s) => s.step_type === 'condition' && s.step_config?.subject === 'message_content')
          .map((s) => String(s.step_config.value).toLowerCase()),
      )
      const missing = edit.words.filter((w) => !already.has(w.toLowerCase()))
      if (!missing.length) continue

      const ids = missing.map((_, i) => `silence:${automation.id}:${i}`)
      missing.forEach((word, i) => {
        data.automation_steps.push({
          id: ids[i],
          automation_id: automation.id,
          parent_step_id: i === 0 ? null : ids[i - 1],
          branch: i === 0 ? null : 'no',
          step_type: 'condition',
          step_config: { subject: 'message_content', value: word },
          position: 0,
        })
      })
      const tail = ids[ids.length - 1]
      for (const s of steps) {
        if (!s.parent_step_id) {
          s.parent_step_id = tail
          s.branch = 'no'
        }
      }
    }
  }
}

/** Every button label and list-row title currently in the estate — i.e. every tap. */
function tapCorpus(data) {
  const taps = new Map()
  for (const s of data.automation_steps) {
    const c = s.step_config ?? {}
    for (const b of c.buttons ?? []) taps.set(b.title, 'button')
    for (const sec of c.sections ?? []) for (const r of sec.rows ?? []) taps.set(r.title, 'row')
  }
  return [...taps.entries()]
}

// ---------------------------------------------------------------------------

checkParity()
const data = readLatest()

const argv = process.argv.slice(2)
const onlyProblems = argv.includes('--collisions')
const proposed = argv.filter((a) => a.startsWith('--with=')).map((a) => a.slice('--with='.length))
const silenceCfg = argv.filter((a) => a.startsWith('--silence=')).map((a) => a.slice('--silence='.length))
if (proposed.length) {
  mergeProposed(data, proposed)
  console.log(`Simulating with proposed: ${proposed.join(', ')}`)
}
if (silenceCfg.length) {
  mergeSilence(data, silenceCfg)
  console.log(`Simulating with silence edits: ${silenceCfg.join(', ')}`)
}
if (proposed.length || silenceCfg.length) console.log()
const single = argv.find((a) => !a.startsWith('--'))

const cases = single
  ? [[single, 'typed']]
  : [...TYPED.map((t) => [t, 'typed']), ...tapCorpus(data)]

const lines = []
let problems = 0

for (const [message, kind] of cases) {
  for (const [stateName, tagNames] of TAG_STATES) {
    const results = run(data, message, tagNames)
    const replying = results.filter((r) => r.replies)
    const silenced = results.filter((r) => !r.replies)

    let flag = ''
    if (replying.length > 1) flag = 'COLLISION'
    else if (replying.length === 0 && kind !== 'typed') flag = 'NO REPLY'
    else if (replying.length === 0 && results.length > 0) flag = 'all silenced'
    if (flag === 'COLLISION' || flag === 'NO REPLY') problems++

    if (onlyProblems && !flag) continue

    const desc =
      replying.map((r) => r.name).join(' + ') ||
      (silenced.length ? `(matched but silent: ${silenced.map((r) => r.name).join(', ')})` : '—')
    lines.push(`${(flag || '').padEnd(10)} ${kind.padEnd(6)} [${stateName.padEnd(15)}] "${message}" → ${desc}`)
  }
}

console.log(lines.join('\n'))
console.log(`\n${cases.length} messages × ${TAG_STATES.length} tag states — ${problems} problem(s)`)

fs.mkdirSync(path.join(HERE, 'out'), { recursive: true })
fs.writeFileSync(
  path.join(HERE, 'out', 'latest-simulation.txt'),
  `${new Date().toISOString()}\n\n${lines.join('\n')}\n\n${problems} problem(s)\n`,
)

process.exitCode = problems > 0 && !single ? 1 : 0
