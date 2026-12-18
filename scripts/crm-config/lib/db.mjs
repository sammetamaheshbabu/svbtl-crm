/**
 * Supabase REST access for the CRM-config scripts.
 *
 * Reads credentials from .env.local at the repo root. Nothing here is a
 * secret; the keys never leave this machine and are never printed.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
)

function loadEnv() {
  const file = path.join(REPO_ROOT, '.env.local')
  if (!fs.existsSync(file)) {
    throw new Error(`.env.local not found at ${file}`)
  }
  const env = {}
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line || line.trimStart().startsWith('#') || !line.includes('=')) continue
    const i = line.indexOf('=')
    env[line.slice(0, i).trim()] = line
      .slice(i + 1)
      .trim()
      .replace(/^["']|["']$/g, '')
  }
  return env
}

const env = loadEnv()
const URL_BASE = env.NEXT_PUBLIC_SUPABASE_URL
const KEY = env.SUPABASE_SERVICE_ROLE_KEY

if (!URL_BASE || !KEY) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing from .env.local')
}

/** Host only, for printing which project we are pointed at. */
export const PROJECT = new URL(URL_BASE).host

async function request(method, table, { query = '', body, prefer } = {}) {
  const headers = {
    apikey: KEY,
    Authorization: `Bearer ${KEY}`,
    Accept: 'application/json',
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (prefer) headers.Prefer = prefer

  const res = await fetch(`${URL_BASE}/rest/v1/${table}${query ? `?${query}` : ''}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`${method} ${table} → ${res.status} ${text.slice(0, 400)}`)
  }
  return text ? JSON.parse(text) : null
}

/** SELECT. `query` is a PostgREST query string, e.g. 'select=*&order=name.asc'. */
export const select = (table, query = 'select=*') => request('GET', table, { query })

/** INSERT, returning the created rows. */
export const insert = (table, rows) =>
  request('POST', table, { body: rows, prefer: 'return=representation' })

/** UPDATE rows matched by `query`, returning them. */
export const update = (table, query, patch) =>
  request('PATCH', table, { query, body: patch, prefer: 'return=representation' })

/** DELETE rows matched by `query`. PostgREST refuses an unfiltered delete. */
export const deleteWhere = (table, query) => {
  if (!query) throw new Error('deleteWhere needs a filter')
  return request('DELETE', table, { query })
}

/**
 * The single SVBTL account and the owner that every row is written as.
 * Derived from the data rather than hard-coded, so a fresh deployment
 * with different ids still works.
 */
export async function accountContext() {
  const tags = await select('tags', 'select=account_id,user_id&limit=1')
  if (!tags.length) throw new Error('No tags found — cannot infer account_id / user_id')
  return { account_id: tags[0].account_id, user_id: tags[0].user_id }
}
