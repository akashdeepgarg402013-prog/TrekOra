import React, { useCallback, useEffect, useRef, useState } from 'react'
import { socialRpc, useSocialFeed, chatPhoto } from './social-api.js'
import { JoinInvite, ShareInvite } from './GroupInvite.jsx'
import { supabase } from './supabase.js'
import './social.css'

function Photo({ id }) {
  const [photo, setPhoto] = useState('')
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    socialRpc('image', { message_id: id }).then(data => {
      if (active && data) setPhoto(data)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [id, attempt])
  if (error) return <button onClick={() => { setError(false); retry(attempt + 1) }}>Retry image</button>
  return photo ? <img className="chat-photo" src={'data:image/jpeg;base64,' + photo} alt="Photo shared in chat" /> : <small>Loading image…</small>
}

function Chat({ room, user, dm }) {
  const latest = useSocialFeed(useCallback(() => socialRpc('messages', { chat: room.id }), [room.id]), 4000)
  const [history, setHistory] = useState([])
  const [backTo, setBackTo] = useState(null)
  const [first, setFirst] = useState(false)
  const [body, setBody] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nonce = useRef(null)
  const fileInput = useRef(null)
  const feed = useRef(null)
  const pinned = useRef(true)
  const rows = [...new Map([...history, ...(latest.data || [])].map(m => [m.id,m])).values()].sort((a,b) => a.id-b.id)
  const last = rows.at(-1)?.id
  useEffect(() => {
    const el = feed.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [last])
  async function older() {
    setBusy(true); setError('')
    try {
      const before = backTo ?? rows[0].id
      const page = await socialRpc('messages',{ chat: room.id, before_id: before })
      setHistory([...rows,...page]); setFirst(page.length < 40); setBackTo(page.at(-1)?.id ?? before)
    } catch(e) { setError(e.message) } finally { setBusy(false) }
  }
  async function send(e) {
    e.preventDefault()
    if (!body.trim() && !file) return
    setBusy(true); setError('')
    try {
      nonce.current ??= crypto.randomUUID()
      const photo = file ? await chatPhoto(file) : null
      await socialRpc('send',{ chat: room.id, body, photo, nonce: nonce.current })
      nonce.current = null; setBody(''); setFile(null); fileInput.current.value = ''
      pinned.current = true
      await latest.refresh()
    } catch(e) { setError(e.message) } finally { setBusy(false) }
  }
  const peers = room.members.filter(m => m.person !== user.id)
  return <section className="social-card">
    <h2>{room.title || peers[0]?.name}</h2>
    {room.title && <details><summary>Members ({room.members.length})</summary>{peers.map(p =>
      <div className="social-row" key={p.person}><span>{p.name}</span><button onClick={() => dm(p.person)}>Private message</button></div>)}</details>}
    {!first && (latest.data?.length === 40 || backTo) && <button disabled={busy} onClick={older}>Load older messages</button>}
    <div className="chat-feed" ref={feed} onScroll={e => { const el=e.currentTarget; pinned.current=el.scrollHeight-el.scrollTop-el.clientHeight < 65 }}>
      {rows.map(m => <article className={'chat-bubble ' + (m.sender === user.id ? 'mine' : '')} key={m.id}>
        <small>{m.sender === user.id ? 'You' : m.name} · {new Date(m.sent_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</small>
        {m.body && <p>{m.body}</p>}{m.has_image && <Photo id={m.id} />}
      </article>)}
      {latest.data && !rows.length && <p>Start the conversation.</p>}
    </div>
    <form onSubmit={send}><label>Message<textarea maxLength={3000} value={body} disabled={busy}
      onChange={e => { nonce.current=null; setBody(e.target.value) }} /></label>
      <label>Attach an image<input ref={fileInput} type="file" accept="image/*" disabled={busy}
        onChange={e => { nonce.current=null; setFile(e.target.files[0]) }} /></label>
      <button disabled={busy || (!body.trim() && !file)}>Send</button></form>
    {(error || latest.error) && <p role="alert">{error || latest.error}</p>}
  </section>
}

const loadHome = () => socialRpc('social_home')
export const loadMatches = () => socialRpc('matches')

export function Notifications({ user, matches }) {
  const home = useSocialFeed(loadHome)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [opted,setOpted] = useState(user.user_metadata?.recommendations_enabled === true)
  async function act(fn) {
    setBusy(true); setError('')
    try { await fn(); await home.refresh() } catch(e) { setError(e.message) } finally { setBusy(false) }
  }
  function row(p) {
    const status = home.data?.friends.find(f=>f.person===p.person)?.status
    return <div className="social-row"><span>{p.name}</span>
      {status==='sent' ? <small>Request sent</small> : status==='received' ? <a href="/friends/">View friend request</a> :
       status==='friend' ? <small>Friends</small> : <button disabled={busy} onClick={()=>act(()=>socialRpc('friend',{peer:p.person,action:'request'}))}>Add friend</button>}
    </div>
  }
  return <div className="trek-social">{(home.error || error) && <p role="alert">{error || home.error}</p>}
    <section className="social-card"><h2>Traveller matches</h2>
      <label><input type="checkbox" disabled={busy} checked={opted} onChange={e => { const value=e.target.checked; act(async () => {
        const {error} = await supabase.auth.updateUser({data:{recommendations_enabled:value}})
        if(error) throw error
        setOpted(value); await matches.refresh()
      }) }}/> Notify me about travellers who share my preferences and include me in their matches.</label>
      {matches.error && <p role="alert">{matches.error}</p>}
      {opted && matches.data?.length===0 && <p>No matching travellers yet.</p>}
      {opted && matches.data?.map(p => <div className="match-item" key={p.person}>{row(p)}
        <p>{p.shared.join(' / ')}</p>{p.unread && <button disabled={busy} onClick={() => act(async () => {
          await socialRpc('read_match',{peer:p.person}); await matches.refresh()
        })}>Mark as read</button>}</div>)}</section>
  </div>
}

export default function Social({ user, page, matches }) {
  const home = useSocialFeed(loadHome)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [group, setGroup] = useState('')
  const [members, setMembers] = useState([])
  const [inviteRoom,setInviteRoom] = useState(null)
  const [roomId, setRoom] = useState(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const links = home.data?.friends || []
  const friends = links.filter(f => f.status==='friend')
  const rooms = home.data?.rooms || []
  const selected = rooms.find(r => r.id===roomId)
  const [groupOwner, setGroupOwner] = useState(null)

useEffect(() => {
    let active = true

    setGroupOwner(null)

    if (selected?.title) {
        socialRpc('group_owner', {
            chat: selected.id
        }).then(owner => {
            if (active) {
                setGroupOwner({
                    room: selected.id,
                    person: owner
                })
            }
        }).catch(e => {
            if (active) setError(e.message)
        })
    }

    return () => { active = false }

}, [selected?.id, selected?.title])

const isOwner =
    groupOwner?.room === selected?.id &&
    groupOwner?.person === user.id
  async function act(fn) {
    setBusy(true); setError('')
    try { await fn(); await home.refresh() } catch(e) { setError(e.message) } finally { setBusy(false) }
  }
  function renameGroup() {
    const name = window.prompt(
        'Enter new group name:',
        selected.title
    )

    if (!name?.trim()) return

    act(async () => {
        await socialRpc('manage_group', {
            chat: selected.id,
            action: 'rename',
            new_title: name.trim()
        })
    })
}

function deleteGroup() {
    if (!window.confirm(
        'Permanently delete this group and all its messages?'
    )) return

    act(async () => {
        await socialRpc('manage_group', {
            chat: selected.id,
            action: 'delete'
        })

        setRoom(null)
        setInviteRoom(null)
    })
}

function leaveGroup() {
    const message = isOwner
        ? 'Leave this group? Ownership will transfer to another member.'
        : 'Are you sure you want to leave this group?'

    if (!window.confirm(message)) return

    act(async () => {
        await socialRpc('manage_group', {
            chat: selected.id,
            action: 'leave'
        })

        setRoom(null)
        setInviteRoom(null)
    })
}
  const dm = person => act(async () => setRoom(await socialRpc('dm',{peer:person})))
  const friend = (peer,action) => act(async () => { await socialRpc('friend',{peer,action}); await matches.refresh() })
  function row(p) {
    const state = links.find(f => f.person === p.person)?.status
    return <div className="social-row" key={p.person}><span>{p.name} <small>#{p.person.slice(0,8)}</small></span>
      {state==='friend' ? <button disabled={busy} onClick={() => dm(p.person)}>Message</button> :
       state==='received' ? <span><button disabled={busy} onClick={() => friend(p.person,'accept')}>Accept</button> <button disabled={busy} onClick={() => friend(p.person,'decline')}>Decline</button></span> :
       state==='sent' ? <small>Request sent</small> : <button disabled={busy} onClick={() => friend(p.person,'request')}>Add friend</button>}
    </div>
  }
  return <div className="trek-social">
    <nav aria-label="Social pages">{[['friends','Friends'],['groups','Groups']].map(([path,label]) =>
      <a key={path} href={'/'+path+'/'} aria-current={page===path?'page':undefined}>{label}</a>)}</nav>
    {(home.error || error) && <p role="alert">{error || home.error}</p>}
    {page==='friends' && <section className="social-card"><h2>Find a traveller</h2>
      <form onSubmit={e => {e.preventDefault(); act(async () => setResults(await socialRpc('search',{term:query.trim()})))}}>
        <label>Registered name<input required minLength={2} maxLength={80} value={query} disabled={busy} onChange={e => {setQuery(e.target.value);setResults(null)}} /></label>
        <button disabled={busy || query.trim().length<2}>Search</button></form>
      {results?.map(row)}{results?.length===0 && <p>No travellers found.</p>}
      <h3>Friend requests</h3>{links.some(f=>f.status==='received') ? links.filter(f=>f.status==='received').map(row) : <p>No incoming requests.</p>}
      <h3>Your friends</h3>{friends.length ? friends.map(row) : <p>Your accepted friends will appear here.</p>}</section>}
    {page==='groups' && <JoinInvite joined={async id=>{setRoom(id);setInviteRoom(null);await home.refresh()}} />}
    {page==='groups' && <section className="social-card"><h2>Create a group</h2><form onSubmit={e => {e.preventDefault();act(async () => {
      const id=await socialRpc('group',{title:group.trim(),people:members});setGroup('');setMembers([]);setRoom(id);setInviteRoom(null)
    })}}><label>Group name<input required maxLength={80} value={group} onChange={e=>setGroup(e.target.value)}/></label>
      <fieldset><legend>Choose friends (optional)</legend>{friends.map(f=><label key={f.person}><input type="checkbox" checked={members.includes(f.person)}
        onChange={e=>setMembers(e.target.checked?[...members,f.person]:members.filter(id=>id!==f.person))}/>{f.name}</label>)}
        {!friends.length && <span>Invite travellers using the QR code after creating your group.</span>}</fieldset>
      <button disabled={busy || !group.trim()}>Create group</button></form></section>}
    <section className="social-card"><h2>Conversations</h2>{rooms.length ? rooms.map(r=><button className="room-link" aria-pressed={r.id===roomId}
      key={r.id} onClick={()=>setRoom(r.id)}>{r.title || r.members.find(m=>m.person!==user.id)?.name}</button>) : <p>Your group and private chats will appear here.</p>}</section>
    {page === 'groups' && selected?.title && (
    <div className="group-share-panel">
        <button
            className="button outline"
            onClick={() => setInviteRoom(
                inviteRoom === selected.id ? null : selected.id
            )}
        >
            {inviteRoom === selected.id
                ? 'Hide Invite QR'
                : 'Show Invite QR'}
        </button>

        {inviteRoom === selected.id && (
            <ShareInvite
                key={selected.id}
                room={selected.id}
            />
        )}
    </div>
)}
{selected?.title && (
    <section className="social-card group-management">

        <h3>Group Settings</h3>

        <div className="group-actions">

            {isOwner && (
                <>
                    <button
                        disabled={busy}
                        onClick={renameGroup}
                    >
                        Rename Group
                    </button>

                    <button
                        className="danger-button"
                        disabled={busy}
                        onClick={deleteGroup}
                    >
                        Delete Group
                    </button>
                </>
            )}

            <button
                className="leave-button"
                disabled={busy}
                onClick={leaveGroup}
            >
                Leave Group
            </button>

        </div>
    </section>
)}
    {selected && <Chat key={selected.id} room={selected} user={user} dm={dm}/>}
  </div>
}
