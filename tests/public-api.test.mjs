import test from 'node:test'
import assert from 'node:assert/strict'
import {handlePublicApi} from '../backend/public-api.js'
test('public deployment works without credentials and rejects private access even with forged identity', async()=>{
  const request = path=>handlePublicApi(new Request('https://example.com/api/'+path,{headers:{'oai-authenticated-user-id':'forged'}}))
  assert.equal((await request('health')).status,200)
  assert.ok((await (await request('content/store')).json()).items.length)
  for(const path of ['login','friends','records/test']) assert.equal((await request(path)).status,401)
})
