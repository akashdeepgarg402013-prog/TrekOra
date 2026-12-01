import React, { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { isInIndia, indiaOutline } from './india-boundary.js'
import { areaBounds } from './map-geometry.js'
import { searchAllPlaces } from './catalog.js'
import { downloadAreaMap } from './offline-export.js'
import './offline-map.css'

const countryBounds = [[6.1, 67.4], [37.2, 97.7]]
const widths = [1, 2, 4, 8]
const coverageError = 'Choose a point inside India. You can also search by place name.'
const quickPicks = [
  { name: 'Manali', lat: 32.2432, lon: 77.1892 },
  { name: 'Hampi', lat: 15.335, lon: 76.46 },
  { name: 'Munnar', lat: 10.0892, lon: 77.0597 },
]

function readLink() {
  const params = new URLSearchParams(location.search)
  const rawLat = params.get('lat'), rawLon = params.get('lon')
  const lat = Number(rawLat), lon = Number(rawLon)
  const km = Number(params.get('km'))
  const valid = rawLat?.trim() && rawLon?.trim() && isInIndia(lat, lon)
  return {
    selection: valid ? { lat, lon, name: params.get('name')?.trim().slice(0, 140) || 'Dropped pin' } : null,
    error: !valid && (rawLat !== null || rawLon !== null) ? coverageError : '',
    width: widths.includes(km) ? km : 2,
  }
}

function updateLink(selection, width) {
  const url = new URL(location.href)
  for (const key of ['lat', 'lon', 'name', 'km']) url.searchParams.delete(key)
  if (selection) {
    url.searchParams.set('lat', String(selection.lat))
    url.searchParams.set('lon', String(selection.lon))
    url.searchParams.set('name', selection.name)
    url.searchParams.set('km', String(width))
  }
  history.replaceState(history.state, '', url)
}

function PlaceSearch({ onPick }) {
  const [query, setQuery] = useState('')
  const [retry, setRetry] = useState(0)
  const [lookup, setLookup] = useState({ query: '', results: [] })
  const term = query.trim()

  useEffect(() => {
    if (term.length < 2) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const results = await searchAllPlaces(term, { limit: 12 })
        if (active) setLookup({ query: term, results })
      } catch {
        if (active) setLookup({ query: term, error: true })
      }
    }, 220)
    return () => { clearTimeout(timer); active = false }
  }, [term, retry])

  function pick(place) {
    onPick(place)
    setQuery('')
  }

  return <div className="sheet-search">
    <label htmlFor="area-query">Find a place</label>
    <div className="sheet-search-input">
      <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10" cy="10" r="6.8" /><path d="m15 15 5.5 5.5" /></svg>
      <input type="search" id="area-query" autoComplete="off" placeholder="Search India by place or trek" value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    {term.length >= 2 && <div aria-live="polite" className="sheet-matches">
      {lookup.query !== term ? <p>Searching places…</p> : lookup.error ? <p>Place search is unavailable. <button type="button" className="sheet-link" onClick={() => { setLookup({ query: '' }); setRetry(value => value + 1) }}>Retry search</button></p> : lookup.results.length ?
        <ul aria-label="Matching places">{lookup.results.map(place => <li key={place.id}>
          <button type="button" onClick={() => pick(place)}>
            <strong>{place.name}</strong><small>{place.state || 'India'} · {place.kind} · {place.lat.toFixed(3)}°, {place.lon.toFixed(3)}°</small>
          </button>
        </li>)}</ul> : <p>No match. Try a nearby town, enter coordinates, or tap the map.</p>}
    </div>}
    {!term && <div className="sheet-suggestions"><span>Try</span>{quickPicks.map(place => <button type="button" key={place.name} onClick={() => pick(place)}>{place.name}</button>)}</div>}
  </div>
}

function Coordinates({ onPick }) {
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  return <details className="sheet-coords">
    <summary>Enter coordinates</summary>
    <form onSubmit={event => {
      event.preventDefault()
      onPick({ name: 'Dropped pin', lat: Number(lat), lon: Number(lon) })
    }}>
      <label>Latitude<input aria-label="Latitude" type="number" step="any" min="-90" max="90" placeholder="32.2432" required value={lat} onChange={event => setLat(event.target.value)} /></label>
      <label>Longitude<input aria-label="Longitude" type="number" step="any" min="-180" max="180" placeholder="77.1892" required value={lon} onChange={event => setLon(event.target.value)} /></label>
      <button type="submit" className="sheet-locate">Place pin</button>
    </form>
  </details>
}

