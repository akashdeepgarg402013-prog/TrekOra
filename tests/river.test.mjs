import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { makeAlpineRiver } from '../frontend/alpineRiver.js'
import { createTerrainMeshGeometry } from '../frontend/terrainSurface.js'

test('the stream meets its banks and stays shallow when the surrounding valley changes', t => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture())
  const terrain = createTerrainMeshGeometry()
  const river = makeAlpineRiver(terrain, {value: 0}, {dusk: {value: 0}}, () => {})
  t.after(() => { river.dispose(); terrain.dispose() })

  const surface = river.group.children.find(child => child.geometry.hasAttribute('channel'))
  const { position, channel } = surface.geometry.attributes
  let start = 0
  let previousLevel = -Infinity
  for (let i = 1; i <= position.count; i++) {
    if (i < position.count && position.getZ(i) === position.getZ(start)) continue
    const level = position.getY(start)
    const middle = Math.floor((start + i - 1) / 2)
    assert.ok(level >= previousLevel, 'The water must descend toward the valley mouth')
    assert.ok(channel.getX(middle) < 1.8, 'A raised outlet must not flood the valley')
    assert.ok(channel.getX(start) < .25 && channel.getX(i - 1) < .25, 'Both banks must meet the water')
    if (position.getZ(start) > -195) assert.ok(channel.getX(middle) > 0, 'The stream must flow above its bed')
    previousLevel = level
    start = i
  }
})
