import index from './catalog-index.json' with { type: 'json' }
import highlights from './catalog-highlights.json' with { type: 'json' }
import trekCatalog from './trek-directory.json' with { type: 'json' }

const catalogRoot = '/india-catalog-v1/'
const treksById = new Map(trekCatalog.map(place => [place.id, place]))
const searchableNames = new WeakMap()
const statesByName = new Map(index.states.filter(state => state !== 'India').map(state => [normalize(state), state]))
const nameShards = new Map()
const idBlocks = new Map()
let browsePromise

function normalize(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function nameBucket(query) {
  let bucket = 0
  for (const char of Array.from(query).slice(0, 2)) {
    bucket = (bucket * 31 + char.codePointAt(0)) % index.shards
  }
  return bucket
}

async function readPack(name, binary = false) {
  const response = await fetch(catalogRoot + name + '.pack')
  if (!response.ok) throw new Error('Place data could not be loaded')
  let bytes = new Uint8Array(await response.arrayBuffer())
  // Some static hosting layers decompress on the wire. Local Vite serves the gzip bytes.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'))
    bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  }
  return binary ? bytes : JSON.parse(new TextDecoder().decode(bytes))
}

function decodePlace([id, rawName, lat, lon, stateIndex, featureIndex, alternateNames]) {
  const [kind, moods] = index.features[featureIndex]
  const highlight = highlights[id]
  const aliases = alternateNames || []
  return {
    id: 'gn-' + id, name: highlight?.[0] || rawName, state: index.states[stateIndex],
    lat: lat / 100000, lon: lon / 100000, kind,
    moods: highlight ? [...new Set([...highlight.slice(1), ...moods])] : moods,
    aliases: highlight && highlight[0] !== rawName ? [rawName, ...aliases] : aliases,
    source: 'https://www.geonames.org/' + id,
  }
}

function cached(cache, key, loader, maxEntries) {
  const found = cache.get(key)
  if (found) {
    cache.delete(key)
    cache.set(key, found)
    return found
  }
  const pending = loader().catch(error => {
    if (cache.get(key) === pending) cache.delete(key)
    throw error
  })
  cache.set(key, pending)
  if (cache.size > maxEntries) cache.delete(cache.keys().next().value)
  return pending
}

function getNameShard(bucket) {
  return cached(nameShards, bucket, async () => {
    const rows = await readPack('names-' + bucket)
    return rows.map(decodePlace)
  }, 5)
}

export function loadCatalog() {
  if (!browsePromise) {
    browsePromise = readPack('browse').then(rows => {
      const places = rows.map(decodePlace)
      // Put national highlights beside the original trek guides on the first screen.
      const guides = trekCatalog.filter(place => place.guide)
      const otherTrails = trekCatalog.filter(place => !place.guide)
      return [...guides, ...places.slice(0, 32), ...otherTrails, ...places.slice(32)]
    }).catch(error => {
      browsePromise = undefined
      throw error
    })
  }
  return browsePromise
}

function namesOf(place) {
  let names = searchableNames.get(place)
  if (!names) {
    names = [normalize(place.name), ...(place.aliases || []).map(normalize)]
    searchableNames.set(place, names)
  }
  return names
}

function matchRank(place, query) {
  const [name, ...aliases] = namesOf(place)
  if (name === query) {
    const isArea = place.kind === 'District' || place.kind === 'State or union territory' ||
      (/administrative division\s*$/i.test(place.kind) && !/^seat of /i.test(place.kind))
    return isArea ? 1 : 0
  }
  if (aliases.includes(query)) return 2
  if (name.startsWith(query)) return 3
  if (name.includes(' ' + query)) return 4
  if (aliases.some(alias => alias.startsWith(query))) return 5
  if (name.includes(query)) return 6
  if (aliases.some(alias => alias.includes(query))) return 7
  return -1
}

export function searchCatalog(items, query = '', { state, kind, mood, limit = 50 } = {}) {
  const term = normalize(query)
  const ranks = Array.from({ length: 8 }, () => [])
  if (limit <= 0) return []
  for (const place of items) {
    if (state && place.state !== state && !place.states?.includes(state)) continue
    if (kind && place.kind !== kind) continue
    if (mood && !place.moods?.includes(mood)) continue
    const rank = term ? matchRank(place, term) : 0
    if (rank >= 0 && ranks[rank].length < limit) ranks[rank].push(place)
    if (ranks[0].length >= limit) break
  }
  return ranks.flat().slice(0, limit)
}

export async function searchAllPlaces(query, options = {}) {
  const comma = String(query || '').lastIndexOf(',')
  if (comma > 0) {
    const suffix = normalize(query.slice(comma + 1).replaceAll('&', ' and '))
    const state = statesByName.get(suffix)
    if (state) {
      if (options.state && options.state !== state) return []
      options = { ...options, state }
      query = query.slice(0, comma)
    }
  }
  const term = normalize(query)
  const browse = await loadCatalog()
  if (Array.from(term).length < 2) return searchCatalog(browse, query, options)
  const shard = await getNameShard(nameBucket(term))
  // Keep full metadata, local-language aliases and highlight rankings when a row occurs twice.
  const preferred = searchCatalog(browse, query, options)
  const ids = new Set(preferred.map(place => place.id))
  const remaining = shard.filter(place => !ids.has(place.id))
  return searchCatalog([...preferred, ...remaining], query, options)
}

export async function getCatalogPlace(id) {
  if (treksById.has(id)) return treksById.get(id)
  if (typeof id !== 'string' || !/^gn-[1-9][0-9]{0,9}$/.test(id)) return null
  const numeric = Number(id.slice(3))
  const block = Math.floor(numeric / 100000)
  if (!index.blocks.includes(block)) return null
  const browse = await loadCatalog()
  const known = browse.find(place => place.id === id)
  if (known) return known
  const ids = await cached(idBlocks, block, () => readPack('ids-' + block, true), 8)
  const bucket = ids[numeric % 100000] - 1
  if (!(bucket >= 0 && bucket < index.shards)) return null
  return (await getNameShard(bucket)).find(place => place.id === id) || null
}
