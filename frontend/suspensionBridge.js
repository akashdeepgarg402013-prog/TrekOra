import * as THREE from 'three'
import { elevation, riverX } from './terrain.js'

// A diagonal crossing keeps both portals and the sag of the deck visible from the trail.
export function makeSuspensionBridge(windTime, onTextureReady) {
  const group = new THREE.Group()
  group.name = 'Flag bridge'
  const midpoint = new THREE.Vector3(riverX(-42) + 3, 0, -42)
  const heading = new THREE.Vector3(.944, 0, .33).normalize()
  const cross = new THREE.Vector3(-heading.z, 0, heading.x)
  const span = 22, halfWidth = .97
  const point = (t, y, offset = 0) => {
    const p = midpoint.clone().addScaledVector(heading, (t - .5) * span).addScaledVector(cross, offset)
    p.y = y
    return p
  }
  const ground = p => elevation(p.x, p.z)
  const west = ground(point(0, 0)), east = ground(point(1, 0))
  const chord = t => THREE.MathUtils.lerp(west, east, t) + .35
  const belly = t => 4 * t * (1 - t)
  const deck = t => chord(t) - .65 * belly(t)
  const topCable = t => chord(t) + 4.7 - 2.35 * belly(t)

  // Batch repeated timbers and cable lengths, keeping the Low preset inexpensive.
  const planks = [], cables = [], timbers = []
  const pose = new THREE.Object3D()
  const up = new THREE.Vector3(0, 1, 0)
  const rod = (start, end, radius, color, items = cables) => {
    const axis = end.clone().sub(start)
    pose.position.copy(start).lerp(end, .5)
    pose.scale.set(radius, axis.length(), radius)
    pose.quaternion.setFromUnitVectors(up, axis.normalize())
    pose.updateMatrix()
    items.push([pose.matrix.clone(), color])
  }
  const count = 59
  const plankColors = ['#d3c8af', '#ded0b5', '#dbd0bd', '#c6c0ae']
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count
    pose.position.copy(point(t, deck(t)))
    pose.rotation.set(0, -Math.atan2(heading.z, heading.x), 0)
    pose.scale.set(span / count - .025, .14, 2.05 + .035 * Math.sin(i * 3.7))
    pose.updateMatrix()
    planks.push([pose.matrix.clone(), plankColors[i % 4]])
  }
  for (const side of [-halfWidth, halfWidth]) {
    for (let i = 0; i < 20; i++) {
      const a = i / 20, b = (i + 1) / 20
      rod(point(a, topCable(a), side), point(b, topCable(b), side), .049, '#737875')
      rod(point(a, deck(a) + 1.08, side), point(b, deck(b) + 1.08, side), .033, '#848884')
      rod(point(a, deck(a) - .13, side), point(b, deck(b) - .13, side), .068, '#5b605d')
      if (i % 2 === 1) {
        rod(point(a, deck(a), side), point(a, topCable(a), side), .025, '#757a75')
      }
    }
    for (const t of [0, 1]) {
      const foot = point(t, 0, side)
      foot.y = ground(foot) - .55
      rod(foot, point(t, topCable(t) + .42, side), .155, '#b5a38b', timbers)
      for (const height of [.1, .23, .36]) {
        rod(point(t, topCable(t) + height - .04, side), point(t, topCable(t) + height, side), .162, '#8a8170')
      }
      const anchor = point(t === 0 ? -.14 : 1.14, 0, side * 1.6)
      anchor.y = ground(anchor) + .05
      rod(point(t, topCable(t), side), anchor, .045, '#645441')
    }
  }
  for (const t of [0, 1]) {
    rod(point(t, topCable(t) + .07, -1.2), point(t, topCable(t) + .07, 1.2), .145, '#ccbaa2', timbers)
  }
  function addInstances(geometry, items, material) {
    const instances = new THREE.InstancedMesh(geometry, material, items.length)
    const color = new THREE.Color()
    items.forEach(([matrix, tint], i) => {
      instances.setMatrixAt(i, matrix)
      instances.setColorAt(i, color.set(tint))
    })
    instances.castShadow = instances.receiveShadow = true
    group.add(instances)
  }
  const woodMap = new THREE.TextureLoader().load('/materials/bridge-timber.webp', onTextureReady)
  woodMap.colorSpace = THREE.SRGBColorSpace
  woodMap.wrapT = THREE.RepeatWrapping
  const timber = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: .91, map: woodMap})
  // Crop a different board from the photographed timber sheet for every plank.
  timber.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      float boardID = fract(sin(dot(instanceMatrix[3].xz, vec2(37.31,79.14))) * 184.36);
      vMapUv = vec2((floor(boardID * 10.) + .14 + .72 * uv.x) / 10.,
                    fract(boardID * 7.13) + uv.y * .87);`)
  }
  addInstances(new THREE.BoxGeometry(1, 1, 1), planks, timber)
  const beam = new THREE.CylinderGeometry(1, 1, 1, 9)
  addInstances(beam, timbers, timber)
  addInstances(beam, cables, new THREE.MeshStandardMaterial({roughness: .72, metalness: .45}))
  timber.addEventListener('dispose', () => woodMap.dispose())

  const vertices = [], indices = [], colors = [], hems = []
  const palette = ['#416f98', '#efe8cd', '#be5544', '#5d8b71', '#e6b551']
  // Only the free hem can move. The upper edge follows the same cable as the hangers.
  for (const side of [-halfWidth, halfWidth]) {
    const flagCount = side > 0 ? 20 : 16
    for (let i = 0; i < flagCount; i++) {
      const t = (i + .53) / flagCount
      const tint = new THREE.Color(palette[(i + (side > 0 ? 0 : 2)) % palette.length])
      const length = .69 + .15 * Math.sin(i * 4.7)
      const first = vertices.length / 3
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 4; col++) {
          const u = col / 3, v = row / 2
          const along = t + (u - .5) * .77 / flagCount
          const p = point(along, topCable(along) - v * length, side)
          p.z += v * (.27 + .15 * Math.sin(u * 5 + i))
          p.x += v * (.12 + .075 * Math.sin(i * 2.62))
          p.y += v * v * (.064 * Math.sin(col * 1.9 + i * 2.8) + .028 * Math.cos(i * 5.7))
          vertices.push(p.x, p.y, p.z)
          const bleach = .09 * v + .035 * (1 + Math.cos(i * 2.1))
          colors.push(tint.r * (1 - bleach) + bleach * .54,
                      tint.g * (1 - bleach) + bleach * .49,
                      tint.b * (1 - bleach) + bleach * .38)
          hems.push(v)
          if (col < 3 && row < 2) {
            const j = first + row * 4 + col
            indices.push(j,j+4,j+1, j+1,j+4,j+5)
          }
        }
      }
    }
  }
  const cloth = new THREE.BufferGeometry()
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  cloth.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  cloth.setAttribute('hem', new THREE.Float32BufferAttribute(hems, 1))
  cloth.setIndex(indices)
  cloth.computeVertexNormals()
  const dye = new THREE.MeshStandardMaterial({vertexColors:true, side:THREE.DoubleSide, roughness:.99})
  dye.onBeforeCompile = shader => {
    shader.uniforms.bridgeWind = windTime
    shader.vertexShader = 'attribute float hem; uniform float bridgeWind;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
        float wind = sin(bridgeWind * 2.1 + position.x * 2.8);
        transformed.z += hem * (.14 * wind + .06 * sin(bridgeWind * 3.8 + position.x * 5.6));
        transformed.y += hem * .065 * wind;`)
  }
  group.add(new THREE.Mesh(cloth, dye))
  return group
}
