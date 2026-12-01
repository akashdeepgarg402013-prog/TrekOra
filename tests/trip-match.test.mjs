import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyPrefs, intersect, validPrefs } from '../frontend/trip-match.js'
import { indiaDestinations, shrinkDestinationDomain } from '../frontend/utils/destinationMatcher.js'

test('intersection keeps all member constraints and the lowest budget', () => {
  const a = { region: 'North India', terrain: 'mountain', climate: 'light sunny', vibe: 'snowy', budget: 50000 }
  const b = { ...a, climate: 'cold', vibe: 'adventure', budget: 40000 }
  assert.deepEqual(intersect([a, b]).matches.map(d => d.name), ['Kedarkantha', 'Gulmarg'])
  assert.deepEqual(intersect([a, { ...b, budget: 16000 }]).matches.map(d => d.name), ['Kedarkantha'])
  assert.equal(intersect([a, { ...b, region: 'South India' }]).matches.length, 0)
  assert.ok(validPrefs(emptyPrefs))
  assert.equal(validPrefs({ ...a, budget: -1 }), false)
})

test('shrinkDestinationDomain progressively shrinks India domain via intersection and scores friends', () => {
  const friendA = {
    region: 'North India',
    terrain: 'mountain',
    climate: 'light_sunny',
    vibe: 'snowy',
    budget: 50000,
  }
  const friendB = {
    region: 'North India',
    terrain: 'mountain',
    climate: 'cold',
    vibe: 'adventure',
    budget: 40000,
  }

  const { funnelTrace, recommendations } = shrinkDestinationDomain(indiaDestinations, friendA, friendB)

  // Every step shrinks or maintains the non-empty domain monotonically
  for (let i = 1; i < funnelTrace.length; i++) {
    assert.ok(funnelTrace[i].count <= funnelTrace[i - 1].count)
    assert.ok(funnelTrace[i].count > 0)
  }

  assert.equal(funnelTrace[0].count, indiaDestinations.length)
  assert.ok(funnelTrace.slice(1).every(s => s.mode === 'INTERSECTION'))
  assert.deepEqual(
    recommendations.map(d => d.name),
    ['Kedarkantha', 'Gulmarg', 'Leh & Pangong']
  )
  assert.ok(recommendations.every(d => d.matchA === 100 && d.matchB === 100))
})

test('shrinkDestinationDomain uses union fallback and relaxed fallback instead of returning empty domain', () => {
  const friendA = {
    region: 'North India',
    terrain: 'mountain',
    climate: 'cold',
    vibe: 'party', // no mountain destination has 'party' -> RELAXED_NO_MATCH
    budget: 30000,
  }
  const friendB = {
    region: 'South India', // North ∩ South is empty -> UNION_FALLBACK
    terrain: 'mountain',
    climate: 'cool',
    vibe: 'party',
    budget: 5000,  // lower than all mountain options -> UNION_FALLBACK up to 30000
  }

  const { funnelTrace, recommendations } = shrinkDestinationDomain(indiaDestinations, [friendA, friendB])
  const byKey = Object.fromEntries(funnelTrace.map(s => [s.key, s]))

  assert.equal(byKey.region.mode, 'UNION_FALLBACK')
  assert.equal(byKey.vibe.mode, 'RELAXED_NO_MATCH')
  assert.equal(byKey.budget.mode, 'UNION_FALLBACK')
  assert.ok(recommendations.length > 0)
})
