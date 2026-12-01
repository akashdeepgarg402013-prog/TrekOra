import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { buildOfflineMap } from '../frontend/offline-export.js'
import { createOfflineNavigation } from '../frontend/offline-navigation.js'

function path(name, coordinates, nodeIds, props = {}) {
  return { type: 'Feature', id: nodeIds.join('/'), properties: { name, class: 'footway', kind: 'path', walkable: true, nodeIds, ...props }, geometry: { type: 'LineString', coordinates } }
}
const a = [77.001, 30.001], b = [77.003, 30.001], c = [77.003, 30.003]
const walk = (features = []) => ({ version: 1, bbox: [77,30,77.01,30.01], center: [77.005,30.005], source: 'OpenStreetMap', attribution: '© OpenStreetMap contributors', timestamp: '2026-10-01T12:00:00Z', features })
const survey = walk([path('Station Road', [a,b],[1,2]), path('Lakeside Walk', [b,c],[2,3])])

test('routes join on shared OSM nodes and give named legs with measured distances', () => {
  const nav = createOfflineNavigation(survey)
  const route = nav.route(nav.project(a),nav.project(c))
  assert.equal(route.error,undefined)
  assert.deepEqual(route.legs.map(leg => leg.name),['Station Road','Lakeside Walk'])
  assert.ok(route.distance > 410 && route.distance < 420)
  assert.ok(Math.abs(route.legs.reduce((sum,leg) => sum + leg.distance,0) - route.distance) < .001)
  assert.ok(route.startOffset === 0 && route.endOffset === 0)
  assert.deepEqual(nav.unproject(nav.project(b)),b)
})

test('an overpass or barrier with distinct node IDs cannot create a connection', () => {
  const nav = createOfflineNavigation(walk([path('Bridge',[a,b],[1,2]),path('Lower road',[b,c],[20,3])]))
  assert.match(nav.route(nav.project(a), nav.project(c)).error,/No connected/)
})

test('routes respect pedestrian one-way direction, excluded ways and pin snap range', () => {
  const nav = createOfflineNavigation(walk([path('Along the stream',[a,b],[1,2],{footDirection:1}),path('Closed',[b,c],[2,3],{walkable:false})]))
  const start = nav.project([77.0013,30.001]), end = nav.project([77.0027,30.001])
  const direct = nav.route(start,end)
  assert.ok(direct.distance > 130 && direct.distance < 145)
  assert.match(nav.route(end,start).error,/No connected/)
  assert.match(nav.route(start,nav.project(c)).error,/150 m/)
  assert.equal(createOfflineNavigation(walk()).hasWalks,false)
})

test('the shortest walking route merges adjacent segments of the same named way', () => {
  const mid = [77.002,30.001]
  const nav = createOfflineNavigation(walk([path('Scenic loop', [a,c,b],[1,3,2]),path('Market Lane',[a,mid,b],[1,4,2])]))
  const route = nav.route(nav.project(a),nav.project(b))
  assert.deepEqual(route.legs.map(leg => leg.name),['Market Lane'])
  assert.ok(route.distance < 200)
})

test('the offline document contains its map data and code and keeps text out of markup', () => {
  const payload = '</script><img src=x onerror=alert(1)>\u2028'
  const area = walk([path(payload,[a,b],[1,2])])
  const html = buildOfflineMap(area,{title:payload})
  assert.doesNotMatch(html, /<img|<script[^>]+src=|<link[^>]+href=|src="https?:|\bimport\s*\(/i)
  assert.match(html,/Content-Security-Policy/)
  assert.match(html,/OpenStreetMap contributors/)
  const [data, code] = [...html.matchAll(/<script(?: [^>]+)?>([\s\S]*?)<\/script>/g)].map(m => m[1])
  assert.deepEqual(JSON.parse(data),area)
  assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|WebSocket|\bimport\(/)
  let status = ''
  const elements = {
    'area-data': {textContent:data},
    map: {getContext:()=>null},
    status: {set textContent(value){status=value}},
  }
  runInNewContext(code,{document:{getElementById:id=>elements[id]}})
  assert.match(status,/canvas support/)
})

test('empty extracts and invalid bounds do not create a misleading download', () => {
  assert.throws(() => buildOfflineMap(walk()),/map data/)
  assert.throws(() => buildOfflineMap({...survey,bbox:[1,5,1,0]}),/map data/)
})

test('unnamed services have searchable labels derived from their mapped category', () => {
  const spring = { type:'Feature', geometry:{ type:'Point',coordinates:a },properties:{ kind:'place',class:'drinking_water',name:'' } }
  assert.equal(createOfflineNavigation(walk([spring])).places[0].name,'Drinking water')
})
