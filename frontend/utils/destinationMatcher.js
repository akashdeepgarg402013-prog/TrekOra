import { destinations, options } from '../trip-match.js'

const extraRows = [
  ['Hampta Pass', 'trek-hampta-pass', 'hampta-pass', 'North India', 'mountain|forest', 'cool|cold', 'adventure|scenic|backpacker', 16000],
  ['Valley of Flowers', 'trek-valley-of-flowers', 'valley-of-flowers', 'North India', 'mountain|forest', 'cool|light sunny', 'scenic|chill', 19000],
  ['Leh & Pangong', 'gn-1264976', '', 'North India', 'mountain|lake|desert', 'cold|light sunny', 'snowy|adventure|scenic', 32000],
  ['Rishikesh', 'gn-1258128', '', 'North India', 'mountain|forest|heritage', 'warm|cool|light sunny', 'adventure|chill|backpacker', 12000],
  ['Coorg', 'gn-1264540', '', 'South India', 'mountain|forest', 'cool|light sunny', 'chill|scenic', 15000],
  ['Varkala', 'gn-1253392', '', 'South India', 'beach', 'warm|light sunny', 'chill|scenic|backpacker', 13000],
  ['Udaipur', 'gn-1253986', '', 'West India', 'lake|heritage', 'warm|cool|light sunny', 'scenic|chill', 17000],
  ['Rann of Kutch', 'gn-1275812', '', 'West India', 'desert|heritage', 'cool|warm|light sunny', 'scenic|adventure', 19000],
  ['Darjeeling', 'gn-8298983', '', 'East India', 'mountain|heritage', 'cool|cold|light sunny', 'scenic|chill', 16000],
  ['Shillong & Cherrapunji', 'gn-1256523', '', 'Northeast India', 'mountain|forest', 'cool|light sunny', 'scenic|adventure|chill', 20000],
]

const trekSlugs = new Map([['Kedarkantha', 'kedarkantha']])

function withMeta(dest, slug = trekSlugs.get(dest.name) || '') {
  const href = slug
    ? `/treks/${slug}/`
    : '/explore/?' + new URLSearchParams(dest.id ? { place: dest.id } : { q: dest.name }).toString()
  return { ...dest, slug, budget: dest.budget ?? dest.cost, cost: dest.cost ?? dest.budget, href }
}

export const indiaDestinations = [
  ...destinations.map(dest => withMeta(dest)),
  ...extraRows.map(([name, id, slug, region, terrain, climate, vibe, cost]) =>
    withMeta({
      name,
      id,
      region: [region],
      terrain: terrain.split('|'),
      climate: climate.split('|'),
      vibe: vibe.split('|'),
      cost,
      budget: cost,
    }, slug)
  ),
]

export { options as destinationOptions }

export function normalizePrefValue(value) {
  return typeof value === 'string' ? value.trim().replaceAll('_', ' ') : ''
}

const DIMENSIONS = [
  ['region', 'Region'],
  ['terrain', 'Terrain'],
  ['climate', 'Climate'],
  ['vibe', 'Vibe'],
]

export function calculateFriendMatch(dest, prefs) {
  if (!prefs) return 100
  let total = 0
  let matched = 0
  for (const [key] of DIMENSIONS) {
    const val = normalizePrefValue(prefs[key])
    if (!val) continue
    total += 1
    if (Array.isArray(dest[key]) && dest[key].includes(val)) matched += 1
  }
  const maxBudget = prefs.budget
  if (typeof maxBudget === 'number' && Number.isFinite(maxBudget) && maxBudget > 0) {
    total += 1
    if ((dest.budget ?? dest.cost) <= maxBudget) matched += 1
  }
  return total === 0 ? 100 : Math.round((matched / total) * 100)
}

export function shrinkDestinationDomain(dataset = indiaDestinations, ...friendsInput) {
  const friends = (friendsInput.length === 1 && Array.isArray(friendsInput[0])
    ? friendsInput[0]
    : friendsInput
  ).filter(Boolean)

  let domain = dataset.map(item => (item.href ? item : withMeta(item)))
  const funnelTrace = [
    { step: 'All India', key: 'initial', mode: 'INITIAL', count: domain.length },
  ]

  if (friends.length > 0) {
    for (const [key, label] of DIMENSIONS) {
      const chosen = [...new Set(friends.map(f => normalizePrefValue(f[key])).filter(Boolean))]
      if (chosen.length === 0) {
        funnelTrace.push({ step: `${label}: Any`, key, mode: 'ANY', count: domain.length })
        continue
      }

      const strictMatches = domain.filter(dest => chosen.every(val => dest[key]?.includes(val)))
      if (strictMatches.length > 0) {
        domain = strictMatches
        funnelTrace.push({
          step: `${label} (${chosen.join(' ∩ ')})`,
          key,
          mode: 'INTERSECTION',
          count: domain.length,
        })
        continue
      }

      const unionMatches = domain.filter(dest => chosen.some(val => dest[key]?.includes(val)))
      if (unionMatches.length > 0) {
        domain = unionMatches
        funnelTrace.push({
          step: `${label} (${chosen.join(' ∪ ')} · union)`,
          key,
          mode: 'UNION_FALLBACK',
          count: domain.length,
        })
        continue
      }

      funnelTrace.push({
        step: `${label} (relaxed)`,
        key,
        mode: 'RELAXED_NO_MATCH',
        count: domain.length,
      })
    }

    const budgets = friends
      .map(f => f.budget)
      .filter(b => typeof b === 'number' && Number.isFinite(b) && b > 0)

    if (budgets.length === 0) {
      funnelTrace.push({ step: 'Budget: Any', key: 'budget', mode: 'ANY', count: domain.length })
    } else {
      const minBudget = Math.min(...budgets)
      const maxBudget = Math.max(...budgets)
      const strictBudget = domain.filter(dest => (dest.budget ?? dest.cost) <= minBudget)
      if (strictBudget.length > 0) {
        domain = strictBudget
        funnelTrace.push({
          step: `Budget ≤ ₹${minBudget.toLocaleString('en-IN')}`,
          key: 'budget',
          mode: 'INTERSECTION',
          count: domain.length,
        })
      } else {
        const unionBudget = domain.filter(dest => (dest.budget ?? dest.cost) <= maxBudget)
        if (unionBudget.length > 0) {
          domain = unionBudget
          funnelTrace.push({
            step: `Budget ≤ ₹${maxBudget.toLocaleString('en-IN')} (union)`,
            key: 'budget',
            mode: 'UNION_FALLBACK',
            count: domain.length,
          })
        } else {
          funnelTrace.push({
            step: 'Budget (relaxed)',
            key: 'budget',
            mode: 'RELAXED_NO_MATCH',
            count: domain.length,
          })
        }
      }
    }
  }

  const recommendations = domain
    .map(dest => {
      const memberMatches = friends.map(friend => calculateFriendMatch(dest, friend))
      const matchA = memberMatches[0] ?? 100
      const matchB = memberMatches[1] ?? 100
      const avgMatch = memberMatches.length
        ? Math.round(memberMatches.reduce((sum, score) => sum + score, 0) / memberMatches.length)
        : 100
      const minMatch = memberMatches.length ? Math.min(...memberMatches) : 100
      return {
        ...dest,
        budget: dest.budget ?? dest.cost,
        memberMatches,
        matchA,
        matchB,
        avgMatch,
        minMatch,
      }
    })
    .sort((a, b) => b.avgMatch - a.avgMatch || b.minMatch - a.minMatch || a.budget - b.budget)

  return { funnelTrace, recommendations }
}
