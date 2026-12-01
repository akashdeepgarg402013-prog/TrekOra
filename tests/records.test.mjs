import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLocalDatabase } from '../database/legacy-sqlite/local-database.mjs'
import { handleApi } from '../backend/legacy/api.js'

const site = 'https://trackora.example'
const blank = { value: null, revision: 0 }

function recordsFor(DB) {
  return async (key, { owner = 'hiker-a', body, origin = site, accountMarker = owner } = {}) => {
    const headers = new Headers()
    if (owner) headers.set('oai-authenticated-user-id', owner)
    if (body !== undefined) {
      headers.set('Content-Type', 'application/json')
      headers.set('Origin', origin)
      if (accountMarker) headers.set('X-Trackora-Owner', accountMarker)
    }
    const request = new Request(new URL('/api/records/' + key, site), {
      method: body === undefined ? 'GET' : 'PUT',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const response = await handleApi(request, { DB })
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    return { status: response.status, record: await response.json() }
  }
}

async function accountRecords(t) {
  const db = await openLocalDatabase(':memory:')
  t.after(() => db.close())
  return recordsFor(db)
}

test('reopening the migrated SQLite database preserves saved records', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trackora-records-'))
  t.after(() => rm(dir, {recursive: true, force: true}))
  const filename = join(dir, 'records.sqlite')
  const key = 'trackora-group'
  const value = 'Kedarkantha · First-time trekkers'
  const initial = await openLocalDatabase(filename)
  try {
    assert.equal((await recordsFor(initial)(key, {body: {value, revision: 0}})).status, 200)
  } finally {
    initial.close()
  }
  const reopened = await openLocalDatabase(filename)
  try {
    assert.deepEqual((await recordsFor(reopened)(key)).record, {value, revision: 1})
  } finally {
    reopened.close()
  }
})

test('an authenticated trek plan is private to its owner and rejects foreign-origin writes', async t => {
  const send = await accountRecords(t)
  const key = 'trackora-plan'
  const body = { value: ['Hampta Pass'], revision: 0 }
  assert.equal((await send(key, {owner: null})).status, 401)
  assert.equal((await send(key, {owner: null, body})).status, 401)
  assert.equal((await send(key, {body, origin: 'https://another.example'})).status, 403)
  assert.equal((await send(key, {body, accountMarker: 'previous-account'})).status, 403)
  assert.deepEqual(await send(key), {status: 200, record: blank})

  const saved = await send(key, {body})
  assert.ok([200, 201].includes(saved.status))
  assert.deepEqual(saved.record, {value: ['Hampta Pass'], revision: 1})
  assert.deepEqual((await send(key, {owner: 'hiker-b'})).record, blank)
  const other = await send(key, {owner: 'hiker-b', body: {value: [], revision: 0}})
  assert.deepEqual(other.record, {value: [], revision: 1})
  assert.deepEqual((await send(key)).record, saved.record)
})

test('only one writer advances each revision, including the first save', async t => {
  const send = await accountRecords(t)
  const key = 'trackora-plan'
  for (const revision of [0, 1]) {
    const writes = await Promise.all([['Hampta Pass'], ['Kedarkantha']].map(value =>
      send(key, {body: {value, revision}})))
    const saved = writes.filter(r => r.status >= 200 && r.status < 300)
    const conflicts = writes.filter(r => r.status === 409)
    assert.equal(saved.length, 1)
    assert.equal(conflicts.length, 1)
    assert.equal(saved[0].record.revision, revision + 1)
    assert.deepEqual(conflicts[0].record, saved[0].record)
    assert.deepEqual((await send(key)).record, saved[0].record)
  }
})

test('an existing expense ledger round-trips and invalid member references leave it intact', async t => {
  const send = await accountRecords(t)
  const key = 'trackora-expenses-hampta-pass'
  const expense = {
    id: 'c27da25e-d661-4e1b-94b5-5362109392ea', label: 'Shared taxi', amount: 45000,
    category: 'Transport', payer: 'You', people: ['You', 'Riya'],
  }
  const value = {members: ['You', 'Riya'], budget: {Transport: '800.50', Food: ''}, expenses: [expense]}
  const saved = await send(key, {body: {value, revision: 0}})
  assert.ok([200, 201].includes(saved.status))
  assert.deepEqual((await send(key)).record, {value, revision: 1})

  const invalid = {...value, expenses: [{...expense, payer: 'Unknown hiker'}]}
  const rejected = await send(key, {body: {value: invalid, revision: 1}})
  assert.ok([400, 422].includes(rejected.status))
  assert.deepEqual((await send(key)).record, saved.record)
  assert.deepEqual((await send('trackora-expenses-general')).record, blank)
})

test('drafts in the earlier string format remain readable after import', async t => {
  const send = await accountRecords(t)
  const value = ['A note from my first trip', {title: 'Camping', body: 'Pack a warm layer', topic: 'Trail notes'}]
  const saved = await send('trackora-posts', {body: {value, revision: 0}})
  assert.ok([200, 201].includes(saved.status))
  assert.deepEqual((await send('trackora-posts')).record.value, value)
})

test('a plan can mix legacy guides and catalog destinations and rejects malformed IDs', async t => {
  const send = await accountRecords(t)
  const value = ['Hampta Pass', 'catalog:gn-1279259', 'catalog:trek-sandakphu']
  assert.deepEqual(await send('trackora-plan', {body:{value, revision:0}}), {status:200,record:{value,revision:1}})
  for (const entry of ['catalog:gn-0', 'catalog:place-../frontend/file', 'A place I typed', {}]) {
    assert.equal((await send('trackora-plan', {body:{value:[entry], revision:1}})).status, 422)
  }
  assert.deepEqual((await send('trackora-plan')).record.value, value)
})
