import { addRidgeLight } from './ridgeLight.js'
import { makeSoaringBirds } from './soaringBirds.js'
import { makeHangingFalls } from './hangingFalls.js'
import { makeForest } from './flora.js'
import { makeAlpineRiver, terrainSampler } from './alpineRiver.js'
import { makeValleySky } from './valleySky.js'
import { makeExpeditionCamp } from './expeditionCamp.js'
import { makeSuspensionBridge } from './suspensionBridge.js'
import { makeUnderstory } from './alpineDetail.js'
import { createTerrainMeshGeometry, makeTerrainSurface } from './terrainSurface.js'
import { defaultQuality, qualityPresets } from './graphics.js'
import * as THREE from 'three'
import { cameraPose, clamp, pathX } from './terrain.js'

// Every scene asset ships with the project and loads from the same origin.
export function createMountainWorld(canvas, onFailure) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' })
  let preset = qualityPresets[defaultQuality]
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = 1.15
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#c2d1dc')
  scene.fog = new THREE.Fog('#c2d1dc', 110, 395)
  const camera = new THREE.PerspectiveCamera(57, 1, .2, 650)
  const hemisphere = new THREE.HemisphereLight('#dcecff', '#807264', 1.5)
  scene.add(hemisphere)
  const sunlight = new THREE.DirectionalLight('#ffe7ca', 2.85)
  sunlight.position.set(-75, 100, -90)
  scene.add(sunlight, sunlight.target)
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  sunlight.shadow.normalBias = .13
  sunlight.shadow.bias = -.00025
  Object.assign(sunlight.shadow.camera, {left:-84,right:84,top:84,bottom:-84,near:1,far:320})
  sunlight.shadow.camera.updateProjectionMatrix()
  let shadowAnchor = Infinity
  const shadowDirection = new THREE.Vector3()
  const fill = new THREE.DirectionalLight('#d2e2ff', .28)
  fill.position.set(80, 45, 20)
  scene.add(fill)
  let seed = 8516
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  const materials = new Set()
  const geometries = new Set()
  function mesh(geometry, mat, position, scale, parent = scene) {
    geometries.add(geometry)
    const object = new THREE.Mesh(geometry, mat)
    object.receiveShadow = mat.isMeshStandardMaterial
    object.castShadow = mat.isMeshStandardMaterial && geometry.type !== 'BufferGeometry'
    if (position) object.position.set(...position)
    if (scale) object.scale.set(...scale)
    parent.add(object)
    return object
  }

  const terrain = createTerrainMeshGeometry()
  const terrainSurface = makeTerrainSurface(wake)
  const ground = mesh(terrain, terrainSurface.material)
  ground.castShadow = true

  const atmosphere = makeValleySky(scene, sunlight, hemisphere, wake)

  addRidgeLight(terrain, terrainSurface.material, atmosphere.direction)

  const flow = { value: 0 }
  const river = makeAlpineRiver(terrain, flow, atmosphere, wake)
  scene.add(river.group)
  const falls = makeHangingFalls(terrain, flow, atmosphere.dusk)
  for (const part of falls.children) {
    geometries.add(part.geometry)
    materials.add(part.material)
  }
  scene.add(falls)

  const groundAt = terrainSampler(terrain)
  const forest = makeForest(scene, wake, groundAt)
  const rockGeometry = forest.stoneGeometry
  const understory = makeUnderstory(random, forest.barkMap, groundAt)
  scene.add(understory.group)

  const bridge = makeSuspensionBridge(flow, wake)
  const camp = makeExpeditionCamp(atmosphere.dusk)
  const landmarks = new THREE.Group().add(camp, bridge)
  landmarks.traverse(part => {
    if (part.isMesh) {
      geometries.add(part.geometry)
      materials.add(part.material)
    }
  })
  scene.add(landmarks)
  // Offset and rotate the broad faces of the trail stones as they taper.
  for (const z of [-105, -135, -167, -196]) {
    const x = pathX(z) + 2.5
    let top = groundAt(x,z) - .09
    for (let layer = 0; layer < 4; layer++) {
      const radius = .68 - layer * .14
      const thickness = .16 + random() * .08
      const stone = mesh(rockGeometry, forest.stoneMaterial,
        [x + .09 * Math.sin(layer + z), top + thickness, z + .07 * Math.cos(layer)],
        [radius, thickness, radius * (.63 + random() * .23)])
      stone.rotation.y = random() * 2 * Math.PI
      top += thickness * 1.48
    }
  }
  const { birds, glide } = makeSoaringBirds()
  scene.add(birds)
  geometries.add(birds.geometry)
  materials.add(birds.material)

  let targetProgress = 0, currentProgress = 0, motion = true, visible = true, disposed = false, frame = 0, last = 0, elapsed = 0
  const pointer = new THREE.Vector2(), currentPointer = new THREE.Vector2()
  const lookAt = new THREE.Vector3()
  const resize = new ResizeObserver(() => {
    const width = canvas.clientWidth, height = canvas.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.fov = width < 650 ? 68 : 57
    camera.updateProjectionMatrix()
    render(0)
  })
  function render(dt) {
    const mix = motion ? 1 - Math.exp(-dt * 8) : 1
    currentProgress += (targetProgress - currentProgress) * mix
    if (Math.abs(targetProgress - currentProgress) < .00001) currentProgress = targetProgress
    currentPointer.lerp(motion ? pointer : new THREE.Vector2(), motion ? 1 - Math.exp(-dt * 4) : 1)
    const pose = cameraPose(currentProgress)
    camera.position.set(...pose.position)
    lookAt.set(...pose.target)
    lookAt.x += currentPointer.x * 2.2
    lookAt.y += currentPointer.y * 1.2
    camera.lookAt(lookAt)
    if (motion) {
      elapsed += dt
      flow.value = elapsed
      glide(elapsed)
    }
    atmosphere.update(currentProgress, elapsed, camera)
    // Keep direct light continuous while caching the shadow atlas between
    // meaningful changes in the sunlight angle or camera position.
    const segment = Math.floor(camera.position.z / 14)
    if (segment !== shadowAnchor || shadowDirection.dot(atmosphere.direction) < .9997) {
      shadowAnchor = segment
      shadowDirection.copy(atmosphere.direction)
      sunlight.target.position.set(camera.position.x, camera.position.y-6, segment*14-22)
      renderer.shadowMap.needsUpdate = true
    }
    sunlight.position.copy(sunlight.target.position).addScaledVector(atmosphere.direction, 151)
    renderer.render(scene, camera)
    // Readable diagnostics also make camera regression tests possible.
    canvas.dataset.progress = currentProgress.toFixed(4)
    canvas.dataset.camera = camera.position.toArray().map(n => n.toFixed(2)).join(',')
  }
  function applyQuality(id) {
    preset = qualityPresets[id]
    renderer.setPixelRatio(Math.min(preset.maxRatio, (window.devicePixelRatio || 1) * preset.scale))
    const detailed = id !== 'low'
    atmosphere.setQuality(id)
    renderer.shadowMap.enabled = sunlight.castShadow = true
    river.setQuality(id, Math.min(renderer.capabilities.getMaxAnisotropy(), preset.filtering))
    terrainSurface.setQuality(detailed, Math.min(renderer.capabilities.getMaxAnisotropy(), preset.filtering))
    // Cache a small map on Low so tents and trees still meet the ground.
    const resolution = { low: 512, high: 1024, ultra: 2048 }[id]
    if (sunlight.shadow.mapSize.x !== resolution) {
      sunlight.shadow.map?.dispose()
      sunlight.shadow.map = null
      sunlight.shadow.mapSize.set(resolution, resolution)
    }
    shadowAnchor = Infinity
    understory.setQuality(id)
    forest.setQuality(preset, renderer.capabilities.getMaxAnisotropy())
  }
  function tick(time) {
    frame = 0
    if (disposed || !visible || document.hidden) return
    if (motion && last && time - last < 1000 / preset.fps - .3) {
      frame = requestAnimationFrame(tick)
      return
    }
    const dt = last ? Math.min((time - last) / 1000, .25) : 1 / 60
    last = time
    render(dt)
    if (motion) frame = requestAnimationFrame(tick)
  }
  function wake() {
    if (!disposed && visible && !document.hidden && !frame) { last = 0; frame = requestAnimationFrame(tick) }
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) wake()
    else { cancelAnimationFrame(frame); frame = 0 }
  })
  const pointerMove = e => {
    if (e.pointerType !== 'mouse') return
    const rect = canvas.getBoundingClientRect()
    pointer.set(clamp((e.clientX - rect.left) / rect.width, 0, 1) * 2 - 1, 1 - clamp((e.clientY - rect.top) / rect.height, 0, 1) * 2)
  }
  const resetPointer = () => pointer.set(0, 0)
  const visibility = () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0 } else wake() }
  const contextLost = e => { e.preventDefault(); cancelAnimationFrame(frame); frame = 0; visible = false; onFailure() }
  canvas.addEventListener('webglcontextlost', contextLost)
  canvas.parentElement.addEventListener('pointermove', pointerMove)
  canvas.parentElement.addEventListener('pointerleave', resetPointer)
  document.addEventListener('visibilitychange', visibility)
  applyQuality(defaultQuality)
  resize.observe(canvas)
  observer.observe(canvas)
  currentProgress = targetProgress
  render(0)
  wake()
  return {
    setProgress(p, immediate = false) {
      targetProgress = clamp(p)
      if (immediate || !motion) currentProgress = targetProgress
      wake()
    },
    setQuality(id) {
      if (preset === qualityPresets[id]) return
      applyQuality(id)
      wake()
    },
    setMotion(enabled) { motion = enabled; if (!enabled) currentProgress = targetProgress; wake() },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      resize.disconnect(); observer.disconnect()
      canvas.removeEventListener('webglcontextlost', contextLost)
      canvas.parentElement?.removeEventListener('pointermove', pointerMove)
      canvas.parentElement?.removeEventListener('pointerleave', resetPointer)
      document.removeEventListener('visibilitychange', visibility)
      scene.traverse(object => { if (object.isInstancedMesh) object.dispose() })
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose())
      river.dispose()
      atmosphere.dispose()
      sunlight.shadow.dispose()
      forest.dispose()
      understory.dispose()
      terrainSurface.dispose()
      renderer.dispose()
    },
  }
}
