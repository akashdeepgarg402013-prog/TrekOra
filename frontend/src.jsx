import Login from './Login.jsx'
import Social, { Notifications, loadMatches } from './Social.jsx'
import { useSocialFeed } from './social-api.js'
const emptyMatches = async () => []
import React, { lazy, Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import Modules from './Modules.jsx'
import Motion from './Motion.jsx'
import { useAccountRecord, RecordNotice } from './AccountRecord.jsx'
import { pages } from './pages.js'

import { treks } from './treks.js'
import TrekDetail from './TrekDetail.jsx'
import TripExpenses from './TripExpenses.jsx'

const MountainScene = lazy(() => import('./MountainScene.jsx'))
const IndiaMap = lazy(() => import('./IndiaMap.jsx'))

const ExploreIndia = lazy(() => import('./ExploreIndia.jsx'))
const MoodPicker = lazy(() => import('./MoodPicker.jsx').then(module => ({default:module.MoodPicker})))
const OfflineMap = lazy(() => import('./OfflineMap.jsx'))
const SavedPlaces = lazy(() => import('./SavedPlaces.jsx'))

const [page = '', slug, ...extra] = location.pathname.split('/').filter(Boolean)
const isExpenses = page === 'plan' && slug === 'expenses' && extra.length === 0
const activeTrek = page === 'treks' && extra.length === 0 && treks.find(trek => trek.slug === slug)
const mainNav = [['explore', 'Explore India'], ['trek-map', 'Trek map'], ['store', 'Gear store'], ['offline-map', 'Offline maps'], ['community', 'Community'], ['friends','Friends & trips']]
const morePages = ['groups', 'safety', 'conditions', 'assistant']
const featuredPages = [
  ['explore', 'Explore India', 'Find your next trek, waterfall or hill station and save it to your plan.', 'Browse destinations'],
  ['store', 'Build your gear kit', 'Browse sample packs, headlamps and first-aid kits.', 'Browse gear'],
  ['offline-map', 'Take a map offline', 'Choose an area in India and save its paths and landmarks before you travel.', 'Choose an area'],
  ['community', 'Share the trail', 'Draft a trip invite or jot down notes from your trek.', 'Open community'],
]

function App({ user , logout}) {
  const matches = useSocialFeed(user ? loadMatches : emptyMatches, 60000)
  const unread = matches.data?.filter(item => item.unread).length || 0
  const socialPage = ['friends', 'groups'].includes(page)
  const [menuOpen, setMenuOpen] = useState(false)
  const planRecord = useAccountRecord('trackora-plan', [])
  const plan = planRecord.value
  const visible = treks.filter(trek => plan.includes(trek.name))
  const [title, description, photo] = Object.hasOwn(pages, page) ? pages[page] : []
  const isPlan = page === 'plan' && !isExpenses
  const ownHero = page === 'explore' || page === 'offline-map'
  const link = (path, label) => <a key={path} href={'/' + path + '/'} aria-current={page === path ? 'page' : undefined}>{label}</a>

  function toggleTrail(name) {
    const next = plan.includes(name) ? plan.filter(trail => trail !== name) : [...plan, name]
    planRecord.store.update(next)
  }

  return (
    <>
      <Motion />
      <header className={`shell nav ${!page ? 'journey-nav' : ''}`}>
        <a className="brand" href="/">Trackora<span>.</span></a>
        {!page && <button className="journey-menu" aria-expanded={menuOpen} aria-controls="main-links" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? 'Close menu' : 'Menu'}</button>}
        <nav id="main-links" className={menuOpen ? 'menu-open' : undefined} aria-label="Main navigation">
          {mainNav.map(([path, label]) => link(path, label))}
          {user && link('notifications', unread ? `Notifications (${unread})` : 'Notifications')}
          <details className="more">
            <summary>Trek tools</summary>
            <div>{morePages.map(path => link(path, pages[path][0]))}</div>
          </details>
          <a className="button outline" aria-current={page === 'plan' ? 'page' : undefined} href="/plan/">My plan {planRecord.loaded && <span>{plan.length}</span>}</a>
        <button
    className="trek-auth-logout"
    onClick={logout}
>
    {user ? 'Logout' : 'Sign In'}
</button>
        </nav>
      </header>
      <main className="shell">
        <p role="status" style={{fontSize:"0.85rem",padding:"8px 0"}}>{user ? '' : 'Guest demo · '}Your plans and expenses are saved on this browser only.</p>
        {!page && <>
          <Suspense fallback={<div className="journey-viewport" aria-busy="true" aria-label="Loading mountain trail"><img className="journey-backdrop" src="/hero.webp" alt="" /></div>}>
            <MountainScene />
          </Suspense>
          <Suspense fallback={<a className="text-link" href="/explore/">Explore by mood</a>}><MoodPicker /></Suspense>
          <section className="home-tools" aria-labelledby="tools-title">
            <h2 id="tools-title">Plan your next trek</h2>
            <div className="gateway-grid">
              {featuredPages.map(([path, heading, detail, action]) => <a key={path} className={'gateway ' + path} href={'/' + path + '/'}>
                <div className="gateway-photo" />
                <div className="gateway-body">
                  <h3>{heading}</h3>
                  <p>{detail}</p>
                  <span className="gateway-action">{action} <span aria-hidden="true">→</span></span>
                </div>
              </a>)}
            </div>
            <section className="tool-directory" aria-labelledby="directory-title">
              <h2 id="directory-title">Trek tools</h2>
              <div className="tool-grid">
                {morePages.map(path => <a key={path} href={'/' + path + '/'}>
                  <h3>{pages[path][0]}</h3>
                  <p>{pages[path][1]}</p>
                </a>)}
              </div>
            </section>
          </section>
        </>}
        {title && !ownHero && <section className={'page-hero ' + page} style={{ '--page-photo': 'url(/' + photo + '.webp)' }}>
          <a className="breadcrumb" href="/">Home</a>
          <h1>{title}</h1>
          <p>{description}</p>
        </section>}
        {page === 'plan' && <nav className="plan-tabs" aria-label="My plan sections">
          <a className="button outline" href="/plan/" aria-current={!isExpenses ? 'page' : undefined}>Saved places</a>
          <a className="button outline" href="/plan/expenses/" aria-current={isExpenses ? 'page' : undefined}>Trip expenses</a>
        </nav>}
        {(isPlan || activeTrek || page === 'explore') && <RecordNotice record={planRecord} label="saved places" />}
        {page === 'explore' && <Suspense fallback={<p role="status">Loading Explore India…</p>}>
          <ExploreIndia plan={plan} saveDisabled={!planRecord.editable} toggleTrail={toggleTrail} />
        </Suspense>}
        {page === 'offline-map' && <Suspense fallback={<p role="status">Loading India map…</p>}><OfflineMap /></Suspense>}
        {isExpenses && <TripExpenses treks={treks} />}
        {isPlan && <section className="trail-section" aria-label="Saved places">
          {planRecord.loaded && plan.length === 0 && <p>Your plan is empty. <a className="text-link" href="/explore/">Explore India</a> to save your first place.</p>}
          <div className="grid">
            {visible.map(({ slug, name, region, level, image, distance }) => (
              <article key={name}>
                <a className="trek-card-image" href={`/treks/${slug}/`} aria-label={`View ${name} trek guide`}><img src={`/${image}.webp`} alt="" loading="lazy" /></a>
                <div className="card-body">
                  <p className="eyebrow">{region} · {level}</p>
                  <h3>{name}</h3>
                  <p className="trek-distance">{distance} on foot</p>
                  <div className="trek-card-actions">
                  <a className="button store-add" href={`/treks/${slug}/`} aria-label={`Read the ${name} guide`}>View trek <span aria-hidden="true">→</span></a>
                  <button disabled={!planRecord.editable} className="save" aria-label={`${plan.includes(name) ? 'Remove' : 'Save'} ${name}`} onClick={() => toggleTrail(name)}>
                    {plan.includes(name) ? '− Remove from plan' : '+ Add to plan'}
                  </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {plan.some(key => key.startsWith('catalog:')) && <Suspense fallback={<p role="status">Loading saved destinations…</p>}>
            <SavedPlaces plan={plan} saveDisabled={!planRecord.editable} toggleTrail={toggleTrail} />
          </Suspense>}
        </section>}
        {page === 'trek-map' && <Suspense fallback={<p>Loading map…</p>}><IndiaMap /></Suspense>}
        {page === 'notifications' && (user ? <Notifications user={user} matches={matches} /> : <p>Sign in to see your notifications.</p>)}
        {socialPage && (user ? <Social user={user} page={page} matches={matches} /> :
          <section className="panel"><p>Sign in to find travellers, exchange messages and see your matches.</p></section>)}
        {title && !socialPage && page !== 'notifications' && !ownHero && page !== 'plan' && page !== 'trek-map' && <Modules page={page} />}
        {activeTrek && <TrekDetail saveDisabled={!planRecord.editable} trek={activeTrek} saved={plan.includes(activeTrek.name)} toggle={() => toggleTrail(activeTrek.name)} />}
        {page && !title && !activeTrek && <section className="trail-section"><h1>Page not found</h1><a className="text-link" href="/">Back to home</a></section>}
      </main>
      <footer className="site-footer">
        <div className="shell footer-grid">
          <div><a className="brand" href="/">Trackora<span>.</span></a><p>Discover places across India and plan your next trek.</p><a href="/landscape-credits.txt">Landscape credits</a></div>
          <nav aria-label="Explore Trackora"><h2>Explore</h2>{mainNav.map(([path, label]) => link(path, label))}</nav>
          <nav aria-label="Trek tools in footer"><h2>Trek tools</h2>{morePages.map(path => link(path, pages[path][0]))}{link('plan', 'My plan')}</nav>
        </div>
      </footer>
    </>
  )
}

createRoot(document.getElementById('root')).render(
    <Login>
        {(user, logout) => (
            <App
                key={user?.id || 'guest'}
                user={user}
                logout={logout}
            />
        )}
    </Login>
)
