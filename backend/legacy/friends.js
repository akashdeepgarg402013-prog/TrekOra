import {validPrefs} from '../../frontend/trip-match.js'
const moods = new Set(['treks','heritage','devotional','wildlife','hill-stations','hidden-heavens','lakes','waterfalls','beaches','caves'])
const reply = (body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const validText=(v,n)=>typeof v==='string' && v.trim() && v.length<=n
export async function friendsApi(request,db){
  const owner=request.headers.get('oai-authenticated-user-id')
  if (!owner) return reply({error:'Sign in to open your travel circle.'},401)
  const query=(sql,...values)=>db.prepare(sql).bind(...values)
  const me=await query('SELECT code,name,moods FROM profiles WHERE owner=?',owner).first()
  if(request.method==='GET'){
    if(!me) return reply({profile:null})
    const {results:people}=await query(`SELECT p.code,p.name,CASE WHEN f.accepted=1 THEN p.moods ELSE '[]' END moods,
      CASE WHEN f.accepted=1 THEN 'friend' WHEN f.recipient=? THEN 'incoming' ELSE 'outgoing' END status
      FROM friendships f JOIN profiles p ON p.code=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END
      WHERE f.sender=? OR f.recipient=? ORDER BY p.name`,me.code,me.code,me.code,me.code).all()
    const {results:trips}=await query('SELECT * FROM shared_trips WHERE ? IN (SELECT value FROM json_each(members)) ORDER BY rowid DESC',me.code).all()
    const {results:groups}=await query(`SELECT id,title,listed,json_array_length(members) AS size,
      EXISTS(SELECT 1 FROM json_each(members) WHERE value=?) AS joined,
      json_extract(members,'$[0]')=? AS owner,
      CASE WHEN EXISTS(SELECT 1 FROM json_each(members) WHERE value=?) THEN (
        SELECT json_group_array(json_object('code',m.value,'name',COALESCE(p.name,'Member')))
        FROM json_each(travel_groups.members) AS m LEFT JOIN profiles p ON p.code=m.value
      ) ELSE '[]' END AS members
      FROM travel_groups WHERE listed=1 OR ? IN (SELECT value FROM json_each(members))
      ORDER BY joined DESC,rowid DESC`,me.code,me.code,me.code,me.code).all()
    const {results:votes}=await query(`SELECT v.trip,v.member,v.choices,p.name FROM trip_preferences v
      JOIN shared_trips t ON t.id=v.trip JOIN profiles p ON p.code=v.member
      WHERE ? IN (SELECT value FROM json_each(t.members))`,me.code).all()
    return reply({groups:groups.map(g=>({...g,owner:Boolean(g.owner),members:JSON.parse(g.members)})),profile:{...me,moods:JSON.parse(me.moods)},people:people.map(p=>({...p,moods:JSON.parse(p.moods)})),trips:trips.map(t=>({...t,preferences:votes.filter(v=>v.trip===t.id).map(v=>({member:v.member,name:v.name,choices:JSON.parse(v.choices)})),members:JSON.parse(t.members)}))})
  }
  if(request.method!=='POST')return reply({error:'Use GET or POST.'},405)
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Invalid origin.'},403)
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Expected JSON.'},415)
  const raw=await request.text()
  if(raw.length>30000)return reply({error:'Trip is too long.'},413)
  let a
  try{a=JSON.parse(raw)}catch{return reply({error:'Invalid JSON.'},400)}
  if(!a||typeof a!=='object')return reply({error:'Invalid request.'},400)
  if(a.action==='profile' && validText(a.name,60) && Array.isArray(a.moods) && a.moods.length<=10 && a.moods.every(m=>moods.has(m))){
    await query('INSERT INTO profiles(owner,code,name,moods) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name,moods=excluded.moods RETURNING code',owner,crypto.randomUUID(),a.name.trim(),JSON.stringify([...new Set(a.moods)])).first()
    return reply({ok:true})
  }
  if(!me)return reply({error:'Create your travel profile first.'},400)
  if(a.action==='request' && validText(a.code,64) && a.code!==me.code){
    const row=await query(`INSERT INTO friendships(sender,recipient,accepted) SELECT ?,code,0 FROM profiles WHERE code=? AND NOT EXISTS(SELECT 1 FROM friendships WHERE sender=? AND recipient=?) ON CONFLICT DO NOTHING RETURNING sender`,me.code,a.code,a.code,me.code).first()
    return row?reply({ok:true}):reply({error:'Code not found or request already exists.'},409)
  }
  if(['accept','decline'].includes(a.action)&&validText(a.code,64)){
    const row=await query((a.action==='accept'?'UPDATE friendships SET accepted=1':'DELETE FROM friendships')+' WHERE recipient=? AND sender=? AND accepted=0 RETURNING sender',me.code,a.code).first()
    return row?reply({ok:true}):reply({error:'Request unavailable.'},404)
  }
  if(a.action==='preferences' && validText(a.id,64) && validPrefs(a.choices)){
    const row=await query(`INSERT INTO trip_preferences(trip,member,choices)
      SELECT id,?,? FROM shared_trips WHERE id=? AND ? IN (SELECT value FROM json_each(members))
      ON CONFLICT(trip,member) DO UPDATE SET choices=excluded.choices RETURNING trip`,
      me.code,JSON.stringify(a.choices),a.id,me.code).first()
    return row?reply({ok:true}):reply({error:'Trip unavailable.'},403)
  }
  if(a.action==='createGroup' && validText(a.title,80) && typeof a.listed==='boolean' &&
      Array.isArray(a.members) && a.members.length<=30 && a.members.every(code=>validText(code,64))){
    const members=[...new Set(a.members)]
    const selected=JSON.stringify(members)
    const row=await query(`INSERT INTO travel_groups(id,title,listed,members)
      SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM json_each(?) AS chosen WHERE NOT EXISTS (
        SELECT 1 FROM friendships WHERE accepted=1 AND
        ((sender=? AND recipient=chosen.value) OR (recipient=? AND sender=chosen.value)))) RETURNING id`,
      crypto.randomUUID(),a.title.trim(),Number(a.listed),JSON.stringify([me.code,...members]),selected,me.code,me.code).first()
    return row?reply({id:row.id},201):reply({error:'Choose accepted friends to add.'},403)
  }
  if(a.action==='editGroup' && validText(a.id,64) && Array.isArray(a.members) && a.members.length<=30 && a.members.every(code=>validText(code,64))){
    const members=[...new Set(a.members.filter(code=>code!==me.code))]
    const selected=JSON.stringify(members)
    const row=await query(`UPDATE travel_groups SET members=?
      WHERE id=? AND json_extract(members,'$[0]')=? AND NOT EXISTS (
        SELECT 1 FROM json_each(?) AS chosen
        WHERE chosen.value NOT IN (SELECT value FROM json_each(travel_groups.members))
          AND NOT EXISTS (
            SELECT 1 FROM friendships WHERE accepted=1 AND
            ((sender=? AND recipient=chosen.value) OR (recipient=? AND sender=chosen.value))
          )
      ) RETURNING id`,
      JSON.stringify([me.code,...members]),a.id,me.code,selected,me.code,me.code).first()
    return row?reply({ok:true}):reply({error:'Only the group creator can add accepted friends or remove members.'},403)
  }
  if(a.action==='joinGroup' && validText(a.id,64)){
    const row=await query(`UPDATE travel_groups SET members=json_insert(members,'$[#]',?)
      WHERE id=? AND listed=1 AND ? NOT IN (SELECT value FROM json_each(members)) RETURNING id`,me.code,a.id,me.code).first()
    return row?reply({ok:true}):reply({error:'Group unavailable or already joined.'},409)
  }
  if(a.action==='create' && validText(a.title,100) && Array.isArray(a.members) && a.members.length>0 && a.members.length<=30 && a.members.every(c=>validText(c,64))){
    const members=[...new Set(a.members)]
    const row=await query(`INSERT INTO shared_trips SELECT ?,?,?,?,1 WHERE (SELECT count(*) FROM friendships WHERE accepted=1 AND ((sender=? AND recipient IN (SELECT value FROM json_each(?))) OR (recipient=? AND sender IN (SELECT value FROM json_each(?)))))=? RETURNING id`,crypto.randomUUID(),a.title.trim(),JSON.stringify([me.code,...members]),'',me.code,JSON.stringify(members),me.code,JSON.stringify(members),members.length).first()
    return row?reply({ok:true}):reply({error:'Select accepted friends.'},403)
  }
  if(a.action==='edit' && validText(a.id,64)&&typeof a.itinerary==='string'&&a.itinerary.length<=16000&&Number.isSafeInteger(a.revision)){
    const row=await query('UPDATE shared_trips SET itinerary=?,revision=revision+1 WHERE id=? AND revision=? AND ? IN (SELECT value FROM json_each(members)) RETURNING id',a.itinerary,a.id,a.revision,me.code).first()
    return row?reply({ok:true}):reply({error:'Trip changed or is unavailable. Copy your draft and refresh before editing again.'},409)
  }
  return reply({error:'Check the fields and try again.'},422)
}
