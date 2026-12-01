import {vibes,climates,moodIds} from '../../frontend/login-options.js'
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',...headers}})
const fail=(error,status)=>json({error},status)
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const utf8=s=>new TextEncoder().encode(s)
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',utf8(s)))
async function passwordHash(password,salt){
  const key=await crypto.subtle.importKey('raw',utf8(password),'PBKDF2',false,['deriveBits'])
  // Workers supports up to 100,000 PBKDF2 iterations.
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:utf8(salt),iterations:100000,hash:'SHA-256'},key,256))
}
async function signedIn(request,account){
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)trackora_session=([a-f0-9]{64})(?:;|$)/)?.[1]
  return !!token && account.expires>Date.now() && await digest(token)===account.session
}
export async function needsLogin(request,db){
  const owner=request.headers.get('oai-authenticated-user-id')
  if(!owner||!db)return false
  const a=await db.prepare('SELECT session,expires FROM travel_logins WHERE owner=?').bind(owner).first()
  return a && !await signedIn(request,a)
}
export async function loginApi(request,env,send=fetch){
  const owner=request.headers.get('oai-authenticated-user-id')
  if(!owner)return fail('Sign in to this site to continue.',401)
  const q=(sql,...args)=>env.DB.prepare(sql).bind(...args)
  const a=await q('SELECT * FROM travel_logins WHERE owner=?',owner).first()
  const configured=!!(env.TWILIO_ACCOUNT_SID&&env.TWILIO_AUTH_TOKEN&&env.TWILIO_VERIFY_SERVICE_SID)
  if(request.method==='GET')return json({registered:!!a,authenticated:!!a&&await signedIn(request,a),configured})
  if(request.method!=='POST'||request.headers.get('origin')!==new URL(request.url).origin)return fail('Invalid request.',403)
  if(!request.headers.get('content-type')?.startsWith('application/json'))return fail('Expected JSON.',415)
  let data
  try{const raw=await request.text();if(raw.length>4000)return fail('Form too large.',413);data=JSON.parse(raw)}catch{return fail('Invalid form.',400)}
  if(!configured)return fail('SMS verification is awaiting provider setup.',503)
  const {phone,password,action,code,name,moods,vibe,climate}=data||{}
  const recovery=action==='reset-send'||action==='reset-check'
  const sending=action==='send'||action==='reset-send'
  const prefix=recovery?'reset:':''
  if(recovery&&(!a||a.phone!==phone))return fail('Enter the mobile number registered to this account.',401)
  if(typeof phone!=='string'||!/^\+[1-9]\d{7,14}$/.test(phone)||(!(recovery&&sending)&&(typeof password!=='string'||password.length<12||password.length>128)))return fail('Use an international mobile number and a password of 12–128 characters.',422)
  const now=Date.now()
  async function verify(path,params){
    const r=await send('https://verify.twilio.com/v2/Services/'+encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID)+'/'+path,{
      method:'POST',headers:{Authorization:'Basic '+btoa(env.TWILIO_ACCOUNT_SID+':'+env.TWILIO_AUTH_TOKEN),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params)})
    if(!r.ok)return null
    return r.json()
  }
  if(sending){
    const reset=now-3600000
    const slot=await q(`INSERT INTO travel_challenges VALUES(?,?,'',?,?,1,0) ON CONFLICT(owner) DO UPDATE SET phone=excluded.phone,sid='',started=excluded.started,attempts=0,
      window=CASE WHEN window<? THEN excluded.window ELSE window END,sends=CASE WHEN window<? THEN 1 ELSE sends+1 END
      WHERE started<? AND (window<? OR sends<5) RETURNING owner`,owner,phone,now,now,reset,reset,now-60000,reset).first()
    if(!slot)return fail('Please wait before requesting another code. Up to five requests are available per hour.',429)
  }else if((action==='check'||action==='reset-check') && /^\d{6}$/.test(code)){
    const attempt=await q("UPDATE travel_challenges SET attempts=attempts+1 WHERE owner=? AND phone=? AND started>? AND sid!='' AND attempts<5 RETURNING sid",owner,phone,now-600000).first()
    if(!attempt||attempt.sid.startsWith('reset:')!==recovery)return fail('Request a new verification code.',401)
    data.sid=attempt.sid.slice(prefix.length)
  }else return fail('Enter the six-digit verification code.',422)
  if(a&&!recovery&&(a.phone!==phone||await passwordHash(password,a.salt)!==a.hash))return fail('Phone or password is incorrect.',401)
  if(!a && (typeof name!=='string'||!name.trim()||name.length>60||!Array.isArray(moods)||!moods.length||moods.length>10||!moods.every(m=>moodIds.includes(m))||!vibes.includes(vibe)||!climates.includes(climate)))return fail('Complete your name and travel preferences.',422)
  try{
    if(sending){
      const sent=await verify('Verifications',{To:phone,Channel:'sms'})
      if(!sent?.sid)return fail('The SMS service could not send a code.',503)
      await q('UPDATE travel_challenges SET sid=? WHERE owner=? AND started=? RETURNING owner',prefix+sent.sid,owner,now).first()
      return json({sent:true})
    }
    const checked=await verify('VerificationCheck',{VerificationSid:data.sid,Code:code})
    if(checked?.status!=='approved'||checked.to!==phone)return fail('Code incorrect or expired.',401)
    const consumed=await q("UPDATE travel_challenges SET sid='' WHERE owner=? AND sid=? RETURNING owner",owner,prefix+data.sid).first()
    if(!consumed)return fail('Request a new verification code.',401)
    const token=random(), session=await digest(token),expires=now+7*86400000
    if(!a){
      const salt=random(),hash=await passwordHash(password,salt)
      const insert=q('INSERT INTO travel_logins VALUES(?,?,?,?,?,?,?,?)',owner,phone,hash,salt,vibe,climate,session,expires)
      const profile=q('INSERT INTO profiles VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name,moods=excluded.moods',owner,crypto.randomUUID(),name.trim(),JSON.stringify([...new Set(moods)]))
      try{await env.DB.batch([insert,profile])}catch{return fail('Account could not be registered. Check whether this number is already registered.',409)}
    }else if(recovery){
      const salt=random(),hash=await passwordHash(password,salt)
      await q('UPDATE travel_logins SET hash=?,salt=?,session=?,expires=? WHERE owner=? RETURNING owner',hash,salt,session,expires,owner).first()
    }else await q('UPDATE travel_logins SET session=?,expires=? WHERE owner=? RETURNING owner',session,expires,owner).first()
    return json({ok:true},200,{'Set-Cookie':'trackora_session='+token+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800'})
  }catch{return fail('SMS service unavailable. Try again later.',503)}
}
