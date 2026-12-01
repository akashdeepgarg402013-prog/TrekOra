import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadCatalog, searchAllPlaces, searchCatalog, getCatalogPlace } from '../frontend/catalog.js'
import index from '../frontend/catalog-index.json' with { type: 'json' }

test('national discovery resolves local assets for browse, name search and permanent place links', async t => {
  const requested = []
  t.mock.method(globalThis, 'fetch', async path => {
    assert.match(path, /^\/india-catalog-v1\/(?:browse|names-[0-9]+|ids-[0-9]+)\.pack$/)
    requested.push(path)
    return new Response(await readFile(new URL('../frontend/public' + path, import.meta.url)))
  })
  const catalog = await loadCatalog()
  assert.equal(catalog.filter(item => item.id.startsWith('gn-')).length, index.browse)
  assert.equal(new Set(catalog.map(place => place.state).filter(state => state !== 'India')).size, 36)
  for (const mood of ['treks','heritage','devotional','wildlife','hill-stations','hidden-heavens','lakes','waterfalls','beaches','caves']) {
    assert.ok(searchCatalog(catalog, '', {mood, limit:1})[0]?.moods.includes(mood), 'missing mood ' + mood)
  }
  assert.equal((await getCatalogPlace('trek-hampta-pass')).guide, '/treks/hampta-pass/')
  const heritage = searchCatalog(catalog,'Tāj Mahal',{state:'Uttar Pradesh',mood:'heritage',limit:1})[0]
  assert.equal(heritage.id,'gn-1255231')
  assert.equal(requested.length, 1)
  // This village is intentionally outside the small initial browse index.
  const id = 'gn-1253614'
  assert.equal(catalog.some(item => item.id === id), false)
  const saved = await getCatalogPlace(id)
  assert.equal(saved.name, 'Uwārsad')
  const [result] = await searchAllPlaces('Uwarsad', {state:'Gujarat',limit:1})
  assert.equal(result.id, id)
  assert.equal(result.lat, saved.lat)
  assert.equal(requested.length, 3, 'one ID lookup block and one name shard should suffice')
  assert.deepEqual(await searchAllPlaces('Uwarsad', {state:'Sikkim',limit:5}), [])
  assert.equal(await getCatalogPlace('gn-0'), null)
  assert.equal(await getCatalogPlace('gn-9999999999'), null)
})

test('a comma-separated state finds the town and preserves the regional filter', async t => {
  t.mock.method(globalThis, 'fetch', async path =>
    new Response(await readFile(new URL('../frontend/public' + path, import.meta.url))))
  const results = await searchAllPlaces('Manali, himachal pradesh', {limit:5})
  assert.equal(results[0].id, 'gn-1263967')
  assert.ok(results.every(place => place.state === 'Himachal Pradesh'))
  assert.equal((await searchAllPlaces('Hampi, Karnataka', {limit:1}))[0].id, 'gn-1253189')
  assert.deepEqual(await searchAllPlaces('Hampi, Karnataka', {state:'Kerala'}), [])
})
