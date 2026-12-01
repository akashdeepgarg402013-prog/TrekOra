import { defaultQuality, qualityPresets } from './graphics.js'
import TrailProfile, { profileLevel } from './TrailProfile.jsx'
import React, { useEffect, useRef, useState } from 'react'

const chapters = [
  { at: 0, title: 'The trailhead', short: 'Base camp', subtitle: 'From the tents, the trail drops into the trees.' },
  { at: .33, title: 'Into the pines', short: 'Pine forest', subtitle: 'The river winds through the forest below the trail.' },
  { at: .66, title: 'The high country', short: 'High country', subtitle: 'Above the trees, the exposed rock gives way to snow.' },
  { at: 1, title: 'A wider world', short: 'Lookout', subtitle: 'Look back over the river and the route from camp.' },
]

export default function MountainScene() {
  const section = useRef(null)
  const canvas = useRef(null)
  const engine = useRef(null)
  const progress = useRef(0)
  const [status, setStatus] = useState('loading')
  const [chapter, setChapter] = useState(0)
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [quality, setQuality] = useState(defaultQuality)
  useEffect(() => { engine.current?.setQuality(quality) }, [quality, status])
  const motionRef = useRef(motion)
  const value = useRef(null)
  const slider = useRef(null)

  useEffect(() => {
    let disposed = false
    import('./mountainWorld.js').then(({ createMountainWorld }) => {
      if (disposed) return
      try {
        engine.current = createMountainWorld(canvas.current, () => {
          if (!disposed) setStatus('fallback')
        })
        engine.current.setProgress(progress.current, true)
        engine.current.setMotion(motionRef.current)
        setStatus('ready')
      } catch {
        setStatus('fallback')
      }
    }).catch(() => { if (!disposed) setStatus('fallback') })
    return () => { disposed = true; engine.current?.dispose(); engine.current = null }
  }, [])

  useEffect(() => {
    motionRef.current = motion
    engine.current?.setMotion(motion)
    let frame = 0
    const update = () => {
      frame = 0
      const el = section.current
      const distance = el.offsetHeight - window.innerHeight
      const p = motion && status !== 'fallback' && distance > 0 ? Math.max(0, Math.min(1, -el.getBoundingClientRect().top / distance)) : 0
      progress.current = p
      engine.current?.setProgress(p)
      el.style.setProperty('--intro-opacity', Math.max(0, 1 - p / .14))
      el.style.setProperty('--intro-shift', `${-p * 160}px`)
      el.style.setProperty('--chapter-opacity', Math.min(1, Math.max(0, (p - .12) * 9)))
      el.classList.toggle('journey-started', p > .14)
      const percent = Math.round(p * 100)
      if (value.current) value.current.textContent = `${percent}%`
      if (slider.current) {
        slider.current.value = String(p * 100)
        slider.current.setAttribute('aria-valuetext', `${percent}% of the trail`)
        el.style.setProperty('--trail-progress', `${p * 100}%`)
        el.style.setProperty('--trail-elevation', `${profileLevel(p) * 100}%`)
      }
      setChapter(p < .22 ? 0 : p < .55 ? 1 : p < .88 ? 2 : 3)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const preference = e => setMotion(!e.matches)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    media.addEventListener('change', preference)
    update()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      media.removeEventListener('change', preference)
    }
  }, [motion, status])

  function travelTo(p, immediate = false) {
    const el = section.current
    window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top + p * (el.offsetHeight - window.innerHeight), behavior: motion && !immediate ? 'smooth' : 'instant' })
  }

  function toggleMotion() {
    const top = window.scrollY + section.current.getBoundingClientRect().top
    setMotion(!motion)
    window.scrollTo({ top, behavior: 'instant' })
  }

  return <section ref={section} className={`mountain-journey ${!motion || status === 'fallback' ? 'journey-still' : ''}`} aria-label="A journey through the Himalayas">
    <div className="journey-viewport">
      <img className="journey-backdrop" src="/hero.webp" alt="" />
      <canvas ref={canvas} className={`journey-canvas ${status === 'ready' ? 'is-ready' : ''}`} aria-label="3D Himalayan landscape. Scroll down to travel along the trail, or use the chapter buttons." />
      <div className="journey-shade" aria-hidden="true" />
      <div className="journey-topline">

        <a href="#tools-title">Skip to trek planning</a>
      </div>
      <div className="journey-intro" inert={chapter > 0 ? true : undefined}>
        <p className="eyebrow">Trackora field atlas</p>
        <h1>Through the<br /><em>Himalayas.</em></h1>
        <p className="journey-description">Follow the river from base camp to the high ridge.</p>
        <div className="journey-actions">
          <a className="button primary" href="/explore/">Explore treks</a>
          <a href="/groups/">Find a group</a>
        </div>
      </div>
      <div className="journey-compass" aria-hidden="true"><span>N</span><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" /><path d="M32 10 38 38 32 33 26 38Z" /><path d="M32 54V45M10 32H19M45 32H54" /></svg></div>
      <div className="journey-chapter" aria-live="polite" aria-atomic="true">
        <p className="eyebrow">Himalayan field atlas</p>
        <h2>{chapters[chapter].title}</h2>
        <p>{chapters[chapter].subtitle}</p>
        {chapter === 3 && <a className="button primary" href="/explore/">Explore treks</a>}
      </div>
      <div className="journey-hud">
        <div className="journey-caption">
          <span className="scroll-symbol" aria-hidden="true">↓</span>
          <div><strong>{status === 'loading' ? 'Preparing your trail…' : status === 'fallback' ? 'Your next adventure awaits' : motion ? 'Scroll to explore' : 'Take in the view'}</strong><small>{status === 'fallback' ? '3D is unavailable on this device' : motion ? 'Drag the profile to jump' : 'Scroll animation is off'}</small></div>
        </div>
        {motion && status !== 'fallback' && <TrailProfile chapters={chapters} chapter={chapter}
          travelTo={travelTo} slider={slider} value={value} />}
        <div className="journey-settings">{status === 'ready' && <label className="quality-control">
          <span>Graphics</span>
          <select aria-label="Graphics quality" value={quality} onChange={e => setQuality(e.target.value)}>
            {Object.entries(qualityPresets).map(([id, preset]) => <option key={id} value={id}>{preset.label}</option>)}
          </select>
        </label>}<button onClick={toggleMotion} aria-pressed={motion} aria-label={motion ? 'Turn off scroll animation' : 'Turn on scroll animation'} title={motion ? 'Turn off scroll animation' : 'Turn on scroll animation'}><span aria-hidden="true" className={motion ? 'journey-pause-icon' : 'journey-play-icon'} /></button></div>
      </div>

    </div>
  </section>
}
