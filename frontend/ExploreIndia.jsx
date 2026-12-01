import React, { useEffect, useMemo, useRef, useState } from 'react'
import { getCatalogPlace, loadCatalog, searchAllPlaces, searchCatalog } from './catalog.js'
import catalogInfo from './catalog-index.json'
import { MoodPicker, moods } from './MoodPicker.jsx'
import './explore-india.css'

export { MoodPicker }
const locations = {
  treks: 'Kedarkantha, Uttarakhand',
  heritage: 'Hawa Mahal, Jaipur',
  devotional: 'Harmandir Sahib, Amritsar',
  wildlife: 'Ranthambore National Park, Rajasthan',
  'hill-stations': 'Munnar, Kerala',
  'hidden-heavens': 'Valley of Flowers, Uttarakhand',
  lakes: 'Pangong Tso, Ladakh',
  waterfalls: 'Athirappilly Falls, Kerala',
  beaches: 'Radhanagar Beach, Andaman Islands',
  caves: 'Ajanta Caves, Maharashtra',
}
const allStates = catalogInfo.states.filter(state => state !== 'India')
const PAGE_SIZE = 24

function readFilters() {
  const params = new URLSearchParams(window.location.search)
  const mood = params.get('mood') || ''
  return {
    mood: moods.some(([key]) => key === mood) ? mood : '',
    state: params.get('state') || '',
    q: params.get('q') || '',
    place: params.get('place') || '',
  }
}

function exploreUrl(filters) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
  return '/explore/' + (params.size ? '?' + params.toString() : '')
}

