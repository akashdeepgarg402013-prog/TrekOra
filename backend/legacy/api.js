import {loginApi,needsLogin} from './login.js'
import { friendsApi } from './friends.js'
import { expenseCategories } from '../../frontend/expenses.js'
import { treks } from '../../frontend/treks.js'

import { handleMapArea } from '../map-area.js'

const trekNames = new Set(treks.map(trek => trek.name))
const topics = new Set(['Trip invites', 'Trail notes', 'Gear questions'])
const categories = new Set(expenseCategories)
const maxRequestBytes = 1024 * 1024

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit
const unique = list => new Set(list).size === list.length
const positiveInteger = value => Number.isSafeInteger(value) && value > 0
const exactKeys = (value, fields) => object(value) && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))

function validLedger(value) {
  if (!exactKeys(value, ['members', 'budget', 'expenses'])) return false
  const { members, budget, expenses } = value
  if (!Array.isArray(members) || !members.includes('You') || !members.every(name => text(name, 40))) return false
  if (!unique(members.map(name => name.toLowerCase()))) return false
  const roster = new Set(members)
  if (!object(budget) || !Object.entries(budget).every(([category, amount]) =>
    categories.has(category) && typeof amount === 'string' && /^\d{0,8}(\.\d{0,2})?$/.test(amount) && Number(amount) <= 10000000
  )) return false

  if (!Array.isArray(expenses)) return false
  const ids = new Set()
  return expenses.every(item => {
    if (!exactKeys(item, ['id', 'label', 'amount', 'people', 'payer', 'category'])) return false
    if (!text(item.id, 80) || ids.has(item.id) || !text(item.label, 80)) return false
    ids.add(item.id)
    return positiveInteger(item.amount) && item.amount <= 1000000000 &&
      categories.has(item.category) && roster.has(item.payer) &&
      Array.isArray(item.people) && item.people.length > 0 && unique(item.people) && item.people.every(name => roster.has(name))
  })
}

function validPlanEntry(entry) {
  if (trekNames.has(entry)) return true
  return typeof entry === 'string' && entry.length <= 160 &&
    /^catalog:(?:gn-[1-9][0-9]{0,9}|(?:trek|place)-[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(entry)
}

const validators = new Map([
  ['trackora-plan', value => Array.isArray(value) && unique(value) && value.every(validPlanEntry)],
  ['trackora-cart', async (value, db) => {
    if (!object(value) || !Object.values(value).every(quantity => Number.isSafeInteger(quantity) && quantity >= 0)) return false
    const {results} = await db.prepare("SELECT json_extract(payload,'$.name') AS name FROM site_content WHERE section=?").bind('store').all()
    const names = new Set(results.map(row => row.name))
    return Object.keys(value).every(name => names.has(name))
  }],
  ['trackora-group', async (value, db) => value === '' || (typeof value === 'string' &&
    !!await db.prepare("SELECT 1 AS found FROM site_content WHERE section=? AND json_extract(payload,'$')=? LIMIT 1").bind('groups',value).first())],
  ['trackora-posts', value => Array.isArray(value) && value.every(post =>
    typeof post === 'string' ? text(post, 280) :
      exactKeys(post, ['title', 'body', 'topic']) && text(post.title, 80) && text(post.body, 280) && topics.has(post.topic))],
  ['trackora-check-in', value => value === '' || (typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value)],
  ...['general', ...treks.map(trek => trek.slug)].map(slug => ['trackora-expenses-' + slug, validLedger]),
])

function json(value, status = 200, headers = {}) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } })
}

async function getRecord(db, owner, key) {
  const row = await db.prepare('SELECT value_json, revision FROM trackora_records WHERE owner_id = ? AND record_key = ?')
    .bind(owner, key).first()
  return row ? { value: JSON.parse(row.value_json), revision: row.revision } : { value: null, revision: 0 }
}

class PayloadTooLarge extends Error {}