function AreaMap({ selection, km, onPick, onReset }) {
  const canvas = useRef(null)
  const mapRef = useRef(null)
  const marks = useRef(null)
  const onPickRef = useRef(onPick)
  useEffect(() => { onPickRef.current = onPick }, [onPick])
  const [tileError, setTileError] = useState(false)

  useEffect(() => {
    const map = L.map(canvas.current, {
      scrollWheelZoom: false, zoomControl: false, zoomSnap: .25, minZoom: 3, maxZoom: 19,
      maxBounds: [[-7, 52], [48, 114]], maxBoundsViscosity: .7,
    })
    mapRef.current = map
    map.fitBounds(countryBounds, { padding: [8, 8], animate: false })
    let failed = false
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, noWrap: true,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).on('loading', () => { failed = false }).on('tileerror', () => { failed = true }).on('load', () => setTileError(failed)).addTo(map)
    const outline = L.geoJSON(indiaOutline, {
      interactive: false,
      style: { color: '#27604e', weight: 1.6, opacity: .8, fillColor: '#476e44', fillOpacity: .07 },
      attribution: 'Boundary: <a href="https://www.geoboundaries.org/api/current/gbOpen/IND/ADM0/">geoBoundaries / DataMeet</a> (<a href="https://creativecommons.org/licenses/by/2.5/in/">CC BY 2.5 IN</a>)',
    }).addTo(map)
    map.on('zoomend', () => {
      if (map.getZoom() > 8) map.removeLayer(outline)
      else if (!map.hasLayer(outline)) outline.addTo(map)
    })
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map)
    marks.current = L.layerGroup().addTo(map)
    map.on('click', ({ latlng }) => onPickRef.current({ name: 'Dropped pin', lat: latlng.lat, lon: latlng.lng }))
    const observer = typeof ResizeObserver === 'function' && new ResizeObserver(() => map.invalidateSize())
    if (observer) observer.observe(canvas.current)
    return () => { if (observer) observer.disconnect(); map.remove(); mapRef.current = null }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    marks.current.clearLayers()
    if (!selection) {
      map.fitBounds(countryBounds, { padding: [8, 8], animate: false })
      return
    }
    const { lat, lon } = selection
    const [west, south, east, north] = areaBounds(lat, lon, km)
    const bounds = L.latLngBounds([south, west], [north, east])
    L.rectangle(bounds, { interactive: false, color: '#234f3b', weight: 3, fillColor: '#3a8155', fillOpacity: .18, dashArray: '8 5' }).addTo(marks.current)
    L.circleMarker([lat, lon], { interactive: false, radius: 7, color: '#fffdf4', weight: 3, fillColor: '#284f39', fillOpacity: 1 }).addTo(marks.current)
    map.fitBounds(bounds, { padding: [35, 50], maxZoom: 16, animate: false })
  }, [selection, km])

  return <div className="sheet-chart">
    <div className="sheet-map-frame">
      <div ref={canvas} className="sheet-map" aria-label="Interactive map of India. Click a point to select its download area." />
      {selection && <button type="button" className="sheet-india" onClick={onReset}>India overview</button>}
    </div>
    <div className="sheet-map-caption"><span className="sheet-swatch" aria-hidden="true" />{selection ? 'Download boundary' : 'Tap the map to drop a pin'}</div>
    {tileError && <p className="sheet-tile-error" role="status">Some background tiles are unavailable. You can still select a place by name or coordinates.</p>}
  </div>
}

