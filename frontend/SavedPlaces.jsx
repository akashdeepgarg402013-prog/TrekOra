import React, { useEffect, useState } from 'react'
import { getCatalogPlace } from './catalog.js'

export default function SavedPlaces({ plan, saveDisabled, toggleTrail }) {
  const [places, setPlaces] = useState({})
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const keys = plan.filter(key => key.startsWith('catalog:'))
  const keyList = keys.join('|')

  useEffect(() => {
    let current = true
    setFailed(false)
    const ids = keyList.split('|').filter(Boolean)
    Promise.allSettled(ids.map(key => getCatalogPlace(key.slice(8)))).then(results => {
      if (!current) return
      const entries = {}
      for (const [index, result] of results.entries()) {
        if (result.status === 'fulfilled') entries[ids[index]] = result.value
      }
      setPlaces(entries)
      setFailed(results.some(result => result.status === 'rejected'))
    })
    return () => { current = false }
  }, [keyList, attempt])

  return <div className="saved-destination-list">
    <h2>Saved destinations</h2>
    {failed && <p role="status">Some place names couldn’t load. <button className="save" type="button" onClick={() => setAttempt(n => n + 1)}>Try again</button></p>}
    <ul>
      {keys.map(key => {
        const place = places[key]
        const detail = '/explore/?' + new URLSearchParams({ place:key.slice(8) })
        const offline = place && '/offline-map/?' + new URLSearchParams({ lat:place.lat, lon:place.lon, name:place.name })
        return <li key={key}>
          <div><a className="text-link" href={detail}>{place?.name || 'Saved destination'}</a>
            {place && <p>{place.state} · {place.kind}</p>}
          </div>
          <div>{offline && <a className="button outline" href={offline}>Offline map</a>}
            <button type="button" className="save" disabled={saveDisabled} onClick={() => toggleTrail(key)} aria-label={'Remove ' + (place?.name || 'destination') + ' from plan'}>Remove</button>
          </div>
        </li>
      })}
    </ul>
  </div>
}
