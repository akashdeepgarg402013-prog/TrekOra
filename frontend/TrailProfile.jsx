import React from 'react'
import { cameraPose, elevation } from './terrain.js'

// Sample the ground beneath the route, excluding the camera's artificial lift.
const samples = Array.from({ length: 121 }, (_, i) => {
  const [x, , z] = cameraPose(i / 120).position
  return elevation(x, z)
})
const bottom = Math.min(...samples)
const span = Math.max(1, Math.max(...samples) - bottom)
const levels = samples.map(h => .12 + .76 * (h - bottom) / span)
const line = levels.map((level, i) => {
  const x = 1000 * i / (levels.length - 1)
  return `${i ? 'L' : 'M'}${x.toFixed(1)},${(40 * (1 - level)).toFixed(1)}`
}).join(' ')

export function profileLevel(progress) {
  const index = progress * (levels.length - 1)
  const left = Math.floor(index)
  const right = Math.min(left + 1, levels.length - 1)
  return levels[left] + (levels[right] - levels[left]) * (index - left)
}

export default function TrailProfile({ chapters, chapter, travelTo, slider, value }) {
  return <nav className="trail-atlas" aria-label="Journey chapters">
    <div className="atlas-caption"><span>Trail elevation</span><span ref={value}>0%</span></div>
    <div className="atlas-graph">
      <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path className="atlas-relief" d={`${line} L1000,40 L0,40 Z`} />
        <path className="atlas-ridge" d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="atlas-completed" aria-hidden="true" />
      <span className="atlas-pin" aria-hidden="true" />
      <input ref={slider} type="range" min="0" max="100" step="0.1" defaultValue="0"
        aria-label="Position on the mountain trail"
        onChange={e => travelTo(Number(e.target.value) / 100, true)} />
    </div>
    <div className="atlas-waypoints">
      {chapters.map((item, i) => <button key={item.title} onClick={() => travelTo(item.at)}
        aria-label={`Go to ${item.title}`} aria-current={chapter === i ? 'step' : undefined}>
        <span className="waypoint-tick" aria-hidden="true" />{item.short}
      </button>)}
    </div>
  </nav>
}
