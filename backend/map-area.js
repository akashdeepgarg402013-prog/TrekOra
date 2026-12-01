import { areaBounds } from '../frontend/map-geometry.js'
import { isInIndia } from '../frontend/india-boundary.js'

const mirrors = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
]
const maxConcurrentDownloads = 3
let activeDownloads = 0
const retryAfter = new Map()
const source = 'OpenStreetMap'
const attribution = '© OpenStreetMap contributors'
const licence = 'https://www.openstreetmap.org/copyright'
const maxBytes = 6_000_000
const pathClasses = new Set(['path', 'footway', 'pedestrian', 'steps', 'bridleway', 'track', 'corridor'])
const pedestrianRoads = new Set(['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'service', 'living_street', 'road', 'path', 'footway', 'pedestrian', 'steps', 'track', 'corridor'])
const publicAccess = new Set(['yes', 'designated', 'permissive', 'official', 'public'])

class MapError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const tooDense = () => new MapError(413, 'This area contains too much map detail. Choose a smaller area and download again.')

export function mapQuery([west, south, east, north]) {
  const box = [south, west, north, east].map(n => n.toFixed(6)).join(',')
  const poi = [
    '["place"]', '["natural"~"^(peak|saddle|spring|cave_entrance|waterfall|pass)$"]',
    '["tourism"~"^(camp_site|wilderness_hut|alpine_hut|viewpoint|attraction|guest_house|hostel|hotel|picnic_site|museum)$"]',
    '["amenity"~"^(drinking_water|shelter|hospital|clinic|pharmacy|toilets|bus_station|place_of_worship|fuel|ranger_station|police)$"]',
    '["railway"~"^(station|halt)$"]', '["highway"="bus_stop"]', '["information"~"^(guidepost|office|trailhead)$"]',
  ]
  // Separating POI centres from lines avoids downloading whole hotel or temple buildings.
  return `[out:json][timeout:18][maxsize:67108864][bbox:${box}];(
    way["highway"];way["waterway"];way["natural"~"^(water|wood|scrub|grassland|wetland|glacier|scree|bare_rock|fell|sand|beach)$"];
    way["landuse"~"^(forest|meadow|grass|orchard|farmland|reservoir)$"];way["leisure"~"^(park|nature_reserve)$"];
  );out body geom;
  (${poi.map(filter => 'nw' + filter + ';').join('')});out center;
  (node["barrier"];node["access"];node["foot"];);out body;`
}

function inside([x,y], [west,south,east,north]) {
  return x >= west && x <= east && y >= south && y <= north
}

function coordinates(point) {
  return point && Number.isFinite(point.lon) && Number.isFinite(point.lat) ? [point.lon, point.lat] : null
}

function permitsFoot(tags) {
  if (tags.foot) return publicAccess.has(tags.foot)
  if (tags.access) return publicAccess.has(tags.access)
  return true
}

function roadProperties(tags) {
  const highway = tags.highway
  const explicit = publicAccess.has(tags.foot)
  // Conditional access and impassable/closed ways require local interpretation.
  const walkable = permitsFoot(tags) && (explicit || pedestrianRoads.has(highway)) &&
    !['construction','proposed','abandoned','razed','raceway'].includes(highway) &&
    !tags['foot:conditional'] && !(tags['access:conditional'] && !explicit) &&
    tags.impassable !== 'yes' && tags.area !== 'yes' && (tags.motorroad !== 'yes' || explicit)
  const forward = tags['oneway:foot'] !== '-1' && (!tags['foot:forward'] || publicAccess.has(tags['foot:forward']))
  const backward = !['yes','1','true'].includes(tags['oneway:foot']) && (!tags['foot:backward'] || publicAccess.has(tags['foot:backward']))
  return {kind: pathClasses.has(highway) ? 'path' : 'road', class: highway, walkable: walkable && (forward || backward), footDirection: forward && backward ? 0 : forward ? 1 : -1}
}

function landProperties(tags) {
  if (tags.waterway || tags.natural === 'water' || tags.landuse === 'reservoir') {
    return {kind:'water', class: tags.waterway || tags.water || 'water'}
  }
  if (tags.landuse || tags.natural || tags.leisure) return {kind:'land', class: tags.natural || tags.landuse || tags.leisure}
}

function placeClass(tags) {
  return tags.place || tags.tourism || tags.amenity || tags.information || tags.railway ||
    (['peak','saddle','spring','cave_entrance','waterfall','pass'].includes(tags.natural) ? tags.natural : '') ||
    (tags.highway === 'bus_stop' ? 'bus_stop' : '')
}

function clipEdge(a,b,bbox) {
  // Parametric line clipping preserves graph node IDs at real, uncut endpoints.
  const dx = b[0]-a[0], dy = b[1]-a[1]
  let start = 0, end = 1
  const borders = [[-dx,a[0]-bbox[0]],[dx,bbox[2]-a[0]],[-dy,a[1]-bbox[1]],[dy,bbox[3]-a[1]]]
  for (const [direction, distance] of borders) {
    if (direction === 0) {
      if (distance < 0) return null
      continue
    }
    const fraction = distance / direction
    if (direction < 0) start = Math.max(start,fraction)
    else end = Math.min(end,fraction)
    if (start >= end) return null
  }
  return [start,end]
}

function clippedLines(points, ids, bbox, nextId) {
  const parts = []
  let part, previousEnd = -1
  for (let i=1; i<points.length; i++) {
    const a = points[i-1], b = points[i]
    if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue
    const clip = clipEdge(a,b,bbox)
    if (!clip) continue
    const [start,end] = clip
    const lerp = t => [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t]
    if (previousEnd !== i-1 || start !== 0) {
      part = {points:[start === 0 ? a : lerp(start)], ids:[start === 0 ? ids[i-1] : nextId()]}
      parts.push(part)
    }
    part.points.push(end === 1 ? b : lerp(end))
    part.ids.push(end === 1 ? ids[i] : nextId())
    previousEnd = end === 1 ? i : -1
  }
  return parts
}

function clippedPolygon(points,bbox) {
  if (points.some(p => !p)) return null
  let ring = points.slice(0,-1)
  for (const [axis,limit,sign] of [[0,bbox[0],1],[1,bbox[1],1],[0,bbox[2],-1],[1,bbox[3],-1]]) {
    const output = []
    let a = ring.at(-1)
    for (const b of ring) {
      const aIn = (a[axis]-limit)*sign >= 0, bIn = (b[axis]-limit)*sign >= 0
      if (aIn !== bIn) {
        const t = (limit-a[axis])/(b[axis]-a[axis])
        output.push([a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t])
      }
      if (bIn) output.push(b)
      a = b
    }
    ring = output
    if (ring.length < 3) return null
  }
  return [...ring,ring[0]]
}

function blockAtNode(tags) {
  return !permitsFoot(tags) || tags.locked === 'yes' || !!tags['foot:conditional'] ||
    (!!tags['access:conditional'] && !publicAccess.has(tags.foot)) ||
    (['wall','fence','hedge','retaining_wall','jersey_barrier'].includes(tags.barrier) && !publicAccess.has(tags.foot))
}

export function normalizeArea(data, bbox, center) {
  if (!Array.isArray(data?.elements) || data.remark) throw new MapError(503,'The map provider could not complete this area. Try a smaller area or retry later.')
  const features = [], blocked = new Set(), seen = new Set()
  let syntheticId = 0
  const nextId = () => --syntheticId
  const add = (id,props,type,coords) => {
    if (seen.has(id)) return
    seen.add(id)
    features.push({type:'Feature',id,properties:props,geometry:{type,coordinates:coords}})
  }
  for (const el of data.elements) {
    if (el.type === 'node' && el.tags && blockAtNode(el.tags)) blocked.add(el.id)
  }
  for (const el of data.elements) {
    const tags = el.tags || {}
    const name = String(tags['name:en'] || tags.name || '').slice(0,240)
    const id = el.type + '/' + el.id
    if (el.type === 'node' || el.center) {
      const point = coordinates(el.center || el)
      const label = placeClass(tags)
      if (point && label && inside(point,bbox)) add(id + (el.center ? '/poi' : ''), {kind:'place',class:label,name,walkable:false}, 'Point', point)
      continue
    }
    if (el.type !== 'way' || !Array.isArray(el.geometry) || !Array.isArray(el.nodes) || el.geometry.length !== el.nodes.length) continue
    const road = tags.highway && roadProperties(tags)
    const props = road || landProperties(tags)
    if (!props) continue
    props.name = name
    props.walkable = Boolean(props.walkable)
    const points = el.geometry.map(coordinates)
    const closed = points.length > 3 && el.nodes[0] === el.nodes.at(-1)
    if (closed && (!road || tags.area === 'yes') && (!tags.waterway || ['riverbank','dock','boatyard'].includes(tags.waterway) || tags.area === 'yes')) {
      const ring = clippedPolygon(points,bbox)
      if (ring) add(id,props,'Polygon',[ring])
      continue
    }
    const parts = clippedLines(points,el.nodes,bbox,nextId)
    let section = 0
    for (const part of parts) {
      // An access-restricted node may be approached from either side. Separate graph
      // endpoints prevent routing through it, including through the same way.
      let first = 0
      for (let i=1; i<part.ids.length; i++) {
        if (i !== part.ids.length-1 && (!props.walkable || !blocked.has(part.ids[i]))) continue
        const propsForPart = {...props}
        if (props.walkable) {
          propsForPart.nodeIds = part.ids.slice(first,i+1).map(node => blocked.has(node) ? nextId() : node)
        }
        add(section ? id + '/' + section : id, propsForPart, 'LineString', part.points.slice(first,i+1))
        section++
        first = i
      }
    }
  }
  return {version:1,bbox,center,source,attribution,licenseUrl:licence,timestamp:data.osm3s?.timestamp_osm_base || new Date().toISOString(),features}
}

async function readData(response) {
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    throw tooDense()
  }
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  while (true) {
    const {value,done} = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw tooDense()
    }
    chunks.push(value)
  }
  const joined = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk,offset)
    offset += chunk.length
  }
  return JSON.parse(new TextDecoder().decode(joined))
}

