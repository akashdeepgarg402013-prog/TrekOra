import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraPose, elevation, pathX, riverX } from '../frontend/terrain.js'

test('the full camera journey clears terrain and follows a continuous route', () => {
  let previous
  for (let i = 0; i <= 1000; i++) {
    const pose = cameraPose(i / 1000)
    const [x, y, z] = pose.position
    assert.ok([...pose.position, ...pose.target].every(Number.isFinite))
    assert.ok(y - elevation(x, z) >= 5.19, `Camera intersects ground at ${i / 1000}`)
    assert.ok(Math.abs(pathX(z) - riverX(z)) > 8, 'Walking trail must stay outside river')
    if (previous) {
      assert.ok(Math.hypot(...pose.position.map((n, j) => n - previous.position[j])) < 1, 'Position must not jump')
      assert.ok(Math.hypot(...pose.target.map((n, j) => n - previous.target[j])) < 4, 'Look direction must not jump')
    }
    previous = pose
  }
})

test('scroll overshoot clamps to endpoints and the finale looks back over the valley', () => {
  assert.deepEqual(cameraPose(-1), cameraPose(0))
  assert.deepEqual(cameraPose(2), cameraPose(1))
  const start = cameraPose(0), end = cameraPose(1)
  assert.ok(start.target[2] < start.position[2])
  assert.ok(end.target[2] > end.position[2])
  assert.ok(end.position[1] > end.target[1])
})