async function parseBody(request) {
  if (Number(request.headers.get('content-length')) > maxRequestBytes) throw new PayloadTooLarge()
  const reader = request.body?.getReader()
  if (!reader) throw new Error('Missing request body')
  const decoder = new TextDecoder('utf-8', {fatal:true})
  let size = 0
  let content = ''
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > maxRequestBytes) {
        await reader.cancel()
        throw new PayloadTooLarge()
      }
      content += decoder.decode(chunk.value, {stream:true})
    }
    return JSON.parse(content + decoder.decode())
  } finally {
    reader.releaseLock()
  }
}

export async function handleApi(request, env) {
  const url = new URL(request.url)
  if (url.pathname.startsWith('/api/content/')) {
    const section=url.pathname.slice('/api/content/'.length)
    if(!['store','community','groups','assistant','conditions'].includes(section)) return json({error:'Unknown section.'},404)
    if(request.method!=='GET')return json({error:'Use GET.'},405,{Allow:'GET'})
    try {
      const {results}=await env.DB.prepare('SELECT payload FROM site_content WHERE section=? ORDER BY position').bind(section).all()
      return Response.json({items:results.map(row=>JSON.parse(row.payload))},{headers:{'Cache-Control':'public, max-age=300'}})
    } catch { return json({error:'Site content is temporarily unavailable.'},503) }
  }
  if (url.pathname === '/api/login') return loginApi(request,env)
  if ((url.pathname === '/api/friends' || url.pathname.startsWith('/api/records/')) && await needsLogin(request,env.DB)) return json({error:'Complete mobile sign-in.'},401)
  if (url.pathname === '/api/friends') return friendsApi(request, env.DB)
  if (url.pathname === '/api/map-area') return handleMapArea(request, env)
  const key = url.pathname.startsWith('/api/records/') ? url.pathname.slice('/api/records/'.length) : ''
  const validate = validators.get(key)
  if (!validate) return json({error:'Record type not found.'}, 404)
  // Sites authenticates the browser session and supplies the stable account ID.
  const owner = request.headers.get('oai-authenticated-user-id')
  if (!owner) return json({error:'Sign in to access your Trackora records.'}, 401)
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return json({error:'Use GET or PUT for this record.'}, 405, {Allow:'GET, PUT'})
  }
  const accountHeader = {'X-Trackora-Owner': owner}
  try {
    if (request.method === 'GET') return json(await getRecord(env.DB, owner, key), 200, accountHeader)
    if (request.headers.get('x-trackora-owner') !== owner) {
      return json({error:'Your signed-in account has changed. Reload and try again.'}, 403)
    }
    if (request.headers.get('origin') !== url.origin) return json({error:'A same-origin request is required.'}, 403)
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({error:'Send a JSON request.'}, 415)
    }

    let input
    try {
      input = await parseBody(request)
    } catch (error) {
      return error instanceof PayloadTooLarge
        ? json({error:'This record exceeds the 1 MiB limit.'}, 413)
        : json({error:'The request body contains invalid JSON.'}, 400)
    }
    if (!exactKeys(input, ['value', 'revision']) || !Number.isSafeInteger(input.revision) ||
        input.revision < 0 || !await validate(input.value, env.DB)) {
      return json({error:'Invalid record value or revision.'}, 422)
    }

    // The revision precondition and mutation happen in a single SQL statement.
    // A zero revision creates a record only if another device has not created it.
    const encoded = JSON.stringify(input.value)
    const write = input.revision === 0
      ? env.DB.prepare('INSERT INTO trackora_records (owner_id, record_key, value_json, revision) VALUES (?, ?, ?, 1) ON CONFLICT (owner_id, record_key) DO NOTHING RETURNING revision')
        .bind(owner, key, encoded)
      : env.DB.prepare('UPDATE trackora_records SET value_json = ?, revision = revision + 1 WHERE owner_id = ? AND record_key = ? AND revision = ? RETURNING revision')
        .bind(encoded, owner, key, input.revision)
    const saved = await write.first()
    if (!saved) return json(await getRecord(env.DB, owner, key), 409, accountHeader)
    return json({value:input.value, revision:saved.revision}, 200, accountHeader)
  } catch (error) {
    console.error('Trackora record storage failed', error.name)
    return json({error:'Account storage is temporarily unavailable. Please retry.'}, 503)
  }
}
