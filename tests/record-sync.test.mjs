import assert from 'node:assert/strict'
import test from 'node:test'
import { recordStore } from '../frontend/records.js'

function setup(t, legacy = null) {
  const key = t.name
  const store = recordStore(key, [])
  const browser = new Map(legacy === null ? [] : [[key, JSON.stringify(legacy)]])
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    return new Promise(resolve => requests.push({init, resolve}))
  })
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: id => browser.get(id) ?? null,
    removeItem: id => browser.delete(id),
  }})
  t.after(() => {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage)
    else delete globalThis.localStorage
  })
  const requests = []
  async function answer(status, value, revision, owner = 'owner-a') {
    assert.equal(requests.length, 1, 'one pending request')
    requests.shift().resolve(Response.json({value, revision}, {status, headers: {'X-Trackora-Owner':owner}}))
    await new Promise(resolve => setImmediate(resolve))
  }
  function body() { return JSON.parse(requests[0].init.body) }
  store.load()
  return {store, answer, body, requests, browser, key}
}

test('two quick edits are serialized and a stale reply preserves the unsaved version', async t => {
  const {store, answer, body, requests} = setup(t)
  await answer(200, null, 0)
  store.update(['first'])
  store.update(['first','second'])
  assert.deepEqual(body(), {value:['first'],revision:0})
  await answer(200,['first'],1)
  assert.deepEqual(body(), {value:['first','second'],revision:1})
  await answer(409,['remote'],2)
  assert.deepEqual(store.getSnapshot().value, ['first','second'])
  assert.equal(store.getSnapshot().phase,'conflict')
  assert.equal(requests.length,0)
  store.useLatest()
  assert.deepEqual(store.getSnapshot().value,['remote'])
  assert.equal(store.hasUnsaved(),false)
})

test('import requires confirmation and only removes the exact successfully imported local copy', async t => {
  const {store, answer, browser, key, body, requests} = setup(t,['legacy'])
  await answer(200,null,0)
  assert.equal(requests.length,0)
  store.importCopy()
  assert.deepEqual(body(),{value:['legacy'],revision:0})
  assert.ok(browser.has(key))
  browser.set(key,JSON.stringify(['newer local edit']))
  await answer(200,['legacy'],1)
  assert.equal(browser.get(key),JSON.stringify(['newer local edit']))
  assert.deepEqual(store.getSnapshot().value,['legacy'])
  store.importCopy()
  assert.equal(requests.length,0)
})

test('a pending edit resumes only for its original signed-in account', async t => {
  const {store, answer, requests, body} = setup(t)
  await answer(200,['A'],1)
  store.update(['A edit'])
  await answer(403,null,0,'owner-b')
  assert.equal(store.getSnapshot().loaded,false)
  assert.deepEqual(store.getSnapshot().value,[])
  store.retry()
  await answer(200,['B'],1,'owner-b')
  assert.deepEqual(store.getSnapshot().value,['B'])
  assert.equal(requests.length,0)
  store.load()
  await answer(200,['A'],1,'owner-a')
  assert.deepEqual(body(),{value:['A edit'],revision:1})
  assert.equal(requests[0].init.headers['X-Trackora-Owner'],'owner-a')
  await answer(200,['A edit'],2)
  assert.equal(store.hasUnsaved(),false)
})

test('a corrected value queued during server validation is submitted', async t => {
  const {store,answer,body} = setup(t)
  await answer(200,null,0)
  store.update(['invalid'])
  store.update(['corrected'])
  await answer(422,null,0)
  assert.deepEqual(body(),{value:['corrected'],revision:0})
  await answer(200,['corrected'],1)
  assert.equal(store.getSnapshot().phase,'ready')
})

test('seeing a different account on another record clears the previously displayed account data', async t => {
  const {store,answer} = setup(t)
  await answer(200,['private note'],3)
  const other = recordStore(t.name+'-other',{})
  other.load()
  await answer(200,{gear:1},1,'owner-b')
  assert.equal(store.getSnapshot().phase,'account-changed')
  assert.equal(store.getSnapshot().loaded,false)
  assert.deepEqual(store.getSnapshot().value,[])
  store.load()
  await answer(200,['B note'],1,'owner-b')
  assert.deepEqual(store.getSnapshot().value,['B note'])
})
