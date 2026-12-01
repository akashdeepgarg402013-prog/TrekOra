import { readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { trekLocations } from '../trekLocations.js'

const base = new URL('../', import.meta.url)
const query = '[out:json][timeout:28];area["ISO3166-1"="IN"][admin_level=2]->.india;relation["route"~"^(hiking|foot|walking)$"]["name"](area.india);out tags center;'
const source = 'https://overpass.private.coffee/api/interpreter?' + new URLSearchParams({data:query})
const sourceStates = 'https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/IND/ADM1/geoBoundaries-IND-ADM1_simplified.geojson'

async function getJSON(file, url) {
  if (file) return JSON.parse(await readFile(file, 'utf8'))
  const response = await fetch(url, {headers:{'User-Agent':'Trackora (India hiking-route directory)'}, signal:AbortSignal.timeout(60000)})
  if (!response.ok) throw Error('Source returned HTTP ' + response.status + ' for ' + new URL(url).hostname)
  return response.json()
}

const [routes, states] = await Promise.all([getJSON(process.argv[2], source), getJSON(process.argv[3], sourceStates)])
if (routes.remark || !routes.elements?.length || !states.features?.length) throw Error('Source snapshot is incomplete')

function plain(value) {
  return value.normalize('NFD').replace(/\p{Mark}/gu, '')
}

const polygons = states.features.flatMap(f => {
  const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
  return parts.map(rings => {
    const bounds = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x,y] of rings[0]) {
      bounds[0] = Math.min(x,bounds[0]); bounds[1] = Math.min(y,bounds[1])
      bounds[2] = Math.max(x,bounds[2]); bounds[3] = Math.max(y,bounds[3])
    }
    return {state:plain(f.properties.shapeName), bounds, rings}
  })
})

function inRing(lon, lat, ring) {
  let inside = false
  for (let i = 0, j = ring.length-1; i < ring.length; j = i++) {
    const [a,b] = ring[i], [c,d] = ring[j]
    if ((b > lat) !== (d > lat) && lon < (c-a)*(lat-b)/(d-b)+a) inside = !inside
  }
  return inside
}

function locateState(lon, lat) {
  return polygons.find(({bounds:[w,s,e,n],rings}) =>
    lon >= w && lon <= e && lat >= s && lat <= n &&
    inRing(lon,lat,rings[0]) && !rings.slice(1).some(ring => inRing(lon,lat,ring)))?.state
}

const guides = trekLocations.map(place => ({
  id:'trek-' + (place.slug || plain(place.name).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'')),
  name:place.name, state:place.states[0], kind:'Trek',
  lat:place.coordinates[0], lon:place.coordinates[1], moods:['treks'],
  source:place.source, guide:place.guide, image:place.image, tagline:place.tagline,
}))

function mappedPlace({type, id, center, tags:{'name:en':english, name:local, ...tags}}) {
  if (type !== 'relation' || !['route','superroute'].includes(tags.type)) return null
  if (['no','private'].includes(tags.foot || tags.access) || tags.disused === 'yes' || tags.proposed === 'yes') return null
  const name = (english || local || '').trim()
  if (!name || /^(?:no|unnamed|unknown|test)$/i.test(name) || !center) return null
  const lat = Number(center.lat.toFixed(5)), lon = Number(center.lon.toFixed(5))
  const state = locateState(lon,lat)
  if (!state) return null
  if (guides.some(guide => guide.name.toLowerCase() === name.toLowerCase() &&
    Math.abs(guide.lat-lat) < .15 && Math.abs(guide.lon-lon) < .15)) return null
  const names = Object.entries(tags).filter(([key]) => key.startsWith('name:')).map(([,value]) => value)
  const aliases = [...new Set([local, ...names, ...(tags.alt_name || '').split(';')].map(value => value.trim()).filter(value => value && value !== name))]
  const tagline = tags.from && tags.to ? 'Mapped walking route from ' + tags.from + ' to ' + tags.to + '.' : undefined
  return {id:'trek-osm-'+id, name, state, kind:'Trek', lat, lon, moods:tags.pilgrimage === 'yes' ? ['treks','devotional'] : ['treks'],
    source:'https://www.openstreetmap.org/relation/'+id, ...(aliases.length ? {aliases} : {}), ...(tagline ? {tagline} : {})}
}

const places = routes.elements.map(mappedPlace).filter(Boolean).sort((a,b) => Number(a.id.slice(9))-Number(b.id.slice(9)))
if (!places.length) throw Error('No in-country walking routes found')
const directory = [...guides, ...places]
await writeFile(new URL('trek-directory.json',base),'[\n'+directory.map(row => JSON.stringify(row)).join(',\n')+'\n]\n')
const downloadable = {source:'© OpenStreetMap contributors', license:'https://opendatacommons.org/licenses/odbl/1-0/',
  stateSource:'geoBoundaries IND ADM1, DataMeet India and Election Commission of India, CC BY 2.5 IN',
  timestamp:routes.osm3s?.timestamp_osm_base, places}
await writeFile(new URL('public/india-hiking-routes.json.gz',base),gzipSync(JSON.stringify(downloadable), {level:9}))
console.log(places.length+' OSM routes, '+guides.length+' featured treks, '+new Set(directory.map(place => place.state)).size+' states and territories represented by hiking entries.')
