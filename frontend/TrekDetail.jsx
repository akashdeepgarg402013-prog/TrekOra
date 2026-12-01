import React, { useEffect, useState } from 'react'
import TrekItinerary from './TrekItinerary.jsx'
import photos from './trekPhotos.json'

const chapters = {overview:'Overview', route:'Itinerary', logistics:'Getting there', packing:'Packing list', budget:'Budget', sources:'Sources'}
const fromHash = () => Object.hasOwn(chapters, location.hash.slice(1)) ? location.hash.slice(1) : 'overview'

export default function TrekDetail({ trek, saved, toggle, saveDisabled }) {
  const [chapter, select] = useState(fromHash)
  useEffect(() => {
    const sync = () => select(fromHash())
    window.addEventListener('hashchange',sync)
    return () => window.removeEventListener('hashchange',sync)
  }, [])
  const photo = photos[trek.image]
  const [budget, scope, source, sourceLabel] = trek.budgetEstimate
  const facts = [['Walking distance',trek.distance],['Highest point',trek.elevation],['Duration',trek.duration],['Difficulty',trek.level]]
  return <article className="photo-guide">
    <div className="guide-scenery" aria-hidden="true"><img src={'/trail-photos/'+trek.image+'.webp'} alt="" fetchPriority="high" /></div>
    <header className="guide-cover">
      <a className="guide-back" href="/explore/">‹ &nbsp; Explore treks</a>
      <div className="cover-copy"><p className="cover-region">{trek.region} · India</p><h1>{trek.name}</h1><p className="cover-tagline">{trek.tagline}</p>
      <button className="guide-save" disabled={saveDisabled} aria-pressed={saved} onClick={toggle}>{saved ? 'Saved · Remove from plan' : '+ Add to my plan'}</button></div>
      <dl className="cover-facts">{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </header>
    <div className="guide-reader">
      <nav aria-label="Trek guide sections">{Object.entries(chapters).map(([id,label])=><a key={id} href={'#'+id} aria-current={chapter===id?'location':undefined}>{label}</a>)}</nav>
      <section className="guide-entry" aria-label={chapters[chapter]}>
        {Object.keys(chapters).map(id=><span key={id} id={id} className="guide-anchor" />)}
        <h2>{chapters[chapter]}</h2>
        {chapter==='overview' && <><p>{trek.overview}</p><p>{trek.background}</p><h3>Best season</h3><p>{trek.season}</p><h3>Trail conditions</h3><p>{trek.difficulty}</p></>}
        {chapter==='route' && <><p>{trek.format} · {trek.route}</p><p><b>Start</b> {trek.start} &nbsp; <b>Finish</b> {trek.finish}</p><ol>{trek.stages.map(([stage,detail])=><li key={stage}><strong>{stage}</strong><br/>{detail}</li>)}</ol><TrekItinerary trek={trek}/></>}
        {chapter==='logistics' && <><h3>Transfers</h3><p>{trek.access}</p><h3>Overnight stops</h3><p>{trek.stay}</p><h3>Confirm before booking</h3><p>{trek.planningQuestion}</p><p>Check local access and conditions before you travel.</p></>}
        {chapter==='packing' && <><ul>{trek.pack.map(item=><li key={item}>{item}</li>)}</ul><a href="/store/">Browse gear store</a></>}
        {chapter==='budget' && <><h3>{budget} per person</h3><p>{scope}</p><p>Costs vary with group size, season and gear. Budget separately for travel to the starting city and personal gear.</p><p><a href={source}>{sourceLabel}</a></p><a href={'/plan/expenses/?trek='+trek.slug}>Plan my expenses</a></>}
        {chapter==='sources' && <><ul>{trek.sources.map(([label,href])=><li key={href}><a href={href}>{label}</a></li>)}</ul><h3>Landscape photograph</h3><p><a href={photo.url}>{photo.title}</a> · {photo.artist}. Resized and converted to WebP. <a href={photo.terms}>{photo.license}</a></p></>}
      </section>
    </div>
  </article>
}