function useFilters() {
  const [filters, set] = useState(readFilters)
  useEffect(() => {
    const onPop = () => set(readFilters())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  function update(changes, replace) {
    const next = { ...readFilters(), ...changes }
    const url = exploreUrl(next)
    if (url !== window.location.pathname + window.location.search) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', url)
    }
    set(next)
  }
  return [filters, update]
}

function intercept(event, change) {
  if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  change()
}

function mapLink(place) {
  return '/offline-map/?' + new URLSearchParams({ lat: place.lat, lon: place.lon, name: place.name })
}
function saveKey(place) {
  return place.guide ? place.name : 'catalog:' + place.id
}
function formatKind(kind = 'Place') {
  return kind.replace(/[-_]/g, ' ').replace(/^\w/, first => first.toUpperCase())
}

function SavePlace({ place, plan, saveDisabled, toggleTrail }) {
  const key = saveKey(place)
  const saved = plan.includes(key)
  return <button className="ex-save" type="button" disabled={saveDisabled} aria-pressed={saved}
    aria-label={(saved ? 'Remove ' : 'Save ') + place.name + (saved ? ' from my plan' : ' to my plan')}
    onClick={() => toggleTrail(key)}>{saved ? 'Saved to plan' : 'Save to plan'}</button>
}

function Destination({ id, catalog, filters, update, plan, saveDisabled, toggleTrail }) {
  const entry = catalog?.find(item => item.id === id)
  const [lookup, setLookup] = useState(null)
  const [attempt, retry] = useState(0)
  const heading = useRef(null)
  useEffect(() => {
    if (entry) return
    let live = true
    getCatalogPlace(id).then(place => {
      if (live) setLookup({ id, place })
    }).catch(() => {
      if (live) setLookup({ id, error: true })
    })
    return () => { live = false }
  }, [entry, id, attempt])
  const resolved = Boolean(entry || lookup?.id === id)
  const place = entry || (lookup?.id === id && lookup.place)
  useEffect(() => { if (resolved) heading.current?.focus({ preventScroll: true }) }, [id, resolved])
  const back = { ...filters, place: '' }
  const knownImage = place?.guide && { Kedarkantha: 'kedarkantha', 'Hampta Pass': 'hampta', 'Valley of Flowers': 'flowers' }[place.name]
  const source = (typeof place?.source === 'string' && /^https?:\/\//.test(place.source)) ? place.source
    : /^gn-\d+$/.test(id) ? 'https://www.geonames.org/' + id.slice(3) : ''
  return <section className="ex-detail">
    <a className="ex-back" href={exploreUrl(back)} onClick={event => intercept(event, () => update(back))}>Back to places</a>
    {!resolved ? <p role="status">Finding this place…</p> : !place ? <>
      <h1 ref={heading} tabIndex="-1">{lookup?.error ? 'Couldn’t load this place' : 'Place not found'}</h1>
      {lookup?.error && <button className="ex-secondary" onClick={() => { setLookup(null); retry(value => value + 1) }}>Try again</button>}
    </> : <>
      <div className="ex-place-heading">
        <div><p className="ex-place-type">{formatKind(place.kind)}</p>
          <h1 ref={heading} tabIndex="-1">{place.name}</h1><p className="ex-region">{place.state && place.state !== 'India' ? place.state + ' · India' : 'India'}</p></div>
        {knownImage && <img src={'/trail-photos/' + knownImage + '.webp'} alt={place.name} />}
      </div>
      {place.tagline && <p className="ex-tagline">{place.tagline}</p>}
      <dl className="ex-facts">
        <div><dt>Latitude</dt><dd>{Number(place.lat).toFixed(4)}° N</dd></div>
        <div><dt>Longitude</dt><dd>{Number(place.lon).toFixed(4)}° E</dd></div>
        {place.moods?.length > 0 && <div><dt>Explore by Mood</dt><dd>{moods.filter(([slug]) => place.moods.includes(slug)).map(([, name]) => name).join(', ')}</dd></div>}
      </dl>
      <div className="ex-place-actions">
        {place.guide && <a className="ex-primary" href={place.guide}>Read trek guide</a>}
        <a className={place.guide ? 'ex-secondary' : 'ex-primary'} href={mapLink(place)}>Download area map</a>
        <SavePlace {...{ place, plan, saveDisabled, toggleTrail }} />
      </div>
      {source && <p className="ex-source"><a href={source}>View location source</a></p>}
    </>}
  </section>
}

function ResultRow({ place, href, open, plan, saveDisabled, toggleTrail }) {
  return <li className="ex-row">
    <div className="ex-row-name"><span>{formatKind(place.kind)}</span>
      <a href={href} onClick={event => intercept(event, open)}>{place.name}</a></div>
    <p className="ex-row-state">{place.state}</p>
    <div className="ex-row-actions"><a href={mapLink(place)} aria-label={'Download an area map around ' + place.name}>Offline map</a>
      <SavePlace {...{ place, plan, saveDisabled, toggleTrail }} /></div>
  </li>
}

function Directory({ catalog, loadError, retry, filters, update, plan, saveDisabled, toggleTrail }) {
  const { mood, q, state } = filters
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [remote, setRemote] = useState(null)
  const [searchAttempt, trySearch] = useState(0)
  const query = q.trim()
  const broad = query.length >= 2
  const requestKey = JSON.stringify([query, mood, state, limit, searchAttempt])
  const selectedMood = moods.find(([key]) => key === mood)
  useEffect(() => { setLimit(PAGE_SIZE) }, [query, mood, state])
  useEffect(() => {
    if (!broad) return
    let live = true
    const timer = setTimeout(() => {
      searchAllPlaces(query, { state, mood, limit: limit + 1 }).then(rows => {
        if (live) setRemote({ requestKey, rows })
      }).catch(() => { if (live) setRemote({ requestKey, error: true }) })
    }, 160)
    return () => { live = false; clearTimeout(timer) }
  }, [broad, query, state, mood, limit, requestKey])
  const preview = useMemo(() => {
    if (!catalog) return []
    const items = mood ? catalog.filter(item => item.moods?.includes(mood)) : catalog
    return searchCatalog(items, query, { state, limit: limit + 1 })
  }, [catalog, query, state, mood, limit])
  const complete = broad && remote?.requestKey === requestKey
  const rows = complete && remote.rows ? remote.rows : preview
  const searching = broad && !complete
  function clear() { update({ mood: '', q: '', state: '', place: '' }) }
  return <section className="ex-directory" id="places" aria-labelledby="ex-directory-title">
    <div className="ex-dir-head"><h2 id="ex-directory-title">{selectedMood ? selectedMood[1] : 'Places to explore'}</h2>
      <a className="ex-map-link" href="/trek-map/">Explore the map</a></div>
    <form className="ex-filters" onSubmit={event => event.preventDefault()} role="search">
      <label><span>Search places</span><input type="search" autoComplete="off" value={q}
        placeholder="Try a trek, town or landmark" onChange={event => update({ q: event.target.value }, true)} /></label>
      <label><span>State or territory</span><select value={state} onChange={event => update({ state: event.target.value })}>
        <option value="">All of India</option>{allStates.map(name => <option key={name} value={name}>{name}</option>)}
      </select></label>
      {(q || state || mood) && <button className="ex-clear" type="button" onClick={clear}>Clear filters</button>}
    </form>
    <div className="ex-status" role="status" aria-live="polite">
      {loadError && !catalog && !broad ? <>Couldn’t load places. <button onClick={retry}>Try again</button></>
        : searching ? 'Searching India…'
        : broad && remote?.requestKey === requestKey && remote.error ? <>The nationwide search is unavailable. Showing matches from the discovery catalog. <button onClick={() => trySearch(n => n + 1)}>Try again</button></>
        : !catalog && !complete ? 'Loading places…'
        : rows.length ? 'Showing ' + Math.min(rows.length, limit).toLocaleString('en-IN') + (rows.length > limit ? ' places' : rows.length === 1 ? ' place' : ' places')
        : 'No places match these filters. Try another name or state.'}
    </div>
    <ul className="ex-list">
      {rows.slice(0, limit).map(place => <ResultRow key={place.id} place={place} href={exploreUrl({ ...filters, place: place.id })}
        open={() => { update({ place: place.id }); window.scrollTo(0, 0) }} {...{ plan, saveDisabled, toggleTrail }} />)}
    </ul>
    {rows.length > limit && <button type="button" className="ex-more" onClick={() => setLimit(n => n + PAGE_SIZE)}>Show more places</button>}
  </section>
}

export default function ExploreIndia({ plan = [], saveDisabled, toggleTrail }) {
  const [filters, update] = useFilters()
  const [catalog, setCatalog] = useState(null)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let live = true
    loadCatalog().then(rows => { if (live) setCatalog(rows) })
      .catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [attempt])
  const mood = moods.find(([slug]) => slug === filters.mood)
  const previousPlace = useRef('')
  useEffect(() => {
    if (previousPlace.current && !filters.place) {
      const link = [...document.querySelectorAll('.ex-row-name a')].find(node => new URL(node.href).searchParams.get('place') === previousPlace.current)
      if (link) link.focus()
      else document.getElementById('places')?.scrollIntoView?.({ block: 'start' })
    }
    previousPlace.current = filters.place
  }, [filters.place])
  const props = { filters, update, catalog, plan, saveDisabled, toggleTrail }
  if (filters.place) return <div className="explore-india"><Destination id={filters.place} {...props} /></div>
  return <div className="explore-india">
    <div className="ex-top">
      <div className="ex-cover">
        <img src={mood ? mood[2] : '/trail-photos/hampta.webp'} alt="" fetchPriority="high" />
        <div className="ex-cover-copy"><h1>Explore India</h1><p>Search {catalogInfo.records.toLocaleString('en-IN')} place records across India and browse mapped trekking routes.</p></div>
        <span className="ex-cover-caption">{mood ? locations[mood[0]] : 'Hampta Pass, Himachal Pradesh'}</span>
      </div>
      <MoodPicker selected={filters.mood} getHref={key => exploreUrl({ ...filters, place: '', mood: key })}
        onSelect={key => {
          update({ place: '', mood: key })
          document.getElementById('places')?.scrollIntoView?.({ block: 'start' })
        }} />
    </div>
    <Directory {...props} loadError={error} retry={() => { setError(false); retry(n => n + 1) }} />
    <p className="ex-credit">Place data includes <a href="https://www.geonames.org/">GeoNames</a> under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Hiking routes include © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. <a href="/map-credits.html">Map credits</a> · <a href="/mood-photos/credits.html">Photo credits</a></p>
  </div>
}
