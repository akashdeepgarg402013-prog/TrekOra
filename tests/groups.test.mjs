import test from 'node:test'
import assert from 'node:assert/strict'
import {openLocalDatabase} from '../database/legacy-sqlite/local-database.mjs'
import {friendsApi} from '../backend/legacy/friends.js'

test('private groups include accepted friends and only listed groups allow others to join',async t=>{
  const db=openLocalDatabase(':memory:')
  t.after(()=>db.close())
  async function act(owner,body,status=200){
    const request=new Request('https://trackora.example/api/friends',{method:body?'POST':'GET',
      headers:{origin:'https://trackora.example','content-type':'application/json','oai-authenticated-user-id':owner},
      body:JSON.stringify(body)})
    const response=await friendsApi(request,db)
    assert.equal(response.status,status)
    return response.json()
  }
  for(const name of ['A','B','C'])await act(name,{action:'profile',name,moods:[]})
  const a=(await act('A')).profile.code,b=(await act('B')).profile.code
  const create={action:'createGroup',title:'Valley walkers',listed:false,members:[b]}
  await act('A',create,403)
  await act('A',{action:'request',code:b})
  await act('B',{action:'accept',code:a})
  const group=await act('A',create,201)
  assert.equal((await act('B')).groups[0].id,group.id)
  assert.equal((await act('C')).groups.length,0)
  await act('C',{action:'joinGroup',id:group.id},409)
  const listed=await act('A',{...create,listed:true,members:[]},201)
  await act('C',{action:'joinGroup',id:listed.id})
  await act('C',{action:'joinGroup',id:listed.id},409)
  assert.equal((await act('C')).groups[0].size,2)

  // Creator can add accepted friends and remove members from an existing group
  const c=(await act('C')).profile.code
  await act('B',{action:'editGroup',id:group.id,members:[]},403)
  await act('A',{action:'editGroup',id:group.id,members:[b,c]},403)
  await act('A',{action:'editGroup',id:group.id,members:[]})
  assert.equal((await act('B')).groups.filter(g=>g.id===group.id).length,0)
  assert.equal((await act('A')).groups.find(g=>g.id===group.id).size,1)
  await act('A',{action:'editGroup',id:group.id,members:[b]})
  assert.equal((await act('B')).groups.filter(g=>g.id===group.id).length,1)
  // Creator can add an accepted friend to a listed group while keeping someone who joined
  await act('A',{action:'editGroup',id:listed.id,members:[c,b]})
  assert.equal((await act('A')).groups.find(g=>g.id===listed.id).size,3)
})
