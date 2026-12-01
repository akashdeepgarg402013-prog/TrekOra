import test from 'node:test'
import assert from 'node:assert/strict'
import {openLocalDatabase} from '../database/legacy-sqlite/local-database.mjs'
import {loginApi,needsLogin} from '../backend/legacy/login.js'

test('a recovery code rotates the password and session for its registered mobile',async t=>{
  const DB=openLocalDatabase(':memory:')
  t.after(()=>DB.close())
  const env={DB,TWILIO_ACCOUNT_SID:'fixture',TWILIO_AUTH_TOKEN:'fixture',TWILIO_VERIFY_SERVICE_SID:'fixture'}
  const phone='+919000000001',password='first-password123',replacement='second-password123'
  const req=(body,cookie='')=>new Request('https://example.test/api/login',{method:body?'POST':'GET',
    headers:{origin:'https://example.test','content-type':'application/json','oai-authenticated-user-id':'owner',cookie},body:JSON.stringify(body)})
  const provider=async(url,{body})=>Response.json(url.endsWith('Verifications')?{sid:'VE1'}:{status:body.get('Code')==='123456'?'approved':'pending',to:phone})
  const call=(action,fields)=>loginApi(req({action,phone,...fields}),env,provider)
  const enroll={name:'Sam',password,moods:['caves'],vibe:'Culture and company',climate:'No preference'}
  assert.equal((await call('send',enroll)).status,200)
  const signed=await call('check',{...enroll,code:'123456'})
  const oldCookie=signed.headers.get('set-cookie').split(';')[0]
  const age=()=>DB.prepare('UPDATE travel_challenges SET started=0 WHERE owner=?').bind('owner').run()
  age()
  assert.equal((await call('reset-send',{phone:'+919000000002'})).status,401)
  assert.equal((await call('reset-send',{})).status,200)
  assert.equal((await call('reset-check',{password:replacement,code:'000000'})).status,401)
  assert.equal((await call('reset-check',{password:replacement,code:'123456'})).status,200)
  assert.equal((await call('reset-check',{password:replacement,code:'123456'})).status,401)
  assert.ok(await needsLogin(req(undefined,oldCookie),DB))
  age()
  assert.equal((await call('send',{password})).status,401)
  age()
  assert.equal((await call('send',{password:replacement})).status,200)
})
