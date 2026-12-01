import React, { useEffect, useId, useState } from 'react'
import './mood-picker.css'

export const moods = [
  ['treks', 'Treks', '/trail-photos/kedarkantha.webp'],
  ['heritage', 'Heritage & Historical', '/mood-photos/heritage.webp'],
  ['devotional', 'Devotional Places', '/mood-photos/devotional.webp'],
  ['wildlife', 'Wildlife', '/mood-photos/wildlife.webp'],
  ['hill-stations', 'Hill Stations', '/mood-photos/hill-stations.webp'],
  ['hidden-heavens', 'Hidden Heavens', '/trail-photos/flowers.webp'],
  ['lakes', 'Lakes', '/mood-photos/lakes.webp'],
  ['waterfalls', 'Waterfalls', '/mood-photos/waterfalls.webp'],
  ['beaches', 'Beaches', '/mood-photos/beaches.webp'],
  ['caves', 'Caves', '/mood-photos/caves.webp'],
]

export function MoodPicker({ selected = '', onSelect, getHref = key => '/explore/?mood=' + key }) {
  const lastTwo = moods.slice(8).some(([key]) => key === selected)
  const [showAll, setExpanded] = useState(lastTwo)
  useEffect(() => { if (lastTwo) setExpanded(true) }, [selected, lastTwo])
  const id = useId()
  return <section className="mood-picker" aria-labelledby={id + '-title'}>
    <header><h2 id={id + '-title'}>Explore by Mood</h2><span>10 categories</span></header>
    <ul id={id + '-choices'}>
      {moods.slice(0, showAll ? moods.length : 8).map(([key, label, image]) =>
        <li key={key}><a href={getHref(key)} aria-current={selected === key ? 'true' : undefined}
          onClick={onSelect && (event => {
            if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
              event.preventDefault()
              onSelect(key)
            }
          })}>
          <span className="mood-picture"><img src={'/mood-photos/' + image.split('/').pop().replace('.webp', '-icon.webp')} alt="" decoding="async" loading="lazy" /></span>
          <span className="mood-label">{label}</span>
        </a></li>
      )}
    </ul>
    <button className="mood-expand" type="button" aria-expanded={showAll} aria-controls={id + '-choices'}
      onClick={() => setExpanded(value => !value)}>
      <span>{showAll ? 'Show fewer categories' : 'Show all categories'}</span><i aria-hidden="true" />
    </button>
  </section>
}
