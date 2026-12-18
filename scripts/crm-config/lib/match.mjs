/**
 * The automation engine's matching rules, mirrored for offline simulation.
 *
 * These are copies of pure functions in src/lib/automations/engine.ts. They
 * cannot be imported directly — engine.ts is TypeScript with `@/` path
 * aliases and pulls in the Supabase admin client at module load — so they
 * are duplicated here and guarded by checkParity(), which hashes the real
 * source and fails loudly if the engine's logic changes underneath us.
 *
 * Mirrored from engine.ts:
 *   matchesWholeWord        (whole-word keyword test, issue #409)
 *   triggerMatches          (keyword_match + interactive_reply branches)
 *   pickByKeywordPriority   (SVBTL fork: normal > low > lowest)
 *   evaluateCondition       (message_content / tag_presence / any_tag only)
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { REPO_ROOT } from './db.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ENGINE = path.join(REPO_ROOT, 'src', 'lib', 'automations', 'engine.ts')
const PARITY_FILE = path.join(HERE, 'engine-parity.json')

const MIRRORED = ['matchesWholeWord', 'triggerMatches', 'pickByKeywordPriority']

function extract(source, name) {
  const start = source.indexOf(`export function ${name}(`)
  if (start === -1) throw new Error(`engine.ts no longer exports ${name}`)
  const end = source.indexOf('\n}\n', start)
  if (end === -1) throw new Error(`could not find the end of ${name} in engine.ts`)
  return source.slice(start, end + 3)
}

/**
 * Hash the engine functions this file copies. First run records them;
 * later runs fail if the engine changed, so the simulation can never
 * quietly drift away from what production actually does.
 */
export function checkParity() {
  // Normalise CRLF so the `\n}\n` terminator test works on Windows checkouts.
  const source = fs.readFileSync(ENGINE, 'utf8').replace(/\r\n/g, '\n')
  const now = {}
  for (const name of MIRRORED) {
    now[name] = crypto.createHash('sha256').update(extract(source, name)).digest('hex').slice(0, 16)
  }

  if (!fs.existsSync(PARITY_FILE)) {
    fs.writeFileSync(PARITY_FILE, JSON.stringify(now, null, 2) + '\n')
    console.log('Recorded engine parity hashes in lib/engine-parity.json')
    return
  }

  const recorded = JSON.parse(fs.readFileSync(PARITY_FILE, 'utf8'))
  const drifted = MIRRORED.filter((n) => recorded[n] !== now[n])
  if (drifted.length) {
    throw new Error(
      `engine.ts changed in: ${drifted.join(', ')}.\n` +
        'Re-read those functions, update lib/match.mjs to match, then delete\n' +
        'lib/engine-parity.json to re-record. Do NOT apply until this is clean.',
    )
  }
}

// ---------------------------------------------------------------------------
// Mirrored logic
// ---------------------------------------------------------------------------

const WORD_CHAR = '[\\p{L}\\p{N}_]'

export function matchesWholeWord(text, keyword, caseSensitive = false) {
  if (!keyword) return false
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(
    `(?<!${WORD_CHAR})${escaped}(?!${WORD_CHAR})`,
    caseSensitive ? 'u' : 'iu',
  )
  return pattern.test(text)
}

export function triggerMatches(automation, ctx) {
  if (automation.trigger_type === 'keyword_match') {
    const cfg = automation.trigger_config
    if (!cfg?.keywords || cfg.keywords.length === 0) return false
    const text = (ctx?.message_text ?? '').toString()
    if (!text) return false
    if (cfg.match_type === 'word') {
      return cfg.keywords.some((raw) => matchesWholeWord(text, raw, cfg.case_sensitive))
    }
    const haystack = cfg.case_sensitive ? text : text.toLowerCase()
    return cfg.keywords.some((raw) => {
      const k = cfg.case_sensitive ? raw : raw.toLowerCase()
      return cfg.match_type === 'exact' ? haystack === k : haystack.includes(k)
    })
  }
  if (automation.trigger_type === 'interactive_reply') {
    const want = automation.trigger_config?.reply_id
    const got = ctx?.interactive_reply_id
    return Boolean(want && got && want === got)
  }
  return false
}

const KEYWORD_TIERS = ['normal', 'low', 'lowest']

function keywordTier(automation) {
  if (automation.trigger_type !== 'keyword_match') return 0
  const i = KEYWORD_TIERS.indexOf(automation.trigger_config?.priority ?? 'normal')
  return i < 0 ? 0 : i
}

export function pickByKeywordPriority(matched) {
  const keyword = matched.filter((a) => a.trigger_type === 'keyword_match')
  if (keyword.length === 0) return matched
  const best = Math.min(...keyword.map(keywordTier))
  return matched.filter((a) => a.trigger_type !== 'keyword_match' || keywordTier(a) === best)
}

/** Only the condition subjects the simulator can decide offline. */
export function evaluateCondition(cfg, { messageText, tagIds }) {
  switch (cfg.subject) {
    case 'message_content': {
      const needle = (cfg.value ?? '').trim().toLowerCase()
      if (!needle) return false
      return messageText.toLowerCase().includes(needle)
    }
    case 'tag_presence':
      return Boolean(cfg.operand && tagIds.includes(cfg.operand))
    case 'any_tag':
      return tagIds.length > 0
    default:
      return null // undecidable offline (time_of_day, contact_field)
  }
}
