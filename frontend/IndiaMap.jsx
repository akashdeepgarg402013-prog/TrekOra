import React, { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './india-atlas.css'
import { trekLocations } from './trekLocations.js'
import { loadCatalog, searchAllPlaces } from './catalog.js'
import { indiaOutline } from './india-boundary.js'

const indiaView = [[6.7, 68], [37.1, 97.6]]
const pinLimit = 40
const legacy = new Map(trekLocations.map(trek => [trek.name, trek]))
const guidePins = trekLocations.map(trek => ({
  id: 'trek-' + (trek.slug || trek.name.toLowerCase().replaceAll(' ', '-')),
  name: trek.name, state: trek.states[0], kind: 'Trek', guide: trek.guide,
  lat: trek.coordinates[0], lon: trek.coordinates[1],
}))

function linksFor(place) {
  const trek = legacy.get(place.name)
  return {
    guide: place.guide || trek?.guide || '/explore/?' + new URLSearchParams({ place: place.id }),
    offline: '/offline-map/?' + new URLSearchParams({ lat: place.lat, lon: place.lon, name: place.name }),
    label: place.guide || trek?.guide ? 'Read trek guide' : 'View place',
  }
}

function mapPopup(place) {
  const content = document.createElement('div')
  content.className = 'atlas-popup'
  const title = document.createElement('strong')
  title.textContent = place.name
  const info = document.createElement('span')
  info.textContent = [place.kind, place.state].filter(Boolean).join(' · ')
  content.append(title, info)
  const { guide, offline, label } = linksFor(place)
  for (const [url, text] of [[guide, label], [offline, 'Download area map']]) {
    const link = document.createElement('a')
    link.href = url
    link.textContent = text
    content.append(link)
  }
  return content
}

function placeIcon(place) {
  const trek = legacy.get(place.name)
  if (!trek) return L.divIcon({ html: '', className: 'atlas-place-pin', iconSize: [15, 15], iconAnchor: [7, 7] })
  const photo = document.createElement('img')
  photo.src = '/' + trek.image + '-pin.webp'
  photo.alt = ''
  photo.draggable = false
  return L.divIcon({ html: photo, className: 'india-map-pin', iconSize: [34, 34], iconAnchor: [17, 17] })
}

function featuredPins(catalog, state) {
  const legacyPlaces = new Map(guidePins.map(place => [place.name, place]))
  for (const place of catalog) {
    if (legacyPlaces.has(place.name) && place.kind === 'Trek') legacyPlaces.set(place.name, place)
  }
  const items = [...legacyPlaces.values()].filter(place => !state || legacy.get(place.name).states.includes(state))
  const states = new Set(items.flatMap(place => legacy.get(place.name).states))
  const names = new Set(items.map(place => place.name))
  for (const place of catalog) {
    if ((state && place.state !== state) || (!state && (place.state === 'India' || states.has(place.state))) || names.has(place.name)) continue
    items.push(place)
    names.add(place.name)
    states.add(place.state)
    if (items.length === pinLimit) break
  }
  return items
}

export default function IndiaMap() {
  const [catalog, setCatalog] = useState([])
  const [catalogError, setCatalogError] = useState(false)
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  const [criteria, setCriteria] = useState({ text: '', state: '' })
  const [search, setSearch] = useState(null)
  const [selected, setSelected] = useState(null)
  const [tileError, setTileError] = useState(false)
  const container = useRef(null)
  const map = useRef(null)
  const pins = useRef(null)
  const markers = useRef(new Map())
  const states = useMemo(() => [...new Set([...catalog.map(p => p.state), ...trekLocations.flatMap(p => p.states)].filter(state => state && state !== 'India'))].sort(), [catalog])
  const featured = useMemo(() => featuredPins(catalog, criteria.state), [catalog, criteria.state])
  const matches = search?.criteria === criteria ? search : null
  const busy = Boolean(criteria.text && !matches)
  const visible = criteria.text ? matches?.items : featured

  useEffect(() => {
    let active = true
    setCatalogError(false)
    loadCatalog().then(items => { if (active) setCatalog(items) })
      .catch(() => { if (active) setCatalogError(true) })
    return () => { active = false }
  }, [reload])

  useEffect(() => {
    if (!criteria.text) return
    let active = true
    searchAllPlaces(criteria.text, { state: criteria.state, limit: pinLimit }).then(items => {
      if (active) setSearch({ criteria, items })
    }).catch(() => { if (active) setSearch({ criteria, error: true }) })
    return () => { active = false }
  }, [criteria])

  useEffect(() => {
    const instance = L.map(container.current, { scrollWheelZoom: false, maxZoom: 18 }).fitBounds(indiaView)
    map.current = instance
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).on('tileerror', () => setTileError(true)).addTo(instance)
    L.geoJSON(indiaOutline, {
      interactive: false, style: { color: '#527762', weight: 1, opacity: 0.65, fill: false },
      attribution: '<a href="https://www.geoboundaries.org/">geoBoundaries</a> / DataMeet',
    }).addTo(instance)
    pins.current = L.layerGroup().addTo(instance)
    return () => { instance.remove() }
  }, [])

  useEffect(() => {
    const instance = map.current
    const layer = pins.current
    layer.clearLayers()
    markers.current.clear()
    if (!visible) return
    const bounds = []
    for (const place of visible) {
      const point = [place.lat, place.lon]
      const marker = L.marker(point, { icon: placeIcon(place), title: place.name, alt: place.name })
        .bindPopup(() => mapPopup(place))
        .on('click', () => setSelected(place.id))
        .addTo(layer)
      markers.current.set(place.id, marker)
      bounds.push(point)
    }
    instance.fitBounds(bounds.length && (criteria.state || criteria.text) ? bounds : indiaView,
      { padding: [24, 24], maxZoom: 12, animate: false })
  }, [visible, criteria])

  function apply(text, state) {
    setSelected(null)
    setCriteria({ text: text.trim(), state })
  }

  function focus(place) {
    setSelected(place.id)
    map.current.setView([place.lat, place.lon], Math.max(10, map.current.getZoom()), { animate: false })
    markers.current.get(place.id)?.openPopup()
  }

  return <section className="india-map-section india-atlas" aria-label="India place map and directory">
    <form className="atlas-toolbar" role="search" aria-label="India map search" onSubmit={event => {
      event.preventDefault()
      apply(query, criteria.state)
    }}>
      <label className="atlas-field">Search places in India
        <input type="search" value={query} placeholder="Trek, town or landmark"
          onChange={event => { const value = event.target.value; setQuery(value); if (!value) apply('', criteria.state) }} />
      </label>
      <label className="atlas-field">State or union territory
        <select value={criteria.state} onChange={event => apply(query, event.target.value)}>
          <option value="">All of India</option>
          {states.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <button className="atlas-search" type="submit">Search map</button>
    </form>
    {catalogError && <p role="status">The place directory could not load. <button className="save" onClick={() => setReload(n => n + 1)}>Try again</button></p>}
    <div className="india-map-layout">
      <div ref={container} className="india-map" aria-label="Map of places in India" />
      <aside className="map-directory" aria-label="Map results">
        <h2>{criteria.text ? 'Search results' : (criteria.state || 'Across India')}</h2>
        <p className="atlas-count" role="status">
          {busy ? 'Searching the India directory…' : matches?.error ? 'Search is temporarily unavailable.' :
            criteria.text ? visible.length ? (visible.length === pinLimit ? 'Showing the first ' : '') + visible.length + (visible.length === 1 ? ' match' : ' matches') : 'No matching places. Try another name or state.' :
            'Selected places across ' + (criteria.state || 'the country') + '.'}
        </p>
        {matches?.error && <button className="save" onClick={() => apply(criteria.text, criteria.state)}>Retry search</button>}
        <ul>{visible?.map(place => {
          const active = selected === place.id
          const trek = legacy.get(place.name)
          const { guide, offline, label } = linksFor(place)
          return <li key={place.id}>
            <button type="button" aria-expanded={active} onClick={() => {
              if (active) { setSelected(null); map.current.closePopup() }
              else focus(place)
            }}>
              <strong>{place.name}</strong><span>{[place.kind, trek?.states.join(' · ') || place.state].filter(Boolean).join(' · ')}</span>
            </button>
            {active && <div className="atlas-details">
              {trek?.tagline && <p>{trek.tagline}</p>}
              {trek?.distance && <p>{trek.distance} on foot · {trek.level}</p>}
              <a href={guide}>{label}</a><a href={offline}>Download area map</a>
            </div>}
          </li>
        })}</ul>
      </aside>
    </div>
    {tileError && <p className="note" role="status">Some online map tiles could not load. Place search and the directory are still available.</p>}
    <p className="note">Pins show approximate place locations. Place names from GeoNames. <a href="/map-credits.html">Map credits</a>.</p>
  </section>
}
