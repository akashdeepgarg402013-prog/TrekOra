import React, { useMemo, useState } from 'react'
import {
  destinationOptions,
  indiaDestinations,
  normalizePrefValue,
  shrinkDestinationDomain,
} from './utils/destinationMatcher.js'

const INITIAL_FRIENDS = [
  {
    label: 'Friend A',
    region: 'North India',
    terrain: 'mountain',
    climate: 'light sunny',
    vibe: 'snowy',
    budget: 50000,
  },
  {
    label: 'Friend B',
    region: 'North India',
    terrain: 'mountain',
    climate: 'cold',
    vibe: 'adventure',
    budget: 40000,
  },
]

function nextLabel(index) {
  return 'Friend ' + String.fromCharCode(65 + index)
}

function PreferenceForm({ title, prefs, onChange, onRemove }) {
  const normalizedClimate = normalizePrefValue(prefs.climate)
  const effectivePrefs = { ...prefs, climate: normalizedClimate }
  const hasBudget = typeof prefs.budget === 'number' && prefs.budget > 0

  const handleChange = (field, value) => {
    onChange({ ...prefs, [field]: value })
  }

  return (
    <div className="blender-form-card">
      <div className="blender-form-head">
        <h3>{title}</h3>
        {onRemove && (
          <button type="button" className="blender-remove-btn" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>

      {Object.entries(destinationOptions).map(([field, values]) => (
        <label key={field} className="blender-field">
          <span>{field}</span>
          <select
            value={effectivePrefs[field] || ''}
            onChange={e => handleChange(field, e.target.value)}
          >
            <option value="">Any</option>
            {values.map(val => (
              <option key={val} value={val}>
                {val.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
      ))}

      <div className="blender-budget">
        <div className="blender-budget-row">
          <label htmlFor={`budget-${title}`}>
            Max Budget (₹):{' '}
            <strong>
              {hasBudget ? `₹${prefs.budget.toLocaleString('en-IN')}` : 'Any'}
            </strong>
          </label>
          <button
            type="button"
            className="blender-any-btn"
            onClick={() => handleChange('budget', hasBudget ? null : 40000)}
          >
            {hasBudget ? 'Set Any' : 'Set Limit'}
          </button>
        </div>
        <input
          id={`budget-${title}`}
          type="range"
          min="8000"
          max="100000"
          step="2000"
          disabled={!hasBudget}
          value={hasBudget ? prefs.budget : 50000}
          onChange={e => handleChange('budget', Number(e.target.value))}
        />
      </div>
    </div>
  )
}

function planKeyFor(dest) {
  if (dest.slug) return dest.name
  return dest.id ? `catalog:${dest.id}` : ''
}

export default function TripBlender({ plan = [], saveDisabled = true, toggleTrail }) {
  const [friends, setFriends] = useState(INITIAL_FRIENDS)

  const updateFriend = (idx, nextPrefs) => {
    setFriends(current => current.map((item, i) => (i === idx ? nextPrefs : item)))
  }

  const addFriend = () => {
    setFriends(current => [
      ...current,
      {
        label: nextLabel(current.length),
        region: 'North India',
        terrain: 'mountain',
        climate: '',
        vibe: 'scenic',
        budget: 35000,
      },
    ])
  }

  const removeFriend = idx => {
    setFriends(current =>
      current
        .filter((_, i) => i !== idx)
        .map((item, i) => ({ ...item, label: nextLabel(i) }))
    )
  }

  const { funnelTrace, recommendations } = useMemo(
    () => shrinkDestinationDomain(indiaDestinations, friends),
    [friends]
  )

  return (
    <section className="friend-card trip-blender" aria-labelledby="blender-heading">
      <div className="group-head">
        <div>
          <h2 id="blender-heading">Dream Trip Blender</h2>
          <p className="blender-subtitle">
            Each friend picks preferences across India. Every step intersects the remaining domain
            and recommends destinations from the final surviving set.
          </p>
        </div>
        {friends.length < 6 && (
          <button type="button" onClick={addFriend}>
            + Add friend
          </button>
        )}
      </div>

      <div className="blender-grid">
        {friends.map((friend, idx) => (
          <PreferenceForm
            key={friend.label}
            title={friend.label}
            prefs={friend}
            onChange={next => updateFriend(idx, next)}
            onRemove={friends.length > 2 ? () => removeFriend(idx) : null}
          />
        ))}
      </div>

      <div className="blender-funnel" aria-live="polite">
        <h3>Domain Shrinking Funnel</h3>
        <div className="blender-funnel-pills">
          {funnelTrace.map((step, idx) => (
            <React.Fragment key={step.key + '-' + idx}>
              {idx > 0 && <span className="blender-arrow" aria-hidden="true">→</span>}
              <span className={`blender-pill mode-${step.mode.toLowerCase()}`}>
                {step.step} · <strong>{step.count}</strong>
              </span>
            </React.Fragment>
          ))}
        </div>
        <p className="blender-legend">
          <span className="blender-dot mode-intersection" /> Strict intersection
          <span className="blender-dot mode-union_fallback" /> Union fallback (conflicting picks)
          <span className="blender-dot mode-relaxed_no_match" /> Relaxed (keeps last domain)
        </p>
      </div>

      <div className="blender-results" aria-live="polite">
        <h3>Recommended Destinations ({recommendations.length})</h3>
        <div className="blender-rec-list">
          {recommendations.map(dest => {
            const saveKey = planKeyFor(dest)
            const isSaved = saveKey && plan.includes(saveKey)
            return (
              <article key={dest.name} className="blender-rec-card">
                <div className="blender-rec-main">
                  <div>
                    <a className="blender-rec-title" href={dest.href}>
                      <strong>{dest.name}</strong>
                    </a>{' '}
                    <span className="blender-rec-cost">
                      — ₹{dest.budget.toLocaleString('en-IN')} est.
                    </span>
                  </div>
                  <p className="blender-rec-tags">
                    {[...dest.region, ...dest.terrain, ...dest.vibe].join(' · ')}
                  </p>
                  <div className="blender-matches">
                    {friends.map((friend, idx) => (
                      <span key={friend.label}>
                        {idx > 0 && ' | '}
                        {friend.label} Match: <strong>{dest.memberMatches[idx]}%</strong>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="blender-rec-actions">
                  <a className="button outline" href={dest.href}>
                    {dest.slug ? 'Trek guide →' : 'Explore →'}
                  </a>
                  {toggleTrail && saveKey && (
                    <button
                      type="button"
                      disabled={saveDisabled}
                      onClick={() => toggleTrail(saveKey)}
                    >
                      {isSaved ? '− Saved' : '+ Save to plan'}
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
