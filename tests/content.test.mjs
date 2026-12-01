import test from 'node:test'
import assert from 'node:assert/strict'
import { openLocalDatabase } from '../database/legacy-sqlite/local-database.mjs'
import worker from '../backend/legacy/worker.js'

test('site pages read ordered seeded content through the Worker and SQL binding', async t=>{
  const DB=openLocalDatabase(':memory:')
  t.after(()=>DB.close())
  const response=(section,method='GET')=>worker.fetch(new Request('https://trackora.example/api/content/'+section,{method}),{DB})
  for(const [section,count] of Object.entries({store:6,community:3,groups:2,conditions:3,assistant:2})){
    const r=await response(section)
    assert.equal(r.status,200)
    assert.equal((await r.json()).items.length,count)
  }
  assert.equal((await response('profiles')).status,404)
  assert.equal((await response('store','POST')).status,405)
})
