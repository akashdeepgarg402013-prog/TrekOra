// This function is embedded in each downloaded map. All distances are local ground metres.
export function createOfflineNavigation(area) {
  const [west, south, east, north] = area.bbox
  const latitudeScale = 111195
  const longitudeScale = latitudeScale * Math.cos((south + north) * Math.PI / 360)
  const project = ([lon, lat]) => [(lon - west) * longitudeScale, (north - lat) * latitudeScale]
  const unproject = ([x, y]) => [west + x / longitudeScale, north - y / latitudeScale]
  const width = (east - west) * longitudeScale
  const height = (north - south) * latitudeScale
  const nodes = new Map()
  const segments = []
  const features = []
  const places = []
  const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  function node(id, xy) {
    if (!nodes.has(id)) nodes.set(id, { xy, edges: [] })
    return nodes.get(id)
  }
  for (const feature of area.features) {
    const { geometry, properties: props } = feature
    if (!geometry || !props) continue
    const { type, coordinates } = geometry
    let paths
    if (type === 'Point') paths = [[project(coordinates)]]
    else if (type === 'LineString') paths = [coordinates.map(project)]
    else if (type === 'Polygon') paths = coordinates.map(ring => ring.map(project))
    else continue
    const line = paths[0]
    if (!line?.length) continue
    const representative = line[Math.floor(line.length / 2)]
    const xy = type === 'Polygon' ? line.reduce((sum, p) => [sum[0] + p[0] / line.length, sum[1] + p[1] / line.length], [0, 0]) : representative
    const className = props.class || ''
    const label = className.replace(/_/g, ' ')
    const named = Boolean(props.name)
    const name = props.name || (type === 'Point' && label ? label[0].toUpperCase() + label.slice(1) : '')
    const entry = { type, kind: props.kind, className, named, name, paths, xy }
    features.push(entry)
    if (entry.name) places.push(entry)
    if (type !== 'LineString' || !props.walkable || !Array.isArray(props.nodeIds) || props.nodeIds.length !== line.length) continue
    for (let i = 1; i < line.length; i++) {
      const a = props.nodeIds[i - 1], b = props.nodeIds[i]
      if (a == null || b == null || a === b) continue
      const first = node(a, line[i - 1]), second = node(b, line[i])
      const cost = length(first.xy, second.xy)
      if (!cost) continue
      const dir = props.footDirection || 0
      const label = entry.name || (entry.kind === 'path' ? 'Unnamed path' : 'Unnamed road')
      if (dir !== -1) first.edges.push([b, cost, label])
      if (dir !== 1) second.edges.push([a, cost, label])
      segments.push({ a, b, p: first.xy, q: second.xy, cost, dir, label })
    }
  }
  places.sort((a, b) => Number(b.type === 'Point') - Number(a.type === 'Point') || Number(b.named) - Number(a.named) || a.name.localeCompare(b.name))
  function snap(xy, maxDistance = 150) {
    let best = null
    for (const s of segments) {
      const dx = s.q[0] - s.p[0], dy = s.q[1] - s.p[1]
      const t = Math.max(0, Math.min(1, ((xy[0] - s.p[0]) * dx + (xy[1] - s.p[1]) * dy) / (s.cost * s.cost)))
      const point = [s.p[0] + t * dx, s.p[1] + t * dy]
      const distance = length(xy, point)
      if (distance <= maxDistance && (!best || distance < best.distance)) best = { s, t, xy: point, distance }
    }
    return best
  }
  function route(from, to) {
    if (!segments.length) return { error: 'This download has no mapped walking network.' }
    const start = snap(from), finish = snap(to)
    if (!start || !finish) return { error: 'Place both pins within 150 m of a mapped walkable road or trail.' }
    const origin = Symbol(), destination = Symbol()
    const sameEdge = start.s === finish.s
    const delta = finish.t - start.t
    const dist = new Map([[origin, 0]])
    const previous = new Map()
    const queue = [[0, origin]]
    function push(item) {
      let i = queue.length
      queue.push(item)
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (queue[parent][0] <= item[0]) break
        queue[i] = queue[parent]
        i = parent
      }
      queue[i] = item
    }
    function pop() {
      const first = queue[0], last = queue.pop()
      if (!queue.length) return first
      let i = 0
      while (2 * i + 1 < queue.length) {
        let child = 2 * i + 1
        if (child + 1 < queue.length && queue[child + 1][0] < queue[child][0]) child++
        if (last[0] <= queue[child][0]) break
        queue[i] = queue[child]
        i = child
      }
      queue[i] = last
      return first
    }
    while (queue.length) {
      const [cost, id] = pop()
      if (cost !== dist.get(id)) continue
      if (id === destination) {
        const points = [finish.xy], steps = []
        for (let at = destination; at !== origin;) {
          const leg = previous.get(at)
          if (leg.distance > 0) steps.push(leg)
          at = leg.from
          if (at !== origin) points.push(nodes.get(at).xy)
        }
        points.push(start.xy)
        const legs = []
        for (const step of steps.reverse()) {
          const last = legs[legs.length - 1]
          if (last?.name === step.name) last.distance += step.distance
          else legs.push({ name: step.name, distance: step.distance })
        }
        return { points: points.reverse(), distance: cost, legs, startOffset: start.distance, endOffset: finish.distance }
      }
      function visit(next, step, name) {
        const updated = cost + step
        if (updated >= (dist.get(next) ?? Infinity)) return
        dist.set(next, updated)
        previous.set(next, { from: id, distance: step, name })
        push([updated, next])
      }
      if (id === origin) {
        if (start.s.dir !== 1 || start.t === 0) visit(start.s.a, start.t * start.s.cost, start.s.label)
        if (start.s.dir !== -1 || start.t === 1) visit(start.s.b, (1 - start.t) * start.s.cost, start.s.label)
        if (sameEdge && (delta === 0 || (delta > 0 ? start.s.dir !== -1 : start.s.dir !== 1))) visit(destination, Math.abs(delta) * start.s.cost, start.s.label)
      } else {
        for (const [next, step, name] of nodes.get(id).edges) visit(next, step, name)
        if (id === finish.s.a && (finish.s.dir !== -1 || finish.t === 0)) visit(destination, finish.t * finish.s.cost, finish.s.label)
        if (id === finish.s.b && (finish.s.dir !== 1 || finish.t === 1)) visit(destination, (1 - finish.t) * finish.s.cost, finish.s.label)
      }
    }
    return { error: 'No connected walking route between these pins in the downloaded area.' }
  }
  return { project, unproject, width, height, features, places, route, hasWalks: !!segments.length }
}