export default function OfflineMap() {
  const [initial] = useState(readLink)
  const [selection, setSelection] = useState(initial.selection)
  const [km, setKm] = useState(initial.width)
  const [notice, setNotice] = useState(initial.error)
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(null)
  const inFlight = useRef(null)

  const clearDownload = useCallback(() => {
    inFlight.current?.abort()
    inFlight.current = null
    setBusy(false)
    setReady(null)
    setNotice('')
  }, [])
  useEffect(() => () => inFlight.current?.abort(), [])

  function choose(place) {
    if (!isInIndia(place.lat, place.lon)) {
      setNotice(coverageError)
      return
    }
    clearDownload()
    const pin = { name: place.name, lat: Math.round(place.lat * 1e6) / 1e6, lon: Math.round(place.lon * 1e6) / 1e6 }
    setSelection(pin)
    updateLink(pin, km)
  }

  function changeSize(value) {
    if (km === value) return
    clearDownload()
    setKm(value)
    updateLink(selection, value)
  }

  function reset() {
    clearDownload()
    setSelection(null)
    updateLink(null, km)
  }

  async function download() {
    if (!selection || inFlight.current) return
    const title = selection.name === 'Dropped pin' ? 'India map ' + selection.lat.toFixed(3) + ', ' + selection.lon.toFixed(3) : selection.name
    setNotice('')
    if (ready) {
      try { downloadAreaMap(ready.data, { title }) } catch { setNotice('This browser could not save the file. Try its download-enabled browser view.') }
      return
    }
    const request = new AbortController()
    inFlight.current = request
    setBusy(true)
    try {
      const params = new URLSearchParams({ lat: selection.lat, lon: selection.lon, km })
      const response = await fetch('/api/map-area?' + params, { headers: { Accept: 'application/json' }, signal: request.signal })
      const data = await response.json().catch(() => null)
      if (request.signal.aborted) return
      if (!response.ok || !Array.isArray(data?.features) || !data.features.length) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'No map file was returned. Check your connection and try again.')
      }
      setReady({ data })
      downloadAreaMap(data, { title })
    } catch (error) {
      if (!request.signal.aborted) setNotice(error instanceof TypeError ? 'Could not reach the map service. Check your connection and try again.' : error.message || 'The map could not be saved. Try again.')
    } finally {
      if (inFlight.current === request) { inFlight.current = null; setBusy(false) }
    }
  }

  return <section className="offline-sheet" aria-labelledby="offline-title">
    <header className="sheet-header">
      <a className="sheet-back" href="/">Home</a>
      <h1 id="offline-title">Offline maps</h1>
      <p>Choose a patch of India to carry with you. Save its paths, roads and places in a map that opens offline.</p>
    </header>
    <div className="sheet-workspace">
      <div className="sheet-location">
        <PlaceSearch onPick={choose} />
        <Coordinates onPick={choose} />
      </div>
      <AreaMap selection={selection} km={km} onPick={choose} onReset={reset} />
      <div className="sheet-download">
        <div className="sheet-center" aria-live="polite">
          <span>Map centre</span>
          <strong>{selection ? selection.name : 'Choose a location'}</strong>
          {selection && <small>{selection.lat.toFixed(5)}° N · {selection.lon.toFixed(5)}° E</small>}
        </div>
        <fieldset className="sheet-sizes">
          <legend>Area width</legend>
          <div>{widths.map(width => <label key={width}><input type="radio" name="area-width" value={width} checked={km === width} onChange={() => changeSize(width)} /><span>{width} km</span></label>)}</div>
        </fieldset>
        <p className="sheet-footprint">{km} km × {km} km square · {km * km} km²</p>
        <button type="button" className="sheet-download-button" disabled={!selection || busy} onClick={download}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg>
          {busy ? 'Preparing map…' : ready ? 'Save file again' : 'Download area map'}
        </button>
        <div className="sheet-status" role="status">
          {notice ? <p className="sheet-warning">{notice}</p> : busy ? <p>Gathering mapped features. Larger areas can take a minute.</p> : ready ? <p>Map ready. Open the downloaded HTML in a browser to search places and find walking routes along connected paths.</p> : <p>Download while online. Open the saved HTML file in your browser on the trail.</p>}
        </div>
      </div>
    </div>
    <p className="sheet-credits">Walking routes use mapped paths inside the downloaded square. Coverage varies by area. Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Place search includes <a href="https://www.geonames.org/">GeoNames</a>. <a href="/map-credits.html">Map and boundary credits</a>.</p>
  </section>
}
