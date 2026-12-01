import massif from './amaDablamRelief.json' with { type: 'json' }

export const terrainBounds = { west: -215, east: 215, north: -395, south: 310 }

// Elevation samples from the Ama Dablam massif, oriented to the trail's bearing.
// The two byte planes in the bundle reconstruct metre-resolution heights.
const bytes = atob(massif.samples)
const count = massif.columns * massif.rows
const heights = new Uint16Array(count)
for (let i = 0; i < count; i++) {
  heights[i] = massif.minimumMetres + 256 * bytes.charCodeAt(i) + bytes.charCodeAt(i + count)
}
function mountainMetres(x, z) {
  const u = clamp((x - terrainBounds.west) / (terrainBounds.east - terrainBounds.west)) * (massif.columns - 1)
  const v = clamp((z - terrainBounds.north) / (terrainBounds.south - terrainBounds.north)) * (massif.rows - 1)
  const col = Math.min(Math.floor(u), massif.columns - 2)
  const row = Math.min(Math.floor(v), massif.rows - 2)
  const i = row * massif.columns + col
  const across = u - col, down = v - row
  const upper = heights[i] * (1 - across) + heights[i + 1] * across
  const lower = heights[i + massif.columns] * (1 - across) + heights[i + massif.columns + 1] * across
  return upper * (1 - down) + lower * down
}

// The camera, water, vegetation and visible mesh share this terrain.
export const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n))
const smooth = t => t * t * (3 - 2 * t)
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n) }
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), u = smooth(x - ix), v = smooth(z - iz)
  return (hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u) * (1 - v) + (hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u) * v
}
export const pathX = z => 9 + Math.sin(z * .033) * 6 + Math.sin(z * .077) * 2
export const riverX = z => -13 + Math.sin(z * .038) * 5
export function valleyHeight(z) {
  return 1.5 + Math.max(0, 24 - z) * .062 + 9 * Math.exp(-(((z + 165) / 50) ** 2))
}
export function elevation(x, z) {
  const valley = valleyHeight(z)
  // Preserve the river corridor and gradually meet the measured ridges on
  // either side. The transition follows the valley bends and opens into spurs.
  const valleyCenter = -2 + 3.5 * Math.sin(z * .026)
  const shoulder = Math.abs(x - valleyCenter)
  const valleyMouth = smooth(clamp((z + 130) / 185))
  const eastBank = smooth(clamp((x - 12) / 33))
  const foothillWidth = 49 + 13 * noise(x * .018, z * .034) + valleyMouth * eastBank * 42
  const flank = smooth(clamp((shoulder - 16) / foothillWidth))
  const headwall = smooth(clamp((-z - 154) / 92))
  const lowerSpur = smooth(clamp((z - 142) / 91))
  const mountains = 1 - (1 - flank) * (1 - headwall) * (1 - lowerSpur)
  const raw = mountainMetres(x, z)
  const relief = 19 + Math.max(0, raw - 3910) * .047
  const detail = (noise(x * .23, z * .21) - .5) * (.58 + 3.4 * mountains)
  const riverCut = 1.6 * Math.exp(-(((x - riverX(z)) / 3.7) ** 4))
  return valley + (relief - valley) * mountains + detail - riverCut
}
export function cameraPose(progress) {
  const p = clamp(progress)
  const descent = 1 - smooth(clamp(p / .24))
  const z = 39 - p * 235 - descent * 9
  const reveal = smooth(clamp((p - .78) / .22))
  const lift = smooth(clamp((p - .76) / .24)) * 29
  const x = pathX(z) + Math.sin(p * Math.PI) * 1.4 + descent * .5
  const forwardY = elevation(pathX(z - 26), z - 26) + 11 + lift * .7 - descent * 5.2
  // At the ridge, turn back to reveal the valley we just travelled through.
  const yaw = reveal * Math.PI
  const reach = 26 + reveal * 65
  const bend = (pathX(z - 24) - x) * .36 * (1 - reveal)
  const bridgeGlance = Math.exp(-(((p - .235) / .077) ** 2))
  return {
    position: [x, elevation(x, z) + 5.2 + lift + descent * .9, z],
    target: [x + bend - Math.sin(yaw) * reach - bridgeGlance * 25, forwardY * (1 - reveal) + (valleyHeight(z + 80) + 37) * reveal, z - Math.cos(yaw) * reach],
  }
}