function numberParam(params,name) {
  const raw = params.get(name)
  return raw?.trim() ? Number(raw) : NaN
}

export async function handleMapArea(request, env = {}, fetchData = fetch) {
  if (request.method !== 'GET') return Response.json({error:'Use GET to download a map area.'},{status:405,headers:{Allow:'GET'}})
  const url = new URL(request.url)
  const lat = numberParam(url.searchParams,'lat'), lon = numberParam(url.searchParams,'lon')
  const km = url.searchParams.has('km') ? numberParam(url.searchParams,'km') : 2
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || ![1,2,4,8].includes(km) || !isInIndia(lat,lon)) {
    return Response.json({error:'Choose a centre in India and a width of 1, 2, 4 or 8 km.'},{status:400})
  }
  const bbox = areaBounds(lat, lon, km)
  const cache = globalThis.caches?.default
  url.search = new URLSearchParams({lat:String(lat),lon:String(lon),km:String(km)}).toString()
  const cacheKey = new Request(url)
  if (cache) {
    const cached = await cache.match(cacheKey).catch(() => null)
    if (cached) return cached
  }
  if (activeDownloads >= maxConcurrentDownloads) {
    return Response.json({error:'Other maps are being prepared. Retry in a few seconds.'},
      {status:429, headers:{'Retry-After':'10'}})
  }
  activeDownloads++
  try {
    const query = mapQuery(bbox)
    const endpoints = env.OVERPASS_URL ? [env.OVERPASS_URL] : mirrors
    for (const endpoint of endpoints) {
      if ((retryAfter.get(endpoint) || 0) > Date.now()) continue
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20000)
      try {
        const upstream = new URL(endpoint)
        upstream.searchParams.set('data', query)
        const response = await fetchData(upstream, {
          signal:controller.signal,
          headers:{Accept:'application/json','User-Agent':'Trackora/1.0 (India offline walking maps)'},
        })
        if (!response.ok) {
          if (response.status === 429) {
            const waitSeconds = Number(response.headers.get('Retry-After')) || 30
            retryAfter.set(endpoint, Date.now() + Math.max(15, Math.min(waitSeconds, 3600)) * 1000)
          }
          await response.body?.cancel()
          continue
        }
        const data = await readData(response)
        const pack = normalizeArea(data, bbox, [lon,lat])
        if (!pack.features.length) throw new MapError(404,'OpenStreetMap has no downloadable features in this area. Move the centre or increase the width.')
        const result = Response.json(pack,{headers:{'Cache-Control':'public, max-age=86400'}})
        if (cache) await cache.put(cacheKey,result.clone()).catch(() => {})
        return result
      } catch (error) {
        if (error instanceof MapError && error.status !== 503) return Response.json({error:error.message},{status:error.status})
      } finally {
        clearTimeout(timer)
      }
    }
    return Response.json({error:'Map providers are busy or unreachable. Try again shortly or choose a smaller area.'},{status:503,headers:{'Retry-After':'30'}})
  } finally {
    activeDownloads--
  }
}
