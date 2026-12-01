import React,{useEffect,useState} from 'react'
import {moods} from './MoodPicker.jsx'
import TripBlender from './TripBlender.jsx'
import TripMatcher from './TripMatcher.jsx'
import './friends.css'
const labels=new Map(moods.map(([key,label])=>[key,label]))
function Preferences({values}){
  return <div className="friend-moods">{values.length?values.map(m=><a key={m} href={'/explore/?mood='+m}>{labels.get(m)}</a>):<small>No moods selected yet</small>}</div>
}
function Trip({trip,people,send,busy,member}){
  const [draft,setDraft]=useState(trip.itinerary)
  return <section className="friend-card"><h3>{trip.title}</h3><p>{trip.members.map(c=>people.get(c)||'Trip member').join(' · ')}</p>
    <form onSubmit={e=>{e.preventDefault();send({action:'edit',id:trip.id,revision:trip.revision,itinerary:draft})}}>
      <label>Shared itinerary<textarea rows="7" maxLength="16000" value={draft} onChange={e=>setDraft(e.target.value)} placeholder={'Day 1 — destination and arrival\nDay 2 — trek and stay\nTransport, budget and bookings'} /></label>
      <button disabled={busy||draft===trip.itinerary}>Save itinerary</button>
    </form><TripMatcher {...{trip,people,send,busy,member}} /></section>
}
function Groups({groups,friends,send,busy,directory,profile}){
  const [open,setOpen]=useState(false)
  const [editing,setEditing]=useState(null)
  const [codes,setCodes]=useState(location.hash==='#friend-codes')
  const [copied,setCopied]=useState('')
  useEffect(()=>{
    const update=()=>{const active=location.hash==='#friend-codes';setCodes(active);if(active)setOpen(true)}
    update();window.addEventListener('hashchange',update)
    return ()=>window.removeEventListener('hashchange',update)
  },[])
  useEffect(()=>{if(codes)document.getElementById('friend-codes')?.focus()},[codes])
  const visible=directory?groups:groups.filter(g=>g.joined)
  return <section className="friend-card group-hub"><header className="group-head"><h2>{directory?'Travel groups':'My groups'}</h2>
    <button type="button" aria-expanded={open} onClick={()=>{setOpen(!open);if(codes){setCodes(false);history.replaceState(null,'',location.pathname+location.search)}}}>{open?'Close form':'Create group'}</button></header>
    {open&&codes&&<section aria-labelledby="friend-codes"><h3 id="friend-codes" tabIndex="-1">Add friends by code</h3>
      <label>Your share code<input readOnly value={profile.code} onFocus={e=>e.target.select()}/></label>
      <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(profile.code);setCopied('Code copied.')}catch{setCopied('Select your code above and copy it.')}}}>Copy code</button><span role="status">{copied}</span>
      <form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await send({action:'request',code:new FormData(f).get('code').trim()},f))setCopied('Request sent. You can select this friend once they accept.')}}>
        <label>Their friend code<input required name="code" maxLength="64"/></label><button disabled={busy}>Send request</button></form>
      <a className="text-link" href="#group-draft" onClick={()=>setCodes(false)}>Back to group</a></section>}
    {open&&<form id="group-draft" style={codes?{display:'none'}:undefined} onSubmit={async e=>{
      e.preventDefault()
      const form=e.currentTarget,fields=new FormData(form)
      if(await send({action:'createGroup',title:fields.get('title'),listed:fields.has('listed'),members:fields.getAll('member')}))setOpen(false)
    }}>
      <label>Group name<input name="title" required maxLength={80} placeholder="Weekend trail friends"/></label>
      <a className="text-link" href="#friend-codes" onClick={()=>setCodes(true)}>Add friends</a>
      {friends.length>0&&<fieldset><legend>Select group members</legend>{friends.map(p=><label key={p.code}><input type="checkbox" name="member" value={p.code}/>{p.name}</label>)}</fieldset>}
      <label className="group-listed"><input name="listed" type="checkbox"/> List in Find a Group so other Trackora members can join</label>
      <button disabled={busy}>Save group</button>
    </form>}
    {visible.length===0&&<p>{directory?'No travel groups to show yet.':'Your groups will appear here.'}</p>}
    {visible.map(g=>{
      const members=g.members||[]
      const otherCodes=members.filter(m=>m.code!==profile.code).map(m=>m.code)
      const memberSet=new Set(members.map(m=>m.code))
      const addable=friends.filter(f=>!memberSet.has(f.code))
      const isEditing=editing===g.id
      return <div className="circle-person" key={g.id}>
        <div className="group-row-head">
          <div>
            <strong>{g.title}</strong>
            <small>{g.size} {g.size===1?'member':'members'} · {g.listed?'Listed':'Private'}{g.joined?' · Joined':''}</small>
          </div>
          <div className="group-row-actions">
            {g.owner&&<button type="button" className="group-edit-btn" aria-expanded={isEditing} onClick={()=>setEditing(isEditing?null:g.id)}>{isEditing?'Done':'Edit members'}</button>}
            {!g.joined&&<button type="button" disabled={busy} onClick={()=>send({action:'joinGroup',id:g.id})}>Join group</button>}
          </div>
        </div>
        {isEditing&&g.owner&&<div className="group-editor">
          <div className="group-editor-section">
            <h4>Current members</h4>
            <ul className="group-member-list">
              {members.map(m=><li key={m.code}>
                <span>{m.name}{m.code===profile.code?' (you)':''}</span>
                {m.code!==profile.code&&<button type="button" className="group-member-remove" disabled={busy} onClick={()=>send({action:'editGroup',id:g.id,members:otherCodes.filter(c=>c!==m.code)})}>Remove</button>}
              </li>)}
            </ul>
          </div>
          <div className="group-editor-section">
            <h4>Add friends</h4>
            {addable.length>0?<ul className="group-member-list">
              {addable.map(f=><li key={f.code}>
                <span>{f.name}</span>
                <button type="button" disabled={busy} onClick={()=>send({action:'editGroup',id:g.id,members:[...otherCodes,f.code]})}>+ Add</button>
              </li>)}
            </ul>:<p className="group-editor-empty">{friends.length?'All your accepted friends are already in this group.':'Connect with friends first to add them to this group.'}</p>}
          </div>
        </div>}
      </div>
    })}
  </section>
}
export default function Friends({directory=false,plan=[],saveDisabled=true,toggleTrail}){
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  async function load(){
    const r=await fetch('/api/friends',{cache:'no-store'})
    if(r.status===401){setData({login:true});return}
    if(!r.ok)throw Error('Could not load your travel circle.')
    setData(await r.json())
  }
  useEffect(()=>{load().catch(e=>setError(e.message))},[])
  async function send(body,form){
    setBusy(true);setError('')
    try{
      const r=await fetch('/api/friends',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      if(!r.ok)throw Error((await r.json()).error||'Could not save changes.')
      await load();form?.reset();return true
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  const profile=data?.profile,people=data?.people||[],friends=people.filter(p=>p.status==='friend')
  return <div className="travel-circle">
    {!directory&&<TripBlender plan={plan} saveDisabled={saveDisabled} toggleTrail={toggleTrail} />}
    {error&&<p role="alert">{error} <button onClick={()=>location.reload()}>Refresh</button></p>}
    {!data&&!error&&<p role="status">Loading your circle…</p>}
    {data?.login&&<span>Account sign-in is not configured yet.</span>}
    {data&&!data.login&&<>{(!directory||!profile)&&<section className="friend-card"><h2>Your travel profile</h2>
      <form onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);send({action:'profile',name:d.get('name'),moods:d.getAll('mood')})}}>
      <label>Display name<input name="name" required maxLength="60" defaultValue={profile?.name} placeholder="Your name" /></label>
      <fieldset><legend>Travel moods to share with accepted friends</legend>{moods.map(([id,label])=><label key={id}><input type="checkbox" name="mood" value={id} defaultChecked={profile?.moods.includes(id)}/>{label}</label>)}</fieldset>
      <button disabled={busy}>{profile?'Save preferences':'Create travel profile'}</button></form>
      {profile&&<label>Your friend code · share it to connect<input readOnly value={profile.code} onFocus={e=>e.target.select()}/></label>}</section>}
      {profile&&<><Groups profile={profile} groups={data.groups||[]} friends={friends} send={send} busy={busy} directory={directory}/>{!directory&&<><section className="friend-card"><h2>Friends</h2><form onSubmit={e=>{e.preventDefault();const f=e.currentTarget;send({action:'request',code:new FormData(f).get('code').trim()},f)}}>
      <label>Friend code<input name="code" required maxLength="64" placeholder="Paste their friend code"/></label><button disabled={busy}>Send request</button></form>
      {people.map(p=><div className="circle-person" key={p.code}><strong>{p.name}</strong>{p.status==='friend'?<Preferences values={p.moods}/>:p.status==='outgoing'?<small>Request sent</small>:<div>{['accept','decline'].map(action=><button key={action} disabled={busy} onClick={()=>send({action,code:p.code})}>{action==='accept'?'Accept':'Decline'}</button>)}</div>}</div>)}</section>
      <section className="friend-card"><h2>Plan a trip together</h2>{friends.length?<form onSubmit={e=>{e.preventDefault();const f=e.currentTarget,d=new FormData(f);send({action:'create',title:d.get('title'),members:d.getAll('member')},f)}}>
      <label>Trip name<input required maxLength="100" name="title" placeholder="A week in Himachal"/></label><fieldset><legend>Choose friends</legend>{friends.map(p=><label key={p.code}><input type="checkbox" name="member" value={p.code}/>{p.name}</label>)}</fieldset>
      <button disabled={busy}>Create shared trip</button></form>:<p>Connect with a friend to start a shared itinerary.</p>}</section>
      {data.trips.map(t=><Trip member={profile.code} key={t.id+'-'+t.revision} trip={t} people={new Map([profile,...people].map(p=>[p.code,p.name]))} send={send} busy={busy}/>)}
      </>}<button disabled={busy} onClick={()=>{load().then(()=>setError('')).catch(e=>setError(e.message))}}>Refresh circle</button></>}</>}
  </div>
}
