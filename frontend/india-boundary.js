import polygons from './india-outline.json' with { type: 'json' }

// geoBoundaries gbOpen IND ADM0, DataMeet India / Election Commission of India.
// CC BY 2.5 IN. Simplified to 0.003 degrees, coordinates rounded to four decimals.
// https://www.geoboundaries.org/api/current/gbOpen/IND/ADM0/
export const indiaOutline = { type: 'MultiPolygon', coordinates: polygons }

const parts = polygons.map(rings => {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of rings[0]) {
    bounds[0] = Math.min(bounds[0], x)
    bounds[1] = Math.min(bounds[1], y)
    bounds[2] = Math.max(bounds[2], x)
    bounds[3] = Math.max(bounds[3], y)
  }
  return { rings, bounds }
})

function inRing(x, y, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j]
    const [x2, y2] = ring[i]
    if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) inside = !inside
  }
  return inside
}

export function isInIndia(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false
  return parts.some(({ rings, bounds: [west, south, east, north] }) =>
    lon >= west && lon <= east && lat >= south && lat <= north &&
    inRing(lon, lat, rings[0]) && !rings.slice(1).some(hole => inRing(lon, lat, hole)))
}
