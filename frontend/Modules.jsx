import { guestContent } from './guest-content.js'
import React, { useEffect, useState } from 'react'
import { useAccountRecord, RecordNotice } from './AccountRecord.jsx'

const topics = ['Trip invites', 'Trail notes', 'Gear questions']

const records = {
  store: ['trackora-cart', {}, 'your gear cart'],
  groups: ['trackora-group', '', 'your group shortlist'],
  community: ['trackora-posts', [], 'your drafts'],
  safety: ['trackora-check-in', '', 'your practice check-in'],
}

function Panel({ id, title, children }) {
  return <section className="panel" id={id} aria-labelledby={id + '-title'}>
    <h2 id={id + '-title'} className="visually-hidden">{title}</h2>
    {children}
  </section>
}

export default function Modules({ page }) {
  const [key, initial, label] = records[page] || []
  const record = useAccountRecord(key, initial)
  const cart = page === 'store' ? record.value : {}
  const group = page === 'groups' ? record.value : ''
  const posts = page === 'community' ? record.value : []
  const checkIn = page === 'safety' ? record.value : ''
  const save = record.store.update
  const [gearFilter, setGearFilter] = useState('All')
  const [topic, setTopic] = useState('All')
  const [trip, setTrip] = useState('Day hike')

  const usesContent = ['store','community','groups','assistant','conditions'].includes(page)
  const [content,setContent] = useState(null)
  const [failed,setFailed] = useState(false)
  const [retry,setRetry] = useState(0)
  useEffect(()=>{
    if(!usesContent)return
    const controller=new AbortController()
    setFailed(false)
    fetch('/api/content/'+page,{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error()
      const {items}=await response.json()
      if(!controller.signal.aborted)setContent(Array.isArray(items)&&items.length ? items : guestContent[page])
    }).catch(()=>{if(!controller.signal.aborted){setContent(guestContent[page]);setFailed(false)}})
    return ()=>controller.abort()
  },[page,usesContent,retry])
  if(usesContent&&!content)return <div className="page-content" role="status">{failed?<><p>Could not load this page’s content.</p><button onClick={()=>setRetry(n=>n+1)}>Retry</button></>:<p>Loading…</p>}</div>
  const gear=page==='store'?content:[]
  const discussions=page==='community'?content:[]
  const groups=page==='groups'?content:[]
  const packing=page==='assistant'?Object.fromEntries(content):{}
  function postNote(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const title = data.get('title').trim()
    const body = data.get('note').trim()
    if (!title || !body) return
    save([{ title, body, topic: data.get('topic') }, ...posts])
    form.reset()
  }

  const total = gear.reduce((sum, item) => sum + item.price * (cart[item.name] || 0), 0)
  const rupees = amount => '₹' + amount.toLocaleString('en-IN')

  const panels = {
    'store': <Panel id="store" title="Gear store">
      <div className="section-top catalog-bar">
        <div className="filters" aria-label="Gear categories">
          {['All', 'Trail gear', 'Camping'].map(category =>
            <button key={category} aria-pressed={gearFilter === category} onClick={() => setGearFilter(category)}>{category}</button>
          )}
        </div>
        <p className="cart-total" aria-live="polite"><strong>Demo cart · {rupees(total)}</strong></p>
      </div>
      <div className="product-grid">{gear.filter(item => gearFilter === 'All' || item.category === gearFilter).map(({ name, image, price, detail }) => {
        const count = cart[name] || 0
        return <article className="product" key={name}>
          <img src={'/' + image + '.webp'} alt="" />
          <div className="product-body">
            <h3>{name}</h3>
            <p>{detail}</p>
            <strong>{rupees(price)}</strong>
            {count ? <div className="stepper">
              <button disabled={!record.editable} aria-label={'Remove one ' + name} onClick={() => save({ ...cart, [name]: count - 1 })}>−</button>
              <span aria-label={name + ' quantity'}>{count}</span>
              <button disabled={!record.editable} aria-label={'Add one ' + name} onClick={() => save({ ...cart, [name]: count + 1 })}>+</button>
            </div> : <button disabled={!record.editable} className="button store-add" aria-label={'Add ' + name + ' to cart'} onClick={() => save({ ...cart, [name]: 1 })}>+ Add to cart</button>}
          </div>
        </article>
      })}</div>
    </Panel>,

    'groups': <Panel id="groups" title="Sample trek shortlist">
      <p>Save a sample group to your shortlist.</p>
      {groups.map(name => <div className="module-row" key={name}>
        <span>{name}</span>
        <button disabled={!record.editable} className="button outline" aria-pressed={group === name} onClick={() => save(group === name ? '' : name)}>
          {group === name ? 'Saved' : 'Save group'}
        </button>
      </div>)}
    </Panel>,

    'community': <Panel id="community" title="Community">
      <div className="community-layout">
        <section aria-labelledby="discussion-title">
          <h2 id="discussion-title">From the trail</h2>
          <div className="filters topic-filters" aria-label="Discussion topics">
            {['All', ...topics].map(item => <button key={item} aria-pressed={topic === item} onClick={() => setTopic(item)}>{item}</button>)}
          </div>
          <div className="discussion-list">
            {discussions.filter(post => topic === 'All' || topic === post.topic).map(post =>
              <article className="discussion" key={post.title}>
                <img src={'/' + post.image + '.webp'} alt="" />
                <div>
                  <p className="eyebrow">{post.topic} · {post.trail}</p>
                  <h3>{post.title}</h3>
                  <p>{post.body}</p>
                </div>
              </article>
            )}
          </div>
          <p className="note">Sample discussions</p>
        </section>
        <aside className="draft-box" aria-labelledby="draft-title">
          <h2 id="draft-title">Draft a post</h2>
          <p>Drafts are private to your account.</p>
          <form className="note-form" onSubmit={postNote}>
            <label htmlFor="topic">Topic</label>
            <select id="topic" name="topic">{topics.map(item => <option key={item}>{item}</option>)}</select>
            <label htmlFor="post-title">Title</label>
            <input id="post-title" name="title" maxLength="80" required />
            <label htmlFor="note">Message</label>
            <textarea id="note" name="note" rows="4" maxLength="280" required />
            <button disabled={!record.editable} className="button store-add">Save draft</button>
          </form>
          {posts.length > 0 && <div className="drafts" aria-live="polite">
            <h3>Your drafts</h3>
            {posts.map((post, i) => <div key={i}>
              {post.title && <strong>{post.title}</strong>}
              <p>{typeof post === 'string' ? post : post.body}</p>
            </div>)}
          </div>}
          <a className="button outline" href="/groups/">Browse trekking groups <span aria-hidden="true">→</span></a>
        </aside>
      </div>
    </Panel>,

    'safety': <Panel id="safety" title="Safety check-in">
      <p>Record a practice check-in in your account. This demo sends no alerts.</p>
      <button disabled={!record.editable} className="button outline" onClick={() => save(new Date().toISOString())}>Record check-in</button>
      {checkIn && <p role="status">Last check-in {new Date(checkIn).toLocaleString()}</p>}
    </Panel>,

    'conditions': <Panel id="conditions" title="Trail conditions">
      <p>Sample trail report</p>
      <dl>
        {(page==='conditions'?content:[]).map(([label,value])=><React.Fragment key={label}><dt>{label}</dt><dd>{value}</dd></React.Fragment>)}
      </dl>
    </Panel>,

    'assistant': <Panel id="assistant" title="Trek assistant">
      <p>Preview a basic packing list by trip type.</p>
      <label htmlFor="trip-type">Trip type </label>
      <select id="trip-type" value={trip} onChange={event => setTrip(event.target.value)}>
        {Object.keys(packing).map(type => <option key={type}>{type}</option>)}
      </select>
      <ul>{(packing[trip]||[]).map(item => <li key={item}>{item}</li>)}</ul>
    </Panel>,
  }
  return <div className="page-content"><RecordNotice record={record} label={label}/>{panels[page]}</div>
}
