import test from 'node:test'
import assert from 'node:assert/strict'
import { handleMapArea, mapQuery, normalizeArea } from '../backend/map-area.js'
import { createOfflineNavigation } from '../frontend/offline-navigation.js'
import { areaBounds } from '../frontend/map-geometry.js'

const bounds = [77, 32, 77.01, 32.01]
const center = [77.005, 32.005]
const timestamp = '2026-11-30T00:00:00Z'
const fixture = elements => ({elements, osm3s:{timestamp_osm_base:timestamp}})
const point = ([lon,lat]) => ({lon,lat})
const way = (id, nodes, coords, tags={highway:'path'}) => ({
  type:'way', id, nodes, geometry:coords.map(point), tags,
})
const node = (id,coords,tags) => ({type:'node', id,...point(coords),tags})
const first = [77.002,32.004], intersection = [77.005,32.004], last = [77.007,32.006]
const trail = way(33,[1,2,3],[first,intersection,last],{highway:'path',name:'Vista Path'})
const url = 'https://trackora.test/api/map-area?lat=32.005&lon=77.005&km=2'
const only = {OVERPASS_URL:'https://test.invalid/api/interpreter'}
const localResponse = (...els) => Response.json(fixture(els))
const route = (elements,from,to) => {
  const nav = createOfflineNavigation(normalizeArea(fixture(elements), bounds, center))
  return nav.route(nav.project(from),nav.project(to))
}

test('maps real shared OSM node IDs and splits private, locked or conditional access nodes', () => {
  const adjoining = way(34,[4,2],[[77.001,32.008],intersection])
  assert.ok(route([trail,adjoining],first,[77.001,32.008]).distance > 300)
  for (const restriction of [{barrier:'gate',locked:'yes'},{access:'private'},{barrier:'gate','foot:conditional':'yes @ (sunrise-sunset)'}]) {
    const result = route([trail,adjoining,node(2,intersection,restriction)],first,last)
    assert.match(result.error,/No connected/)
  }
  assert.ok(route([trail,node(2,intersection,{barrier:'gate',access:'private',foot:'yes'})],first,last).distance > 300)
  assert.match(route([trail,way(35,[90,91],[[77.005,32.002],[77.005,32.008]])],first,[77.005,32.008]).error,/No connected/)
})

test('respects foot-only direction and excludes private ways or motorways without pedestrian access', () => {
  const uphill = {...trail,tags:{highway:'path','oneway:foot':'yes'}}
  assert.ok(route([uphill],first,last).distance > 300)
  assert.match(route([uphill],last,first).error,/No connected/)
  for (const tags of [{highway:'service',access:'private'},{highway:'motorway'},{highway:'footway',foot:'no'}]) {
    assert.match(route([{...trail,tags}],first,last).error,/no mapped walking network/i)
  }
})

test('clips areas, lines, POIs and labels to the selected square and keeps stable source IDs', () => {
  const line = way(100,[10,20,30],[[76.999,32.004],intersection,[77.012,32.004]])
  const pond = way(101,[40,41,42,43,40],[[77.005,32.003],[77.011,32.003],[77.011,32.007],[77.005,32.007],[77.005,32.003]],{natural:'water',name:'Lake'})
  const outside = node(51,[77.011,32.005],{place:'town',name:'Outside'})
  const poi = node(53,intersection,{tourism:'camp_site',name:'Original','name:en':'Field Camp'})
  const pack = normalizeArea(fixture([line,pond,outside,poi,poi]),bounds,center)
  assert.equal(pack.features.length,3)
  const path = pack.features.find(f => f.id === 'way/100')
  assert.equal(path.geometry.coordinates[0][0],bounds[0])
  assert.equal(path.geometry.coordinates.at(-1)[0],bounds[2])
  assert.equal(path.properties.nodeIds[1],20)
  assert.ok(path.properties.nodeIds[0] < 0)
  const polygon = pack.features.find(f => f.id === 'way/101').geometry
  assert.equal(polygon.type,'Polygon')
  assert.deepEqual(polygon.coordinates[0][0],polygon.coordinates[0].at(-1))
  assert.ok(polygon.coordinates[0].every(([x,y]) => x >= bounds[0] && y >= bounds[1] && x <= bounds[2] && y <= bounds[3]))
  assert.equal(pack.features.find(f => f.id === 'node/53').properties.name,'Field Camp')
  assert.deepEqual(pack.center,center)
  assert.equal(pack.timestamp,timestamp)
  assert.ok(pack.attribution.includes('OpenStreetMap'))
})

test('requires an India centre, accepted width and GET before contacting upstream', async () => {
  const unused = () => assert.fail('Unexpected network access')
  for (const params of ['lat=&lon=77','lat=35&lon=135','lat=32&lon=77&km=512','lat=NaN&lon=77','lat=30.9&lon=']) {
    const response = await handleMapArea(new Request('https://trackora.test/api/map-area?'+params),only,unused)
    assert.equal(response.status,400)
  }
  const method = await handleMapArea(new Request(url,{method:'POST'}),only,unused)
  assert.equal(method.status,405)
  assert.equal(method.headers.get('Allow'),'GET')
})

test('fetches selected map, switches unavailable mirror, and preserves source timestamp', async () => {
  const urls = []
  const response = await handleMapArea(new Request(url),{},async endpoint => {
    urls.push(new URL(endpoint))
    return urls.length === 1 ? new Response(null,{status:503}) : localResponse(trail)
  })
  assert.equal(response.status,200)
  assert.notEqual(urls[0].hostname,urls[1].hostname)
  assert.equal(urls[0].searchParams.get('data'),mapQuery(areaBounds(32.005,77.005,2)))
  const pack = await response.json()
  assert.equal(pack.timestamp,timestamp)
  assert.deepEqual(pack.features[0].properties.nodeIds,trail.nodes)
})

test('rejects partial, oversize or empty source data as actionable errors', async () => {
  for (const [get,status] of [
    [() => localResponse(),404],
    [() => Response.json({elements:[trail],remark:'query timeout'}),503],
    [() => new Response('not json'),503],
    [() => new Response('x',{headers:{'content-length':'9000000'}}),413],
    [() => new Response(new Uint8Array(6000001)),413],
  ]) {
    const response = await handleMapArea(new Request(url),only,get)
    assert.equal(response.status,status)
    assert.ok((await response.json()).error)
  }
})

test('honours provider rate limiting before trying the same provider again', async () => {
  const env = {OVERPASS_URL:'https://limited.invalid/interpreter'}
  let calls = 0
  const get = () => { calls++; return new Response(null,{status:429,headers:{'Retry-After':'60'}}) }
  for(let i=0;i<2;i++) assert.equal((await handleMapArea(new Request(url),env,get)).status,503)
  assert.equal(calls,1)
})
