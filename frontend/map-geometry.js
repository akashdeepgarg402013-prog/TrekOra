// Width is in kilometres. GeoJSON and all saved coordinates use longitude first.
export function areaBounds(lat, lon, km) {
  const halfLat = km / (2 * 111.32)
  const halfLon = halfLat / Math.cos(lat * Math.PI / 180)
  return [lon - halfLon, lat - halfLat, lon + halfLon, lat + halfLat]
}
