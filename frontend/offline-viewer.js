// Runs in a saved HTML file with no network or module loader.
export function mountOfflineMap(data, nav) {
  const byId = id => document.getElementById(id)
  const map = byId('map')
  const ctx = map.getContext('2d')
  const status = message => { byId('status').textContent = message }
  if (!ctx || typeof Path2D === 'undefined') {
    status('Open the downloaded HTML file in a browser with canvas support to use the map.')
    return
  }
  const shortDistance = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km'
  const colors = { paper:'#f3efdf', forest:'#c8d3ae', grass:'#dde1bf', stone:'#e1dacb', buildings:'#d9cdb7', water:'#b4d4d4', stream:'#77acb5', roadEdge:'#c2aa84', road:'#fffaf1', trail:'#8e6242', ink:'#29453c', route:'#17695b' }
  const layers = new Map()
  const order = ['grass','forest','stone','water','buildings','stream','road','trail']
  function group(f) {
    if (f.kind === 'water') return f.type === 'Polygon' ? 'water' : 'stream'
    if (f.kind === 'land') {
      if (/forest|wood|scrub/.test(f.className)) return 'forest'
      if (/rock|scree|glacier|sand/.test(f.className)) return 'stone'
      if (/building|residential|commercial|industrial/.test(f.className)) return 'buildings'
      return 'grass'
    }
    if (f.kind === 'path') return 'trail'
    if (f.kind === 'road') return 'road'
    return null
  }
  for (const f of nav.features) {
    const key = group(f)
    if (!key || f.type === 'Point') continue
    // Polygon paths are kept separate so overlapping areas do not cancel each other.
    const polygon = f.type === 'Polygon'
    if (!layers.has(key)) layers.set(key, { polygons: [], lines: new Path2D() })
    const layer = layers.get(key)
    const path = polygon ? new Path2D() : layer.lines
    for (const ring of f.paths) {
      if (!ring.length) continue
      path.moveTo(...ring[0])
      for (let j = 1; j < ring.length; j++) path.lineTo(...ring[j])
      if (polygon) path.closePath()
    }
    if (polygon) layer.polygons.push(path)
  }
  const pointFeatures = nav.features.filter(f => f.type === 'Point')
  let cw = 1, ch = 1, scale = 1, minScale = 1, zoom = 1
  let center = [nav.width / 2, nav.height / 2]
  let selected = null, origin = null, destination = null, trip = null, mode = '', gps = null, watch = null
  const pixels = point => [(point[0] - center[0]) * scale + cw / 2, (point[1] - center[1]) * scale + ch / 2]
  const ground = point => [(point[0] - cw / 2) / scale + center[0], (point[1] - ch / 2) / scale + center[1]]
  const inside = ([x,y]) => x >= 0 && x <= nav.width && y >= 0 && y <= nav.height
  function constrain() {
    center[0] = Math.min(nav.width, Math.max(0, center[0]))
    center[1] = Math.min(nav.height, Math.max(0, center[1]))
  }
  function pin(point, letter, color) {
    const [x,y] = pixels(point)
    ctx.beginPath()
    ctx.arc(x, y, 10, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.fillStyle = 'white'
    ctx.font = 'bold 11px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(letter, x, y + 4)
    ctx.textAlign = 'left'
  }
  function draw() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    cw = map.clientWidth
    ch = map.clientHeight
    if (!cw || !ch) return
    if (map.width !== Math.round(cw * ratio) || map.height !== Math.round(ch * ratio)) {
      map.width = Math.round(cw * ratio)
      map.height = Math.round(ch * ratio)
    }
    minScale = Math.min((cw - 30) / nav.width, (ch - 30) / nav.height)
    scale = Math.max(0.0001, minScale * zoom)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.fillStyle = '#e7e7db'
    ctx.fillRect(0, 0, cw, ch)
    ctx.save()
    ctx.translate(cw / 2 - center[0] * scale, ch / 2 - center[1] * scale)
    ctx.scale(scale, scale)
    ctx.fillStyle = colors.paper
    ctx.fillRect(0, 0, nav.width, nav.height)
    ctx.beginPath()
    ctx.rect(0, 0, nav.width, nav.height)
    ctx.clip()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    for (const key of order) {
      const layer = layers.get(key)
      if (!layer) continue
      ctx.fillStyle = colors[key]
      for (const path of layer.polygons) ctx.fill(path, 'evenodd')
      const w = Math.min(4.3, 1.6 + zoom * .18)
      if (key === 'road') {
        ctx.strokeStyle = colors.roadEdge
        ctx.lineWidth = (w + 1.7) / scale
        ctx.stroke(layer.lines)
      }
      ctx.strokeStyle = colors[key]
      ctx.lineWidth = (key === 'road' ? w : key === 'stream' ? 2.2 : 1.45) / scale
      if (key === 'trail') ctx.setLineDash([4 / scale, 3 / scale])
      ctx.stroke(layer.lines)
      ctx.setLineDash([])
    }
    if (trip?.points) {
      ctx.beginPath()
      trip.points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
      ctx.strokeStyle = '#fffdf5'
      ctx.lineWidth = 7 / scale
      ctx.stroke()
      ctx.strokeStyle = colors.route
      ctx.lineWidth = 4 / scale
      ctx.stroke()
      ctx.strokeStyle = '#526e60'
      ctx.lineWidth = 1.7 / scale
      ctx.setLineDash([3 / scale, 4 / scale])
      ctx.beginPath()
      ctx.moveTo(...origin)
      ctx.lineTo(...trip.points[0])
      ctx.moveTo(...destination)
      ctx.lineTo(...trip.points[trip.points.length - 1])
      ctx.stroke()
    }
    ctx.restore()
    function visible(x,y) { return x >= 0 && x <= cw && y >= 0 && y <= ch }
    for (const f of pointFeatures) {
      const [x,y] = pixels(f.xy)
      if (!visible(x,y)) continue
      ctx.fillStyle = '#54806c'
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3)
    }
    ctx.font = '600 11px system-ui'
    ctx.lineWidth = 3.5
    ctx.strokeStyle = '#fffbed'
    ctx.fillStyle = colors.ink
    const taken = []
    for (const f of nav.places) {
      const [x,y] = pixels(f.xy)
      if (!visible(x,y) || (f.type !== 'Point' && zoom < 1.8)) continue
      const right = x + 5 + ctx.measureText(f.name).width
      if (right > cw || taken.some(b => x + 4 < b.r && right > b.l && Math.abs(y - b.y) < 17)) continue
      ctx.strokeText(f.name, x + 5, y + 4)
      ctx.fillText(f.name, x + 5, y + 4)
      taken.push({l: x, r: right + 4, y})
      if (taken.length > 65) break
    }
    if (gps && inside(gps.xy)) {
      const [x,y] = pixels(gps.xy)
      ctx.beginPath()
      ctx.arc(x, y, Math.min(gps.accuracy * scale, 2 * Math.hypot(cw,ch)), 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(67,123,174,.15)'
      ctx.fill()
      pin(gps.xy, '•', '#2b709a')
    }
    if (selected && !origin?.every((x,i) => x === selected.xy[i]) && !destination?.every((x,i) => x === selected.xy[i])) pin(selected.xy, '•', '#ab6a36')
    if (origin) pin(origin, 'A', '#206251')
    if (destination) pin(destination, 'B', '#9c5437')
    const raw = 95 / scale
    const power = 10 ** Math.floor(Math.log10(raw))
    const meters = [5,2,1].find(step => step * power <= raw) * power
    byId('scale').style.width = Math.round(meters * scale) + 'px'
    byId('scale').textContent = shortDistance(meters)
  }
  let frame = 0
  function repaint() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw() })
  }
  function zoomAt(factor, at = [cw / 2, ch / 2]) {
    const old = ground(at)
    zoom = Math.max(1, Math.min(80, zoom * factor))
    scale = minScale * zoom
    const changed = ground(at)
    center = [center[0] + old[0] - changed[0], center[1] + old[1] - changed[1]]
    constrain()
    repaint()
  }
  byId('zoom-in').onclick = () => zoomAt(1.6)
  byId('zoom-out').onclick = () => zoomAt(1 / 1.6)
  byId('fit').onclick = () => { center = [nav.width / 2, nav.height / 2]; zoom = 1; repaint() }
  function setMode(next) {
    mode = next
    for (const id of ['start','end']) byId(id).setAttribute('aria-pressed', String(mode === id))
    map.style.cursor = next ? 'crosshair' : 'grab'
  }
  function selectionInfo() {
    const ll = nav.unproject(selected.xy)
    return selected.name || ll[1].toFixed(5) + '°, ' + ll[0].toFixed(5) + '°'
  }
  function select(xy, name = '') {
    selected = {xy,name}
    byId('selection-name').textContent = selectionInfo()
    byId('selection').hidden = false
    repaint()
  }
  function setEndpoint(which, xy) {
    if (which === 'start') origin = xy
    else destination = xy
    setMode('')
    trip = origin && destination ? nav.route(origin, destination) : null
    const list = byId('legs')
    list.replaceChildren()
    byId('directions').hidden = !trip?.legs?.length
    for (const leg of trip?.legs || []) {
      const item = document.createElement('li')
      item.textContent = leg.name + ' · ' + shortDistance(leg.distance)
      list.appendChild(item)
    }
    if (trip?.points) status('Mapped walk · ' + shortDistance(trip.distance) + (Math.max(trip.startOffset,trip.endOffset) >= 5 ? '. Dashed links show the distance from your pins to the network.' : '.'))
    else status(trip?.error || (origin ? 'Start set. Choose a destination.' : 'Destination set. Choose a start.'))
    repaint()
  }
  for (const id of ['start','end']) {
    byId(id).onclick = () => {
      const next = mode === id ? '' : id
      setMode(next)
      status(next ? 'Tap the map to set your ' + (id === 'start' ? 'start.' : 'destination.') : 'Pin placement cancelled.')
    }
    byId('sel-' + id).onclick = () => { if (selected) setEndpoint(id, selected.xy) }
  }
  byId('clear').onclick = () => {
    selected = origin = destination = trip = null
    setMode('')
    byId('selection').hidden = true
    byId('directions').hidden = true
    byId('legs').replaceChildren()
    status('Pins cleared.')
    repaint()
  }
  const input = byId('search'), results = byId('results')
  function key(s) { return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase() }
  const indexed = nav.places.map(place => [key(place.name + ' ' + place.className.replace(/_/g,' ')), place])
  function search() {
    results.replaceChildren()
    const q = key(input.value.trim())
    if (!q) return
    let found = 0
    for (const [name, place] of indexed) {
      if (!name.includes(q)) continue
      const btn = document.createElement('button')
      btn.type = 'button'
      const detail = place.named ? (place.className || place.kind).replace(/_/g,' ') : nav.unproject(place.xy).reverse().map(n => n.toFixed(4)).join(', ')
      btn.textContent = place.name + ' · ' + detail
      btn.onclick = () => {
        input.value = place.name
        results.replaceChildren()
        center = [...place.xy]
        constrain()
        zoom = Math.max(4, zoom)
        select(place.xy, place.name)
        if (mode) setEndpoint(mode, place.xy)
        else status('Selected ' + place.name + '.')
        repaint()
      }
      results.appendChild(btn)
      if (++found === 8) break
    }
    if (!found) results.textContent = 'No matching names in this area.'
  }
  input.oninput = search
  input.onkeydown = event => {
    if (event.key === 'Escape') results.replaceChildren()
    if (event.key === 'Enter') results.querySelector('button')?.click()
  }
  const localPoint = e => { const b = map.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
  const touches = new Map()
  let down = null, moved = false
  const distance = (a,b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  map.onpointerdown = event => {
    if (event.button !== 0) return
    const p = localPoint(event)
    map.setPointerCapture(event.pointerId)
    touches.set(event.pointerId,p)
    if (touches.size === 1) { down = p; moved = false }
    else moved = true
  }
  map.onpointermove = event => {
    const prev = touches.get(event.pointerId)
    if (!prev) return
    const p = localPoint(event)
    touches.set(event.pointerId,p)
    if (touches.size === 2) {
      const other = [...touches].find(([id]) => id !== event.pointerId)[1]
      const previousMid = [(other[0] + prev[0]) / 2, (other[1] + prev[1]) / 2]
      const midpoint = [(other[0] + p[0]) / 2, (other[1] + p[1]) / 2]
      zoomAt(distance(other,p) / Math.max(1, distance(other,prev)), previousMid)
      center[0] -= (midpoint[0] - previousMid[0]) / scale
      center[1] -= (midpoint[1] - previousMid[1]) / scale
    } else if (touches.size === 1) {
      if (!moved && distance(down,p) < 4) return
      const last = moved ? prev : down
      moved = true
      center[0] -= (p[0] - last[0]) / scale
      center[1] -= (p[1] - last[1]) / scale
    }
    constrain()
    repaint()
  }
  map.onpointercancel = event => { touches.delete(event.pointerId); moved = true }
  map.onpointerup = event => {
    if (!touches.has(event.pointerId)) return
    touches.delete(event.pointerId)
    if (moved || touches.size) return
    const point = ground(localPoint(event))
    if (!inside(point)) { status('Choose a point inside the saved area.'); return }
    if (mode) { select(point); setEndpoint(mode, point); return }
    let near = null, best = 15 / scale
    for (const place of nav.places) {
      const d = distance(point,place.xy)
      if (d < best) { near = place; best = d }
    }
    select(near?.xy || point, near?.name || '')
    status('Selected ' + selectionInfo() + '.')
  }
  map.addEventListener('wheel', event => { event.preventDefault(); zoomAt(Math.exp(Math.max(-1,Math.min(1,-event.deltaY / 350))), localPoint(event)) }, {passive:false})
  map.onkeydown = event => {
    const steps = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] }
    if (steps[event.key]) {
      event.preventDefault()
      const [x,y] = steps[event.key]
      center = [center[0] + x * 60 / scale, center[1] + y * 60 / scale]
      constrain(); repaint()
    } else if (['+','=','-'].includes(event.key)) { event.preventDefault(); zoomAt(event.key === '-' ? .65 : 1.5) }
    else if (event.key === 'Enter') { event.preventDefault(); select([...center]); if (mode) setEndpoint(mode, [...center]) }
  }
  function stopGPS() {
    if (watch !== null) navigator.geolocation.clearWatch(watch)
    watch = null
    byId('gps').textContent = 'Use my location'
    byId('gps').setAttribute('aria-pressed','false')
  }
  byId('gps').onclick = () => {
    if (watch !== null) { stopGPS(); gps = null; byId('gps-note').textContent = 'Location tracking stopped.'; repaint(); return }
    if (!navigator.geolocation || !window.isSecureContext) {
      byId('gps-note').textContent = 'Location is unavailable in this browser. Tap the map or search to place your start.'
      return
    }
    byId('gps').textContent = 'Stop location'
    byId('gps').setAttribute('aria-pressed','true')
    byId('gps-note').textContent = 'Waiting for your device location…'
    let firstFix = true
    try {
      watch = navigator.geolocation.watchPosition(fix => {
        gps = { xy:nav.project([fix.coords.longitude,fix.coords.latitude]), accuracy:fix.coords.accuracy }
        if (inside(gps.xy)) {
          byId('gps-note').textContent = 'Accuracy ±' + Math.round(gps.accuracy) + ' m.'
          if (firstFix) { center = [...gps.xy]; select(gps.xy,'My location'); firstFix = false }
          else if (selected?.name === 'My location') selected.xy = gps.xy
        } else {
          byId('gps-note').textContent = 'Your location is outside this saved area.'
        }
        repaint()
      }, error => {
        stopGPS()
        gps = null
        byId('gps-note').textContent = (error.code === 1 ? 'Location permission was declined.' : 'Your device could not get a location fix.') + ' Tap the map or search to place your start.'
        repaint()
      }, { enableHighAccuracy:true, maximumAge:10000, timeout:25000 })
    } catch {
      stopGPS()
      byId('gps-note').textContent = 'Location is unavailable. Tap the map or search to place your start.'
    }
  }
  window.addEventListener('pagehide', stopGPS)
  window.addEventListener('resize', repaint)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(repaint).observe(map)
  if (!nav.hasWalks) status('No walkable network in this download. Search and map pins are available.')
  draw()
}
