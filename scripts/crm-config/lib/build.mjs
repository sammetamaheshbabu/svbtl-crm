/**
 * Config → automation_steps rows, with WhatsApp's limits enforced up front.
 *
 * The config format is deliberately small. One automation is:
 *
 *   {
 *     "name": "GooTo · Welcome",
 *     "trigger": { "match_type": "word", "priority": "normal", "keywords": [...] },
 *     "silence_if": ["cctv", "marketing"],   // optional
 *     "add_tags": ["New GooTo"],             // optional
 *     "send": { ... }                        // text, buttons or list
 *   }
 *
 * `silence_if` expands to the nested condition chain the estate already
 * uses — one `message_content` condition per word, each continuing down
 * its own "no" branch, with the tags and the reply at the bottom. So a
 * message containing any of those words makes the automation do nothing,
 * leaving another automation to answer.
 *
 * `send` is one of:
 *   { "text": "..." }
 *   { "body": "...", "buttons": [ { "id": "...", "title": "..." } ] }
 *   { "body": "...", "button_label": "...", "sections": [ { "title", "rows" } ] }
 */
import crypto from 'node:crypto'

const LIMITS = {
  body: 1024,
  header: 60,
  footer: 60,
  buttonTitle: 20,
  buttons: 3,
  listButtonLabel: 20,
  rowTitle: 24,
  rowDescription: 72,
  sectionTitle: 24,
  rows: 10,
}

export function validateSend(send, where, errors) {
  const tooLong = (value, max, what) => {
    if (value && value.length > max) {
      errors.push(`${where}: ${what} is ${value.length} chars, max ${max} — ${JSON.stringify(value.slice(0, 40))}…`)
    }
  }

  if (send.text !== undefined) {
    if (!send.text.trim()) errors.push(`${where}: empty text`)
    return
  }

  tooLong(send.body, LIMITS.body, 'body')
  tooLong(send.header, LIMITS.header, 'header')
  tooLong(send.footer, LIMITS.footer, 'footer')

  if (send.buttons) {
    if (send.buttons.length > LIMITS.buttons) {
      errors.push(`${where}: ${send.buttons.length} buttons, max ${LIMITS.buttons}`)
    }
    for (const b of send.buttons) tooLong(b.title, LIMITS.buttonTitle, `button "${b.title}"`)
    return
  }

  if (send.sections) {
    tooLong(send.button_label, LIMITS.listButtonLabel, 'button_label')
    if (!send.button_label) errors.push(`${where}: a list needs button_label`)
    const rows = send.sections.flatMap((s) => s.rows ?? [])
    if (rows.length > LIMITS.rows) errors.push(`${where}: ${rows.length} list rows, max ${LIMITS.rows}`)
    if (rows.length === 0) errors.push(`${where}: list has no rows`)
    for (const s of send.sections) tooLong(s.title, LIMITS.sectionTitle, `section "${s.title}"`)
    for (const r of rows) {
      tooLong(r.title, LIMITS.rowTitle, `row "${r.title}"`)
      tooLong(r.description, LIMITS.rowDescription, `row description on "${r.title}"`)
      if (!r.id) errors.push(`${where}: row "${r.title}" has no id`)
    }
    const ids = rows.map((r) => r.id)
    if (new Set(ids).size !== ids.length) errors.push(`${where}: duplicate row ids`)
    return
  }

  errors.push(`${where}: send must have text, buttons or sections`)
}

function sendStep(send) {
  if (send.text !== undefined) {
    return { step_type: 'send_message', step_config: { text: send.text } }
  }
  const config = { body: send.body, wait_for_reply: false }
  if (send.header) config.header = send.header
  if (send.footer) config.footer = send.footer
  if (send.buttons) {
    config.kind = 'buttons'
    config.buttons = send.buttons
  } else {
    config.kind = 'list'
    config.button_label = send.button_label
    config.sections = send.sections
  }
  return { step_type: 'send_buttons', step_config: config }
}

/**
 * Build the flat automation_steps rows for one automation.
 * `tagId` resolves a tag name to its uuid.
 */
export function buildSteps(automationId, spec, tagId) {
  const rows = []
  const uid = () => crypto.randomUUID()

  // The reply itself, plus any tags it sets, in one scope.
  const body = []
  for (const name of spec.add_tags ?? []) {
    body.push({ step_type: 'add_tag', step_config: { tag_id: tagId(name) } })
  }
  if (spec.send) body.push(sendStep(spec.send))

  const emit = (steps, parentId, branch) => {
    steps.forEach((step, position) => {
      const id = uid()
      rows.push({
        id,
        automation_id: automationId,
        parent_step_id: parentId,
        branch: parentId ? branch : null,
        step_type: step.step_type,
        step_config: step.step_config,
        position,
      })
      if (step.children) emit(step.children, id, step.childBranch)
      if (step.yesChildren) emit(step.yesChildren, id, 'yes')
      if (step.noChildren) emit(step.noChildren, id, 'no')
    })
  }

  // A two-way split on "does this contact have any tag at all?" — used by
  // the greeting to tell a returning customer from a new one.
  if (spec.branch_on_any_tag) {
    const arm = (side) => {
      const steps = []
      for (const name of side?.add_tags ?? []) {
        steps.push({ step_type: 'add_tag', step_config: { tag_id: tagId(name) } })
      }
      if (side?.send) steps.push(sendStep(side.send))
      return steps
    }
    const condition = {
      step_type: 'condition',
      step_config: { subject: 'any_tag' },
      yesChildren: arm(spec.branch_on_any_tag.yes),
      noChildren: arm(spec.branch_on_any_tag.no),
    }
    body.length = 0
    body.push(condition)
  }

  const words = spec.silence_if ?? []
  if (words.length === 0) {
    emit(body, null, null)
    return rows
  }

  // Nest: condition(word0) -no-> condition(word1) -no-> … -no-> body
  let node = { step_type: 'condition', step_config: { subject: 'message_content', value: words[0] } }
  const root = node
  for (const word of words.slice(1)) {
    const next = { step_type: 'condition', step_config: { subject: 'message_content', value: word } }
    node.children = [next]
    node.childBranch = 'no'
    node = next
  }
  node.children = body
  node.childBranch = 'no'
  emit([root], null, null)
  return rows
}

/** Everything a tap on this automation's reply can produce, for the simulator. */
export function replyTargets(spec) {
  const send = spec.send ?? spec.branch_on_any_tag?.no?.send
  if (!send) return []
  if (send.buttons) return send.buttons.map((b) => b.title)
  if (send.sections) return send.sections.flatMap((s) => (s.rows ?? []).map((r) => r.title))
  return []
}

export { LIMITS }
