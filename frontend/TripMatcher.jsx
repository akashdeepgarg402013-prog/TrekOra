import React, { useMemo, useState } from 'react'
import { emptyPrefs, options } from './trip-match.js'
import { indiaDestinations, shrinkDestinationDomain } from './utils/destinationMatcher.js'

const rupees = n => '₹' + n.toLocaleString('en-IN')

export default function TripMatcher({ trip, people, member, send, busy }) {
  const votes = trip.preferences || []
  const own = votes.find(v => v.member === member)
  const [prefs, set] = useState(() => own?.choices || { ...emptyPrefs })
  const [preview, show] = useState(false)

  const entries = useMemo(() => {
    const others = votes
      .filter(v => v.member !== member)
      .map(v => ({ name: v.name || people?.get(v.member) || 'Member', choices: v.choices }))
    if (preview || own) {
      others.unshift({
        name: own?.name || people?.get(member) || 'You',
        choices: preview ? prefs : own.choices,
      })
    }
    return others
  }, [votes, member, preview, own, prefs, people])

  const { funnelTrace, recommendations } = useMemo(
    () => shrinkDestinationDomain(indiaDestinations, entries.map(e => e.choices)),
    [entries]
  )

  function change(key, value) {
    set({ ...prefs, [key]: value })
    show(true)
  }

  return (
    <section className="trip-match">
      <h3>Find a destination together</h3>
      <p>
        {votes.length} of {trip.members.length} members have saved preferences. Refresh your circle
        to see new responses.
      </p>
      <form
        onSubmit={async e => {
          e.preventDefault()
          if (await send({ action: 'preferences', id: trip.id, choices: prefs })) show(false)
        }}
      >
        <fieldset>
          <legend>Your preferences for this trip</legend>
          {Object.entries(options).map(([key, list]) => (
            <label key={key}>
              {key}
              <select value={prefs[key]} onChange={e => change(key, e.target.value)}>
                <option value="">Any</option>
                {list.map(x => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Maximum per person (₹)
            <input
              type="number"
              min="1"
              max="1000000"
              step="1"
              placeholder="No limit"
              value={prefs.budget ?? ''}
              onChange={e =>
                change('budget', e.target.value === '' ? null : Number(e.target.value))
              }
            />
          </label>
        </fieldset>
        <button disabled={busy}>Save my preferences</button>
      </form>

      {votes.length > 0 && (
        <details>
          <summary>Group preferences</summary>
          {votes.map(v => (
            <p key={v.member}>
              <strong>{v.name}</strong> ·{' '}
              {[
                v.choices.region,
                v.choices.terrain,
                v.choices.climate,
                v.choices.vibe,
                v.choices.budget && rupees(v.choices.budget),
              ]
                .filter(Boolean)
                .join(' · ') || 'Any destination'}
            </p>
          ))}
        </details>
      )}

      {entries.length > 0 && (
        <div aria-live="polite" className="blender-funnel">
          <h4>{preview ? 'Preview with your edits' : 'Domain shrinking funnel'}</h4>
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

          <div className="blender-rec-list">
            {recommendations.map(d => (
              <article key={d.name} className="blender-rec-card">
                <div className="blender-rec-main">
                  <div>
                    <a className="blender-rec-title" href={d.href}>
                      <strong>{d.name}</strong>
                    </a>{' '}
                    <span className="blender-rec-cost">— {rupees(d.budget)} per person</span>
                  </div>
                  <div className="blender-matches">
                    {entries.map((entry, i) => (
                      <span key={entry.name + '-' + i}>
                        {i > 0 && ' | '}
                        {entry.name}: <strong>{d.memberMatches[i]}%</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
          <small>
            Based on Trackora’s curated India shortlist. Costs are planning estimates for three
            nights excluding travel to the destination.
          </small>
        </div>
      )}
    </section>
  )
}
