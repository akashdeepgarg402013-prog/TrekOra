import * as THREE from 'three'
import { pathX, riverX } from './terrain.js'

function forestRandom() {
  let seed = 97331
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Each branch has a drooping spine and overhanging sides. Its needles occupy
// a separate patch of space, so gaps reveal other boughs as the camera moves.
function makeConifer(species, random) {
  const positions = [], colors = [], uvs = [], indices = []
  function vertex(x, y, z, u, v, light) {
    positions.push(x, y, z)
    uvs.push(u, v)
    colors.push(light, light, light)
    return uvs.length / 2 - 1
  }

  const rings = 5, sides = 6
  const tilt = (random() - .5) * .06
  function spine(y) { return tilt * y * y }
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, y = t * 1.02 - .04
    const radius = (.016 - .015 * t) * (j ? 1 : 1.55)
    for (let i = 0; i <= sides; i++) {
      const a = i * 2 * Math.PI / sides
      vertex(spine(y) + radius * Math.cos(a), y, radius * Math.sin(a), .01 + .036 * i / sides, t, .72 + t * .17)
      if (i < sides && j < rings) {
        const k = j * (sides + 1) + i
        indices.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2)
      }
    }
  }

  const simplerIndices = indices.slice()
  const trunkVertices = positions.length / 3
  const tierCount = [13, 15, 11][species]
  const bareTrunk = [.12, .16, .26][species]
  const spread = [.29, .23, .35][species]

  // A bough divides into individually angled needle sprays. The texture gives
  // each spray its own silhouette; its support extends well outside the needles.
  function spray(start, end, width, tilt, brightness, simple, folded = false) {
    const dx = end.x - start.x, dz = end.z - start.z
    const length = Math.hypot(dx, dz)
    const sideX = -dz / length, sideZ = dx / length
    const first = positions.length / 3
    for (const t of [0, .53, 1]) {
      const x = start.x + dx * t, z = start.z + dz * t
      const y = start.y + (end.y - start.y) * t - .045 * length * Math.sin(t * Math.PI)
      for (const side of [-1, 1]) {
        vertex(x + sideX * width * side, y + tilt * side * width, z + sideZ * width * side,
          side < 0 ? .065 : .99, .008 + .985 * t, brightness * (.75 + .25 * t))
      }
    }
    const faces = (folded ? [0,2,1, 1,2,3, 2,4,3, 3,4,5] : [0,4,1, 1,4,5]).map(i => first + i)
    indices.push(...faces)
    if (simple) simplerIndices.push(first,first+4,first+1,first+1,first+4,first+5)
  }

  for (let row = 0; row < tierCount; row++) {
    const fraction = row / tierCount
    const y = bareTrunk + (1 - bareTrunk) * fraction
    const whorl = random() * Math.PI * 2
    const branchCount = 6 + Math.floor(random() * 3)
    for (let b = 0; b < branchCount; b++) {
      const a = whorl + 2 * Math.PI * b / branchCount + (random() - .5) * .40
      const reach = spread * (1 - fraction) ** .82 * (.76 + random() * .45)
      const base = y + (random() - .5) * .06
      const sag = .18 + random() * .47
      const sun = .76 + .17 * fraction + .16 * random()
      const radial = (r, lateral, down) => ({
        x: spine(y) + reach * (r * Math.cos(a) - lateral * Math.sin(a)),
        y: base - reach * (sag * Math.sin(r * 1.32) + down),
        z: reach * (r * Math.sin(a) + lateral * Math.cos(a)),
      })
      spray(radial(.01,0,0), radial(1,0,-.07), reach * .18, (random()-.5) * .7, sun, true, true)
      for (let pair = 0; pair < 2; pair++) {
        for (const side of [-1, 1]) {
          const root = .08 + pair * .31 + random() * .12
          const length = .37 + .25 * random() - pair * .09
          const end = radial(root + length, side * length * (.45 + .24 * random()), .10 + random() * .15)
          spray(radial(root, 0, 0), end, reach * (.09 + .045 * random()), side * (.50 + random() * .85), sun, pair === 0)
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  // Needles receive light from many angles. Round the lighting toward the
  // outside of the crown instead of shading each spray as a broad flat leaf.
  const normals = geometry.getAttribute('normal')
  for (let i = trunkVertices; i < normals.count; i++) {
    const x = positions[i*3], z = positions[i*3+2]
    const r = Math.max(.002, Math.hypot(x,z))
    normals.setXYZ(i,.61*x/r,.79,.61*z/r)
  }
  const simple = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) simple.setAttribute(name, attribute)
  simple.setIndex(simplerIndices)
  return { full: geometry, simple }
}

function forestSites(random, groundAt) {
  const stands = [[], [], []]
  const cells = new Map()
  const key = (gx, gz) => gx + ',' + gz
  for (let i = 0; i < 4600; i++) {
    const z = 81 - random() * 295, x = (random() - .5) * 195, y = groundAt(x, z)
    const cover = .5 + .21 * Math.sin(x * .17 + Math.sin(z * .13)) +
      .22 * Math.cos(z * .093 + x * .13) + .17 * Math.sin(z * .23 - x * .082)
    const limit = 45 + Math.sin(z * .042 + x * .11) * 5
    if (random() > cover * 1.4 || y > limit || z < -178 + Math.sin(x * .13) * 13) continue
    if (Math.abs(x - pathX(z)) < 3.4 || Math.abs(x - riverX(z)) < 5) continue
    if (Math.hypot(x - pathX(13) - 6, z - 13) < 5 || Math.hypot(x - pathX(5) - 9, z - 5) < 5 ||
        Math.hypot(x - pathX(-83) + 5.8, z + 83) < 5) continue
    const incline = Math.hypot(groundAt(x + .5,z) - groundAt(x - .5,z), groundAt(x,z + .5) - groundAt(x,z - .5))
    if (incline > 1.55 || (incline > .95 && random() > .2)) continue
    const gx = Math.floor(x / 2.4), gz = Math.floor(z / 2.4)
    let crowded = false
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const neighbor = cells.get(key(gx + dx, gz + dz))
      if (neighbor && Math.hypot(x - neighbor.x, z - neighbor.z) < 2.45) crowded = true
    }
    if (crowded) continue
    const species = Math.floor(random() * stands.length)
    const age = random(), height = (age < .2 ? 1.35 + 3.3 * random() : 4.1 + 7.1 * random()) * (1 - .25 * Math.min(1,y / limit))
    const tree = { x, y, z, height, width: .82 + random() * .48, turn: random() * Math.PI * 2,
      lean: (random() - .5) * .10, tint: random() }
    stands[species].push(tree)
    cells.set(key(gx,gz), tree)
  }
  return stands
}

function fractureStone() {
  const shape = new THREE.IcosahedronGeometry(1, 2)
  const vertices = shape.getAttribute('position')
  const tints = [], uvs = []
  for (let i = 0; i < vertices.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(vertices, i)
    const b = new THREE.Vector3().fromBufferAttribute(vertices, i + 1)
    const c = new THREE.Vector3().fromBufferAttribute(vertices, i + 2)
    const face = b.sub(a).cross(c.sub(a)).normalize()
    for (let j = i; j < i + 3; j++) {
      const x = vertices.getX(j), y = vertices.getY(j), z = vertices.getZ(j)
      const cut = Math.min(1, .80 / Math.max(.01, x * .56 + y * .70 + z * .44), .85 / Math.max(.01, -x * .86 - y * .2 + z * .54))
      const scale = cut * (.97 + .085 * Math.sin(x * 6 + y * 4) * Math.cos(z * 3 - y))
      vertices.setXYZ(j, x * scale + .12 * y, Math.min(.83, y * scale), z * scale)
      const patina = .68 + .16 * y + .09 * Math.sin(x * 9 + y * 11 + z * 5)
      tints.push(patina * 1.05, patina, patina * .92)
      if (Math.abs(face.y) > .56) uvs.push(.5 + x * .46, .5 + z * .46)
      else uvs.push(.5 + (Math.abs(face.x) > Math.abs(face.z) ? z : x) * .46, .5 + y * .46)
    }
  }
  shape.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3))
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  shape.computeVertexNormals()
  return shape
}

export function makeForest(scene, wake, groundAt) {
  const random = forestRandom(), transform = new THREE.Object3D(), tint = new THREE.Color()
  const needleTexture = new THREE.TextureLoader().load('/conifer-spray.webp', wake)
  needleTexture.colorSpace = THREE.SRGBColorSpace
  const needles = new THREE.MeshLambertMaterial({ map: needleTexture, color: 0xfff7e6, vertexColors: true,
    side: THREE.DoubleSide, alphaTest: .39, shadowSide: THREE.DoubleSide })
  needles.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;')
  }
  const stands = forestSites(random, groundAt)
  const crowns = stands.map((_, species) => makeConifer(species, random))
  const groves = stands.map((sites, species) => {
    const grove = new THREE.InstancedMesh(crowns[species].simple, needles, sites.length)
    sites.forEach((tree, i) => {
      transform.position.set(tree.x, tree.y - .1, tree.z)
      const width = tree.height * tree.width
      transform.scale.set(width, tree.height, width)
      transform.rotation.set(tree.lean, tree.turn, tree.lean * -.61)
      transform.updateMatrix()
      grove.setMatrixAt(i,transform.matrix)
      const k = tree.tint
      tint.setRGB(.72 + .27 * k, .74 + .25 * k, .73 + .18 * k + species * .045)
      grove.setColorAt(i,tint)
    })
    grove.castShadow = grove.receiveShadow = true
    scene.add(grove)
    return grove
  })

  const stoneGeometry = fractureStone()
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: '#a7a299', roughness: 1, vertexColors: true })
  const bedrock = new THREE.TextureLoader().load('/surfaces/bedrock.webp', () => {
    stoneMaterial.color.set('#ecebe7')
    stoneMaterial.map = bedrock
    stoneMaterial.needsUpdate = true
    wake()
  })
  bedrock.colorSpace = THREE.SRGBColorSpace
  const stones = new THREE.InstancedMesh(stoneGeometry, stoneMaterial, 300)
  const surfaceUp = new THREE.Vector3(), up = new THREE.Vector3(0,1,0)
  let group, placed = 0
  for (let i = 0; i < stones.instanceMatrix.count; i++) {
    if (i % 5 === 0) {
      const z = 68 - random() * 256
      const side = random() < .5 ? 1 : -1
      const x = random() < .48 ? riverX(z) + side * (5.5 + random() * 11) : side * (21 + random() * 31)
      group = { x,z }
    }
    const x = group.x + (random() - .5) * 4, z = group.z + (random() - .5) * 4
    if (Math.abs(x - pathX(z)) < 2 || Math.abs(x - riverX(z)) < 4) continue
    const size = .22 + random() ** 2 * (i % 5 ? .98 : 2.15)
    // Loose boulders settle in a local plane measured over their footprint.
    // Very steep faces shed such fallen material into the talus below.
    const span = Math.max(.45,size*.78)
    surfaceUp.set(groundAt(x-span,z)-groundAt(x+span,z),2*span,groundAt(x,z-span)-groundAt(x,z+span)).normalize()
    if (surfaceUp.y < .77) continue
    transform.position.set(x,groundAt(x,z),z).addScaledVector(surfaceUp,-size*.19)
    transform.quaternion.setFromUnitVectors(up,surfaceUp)
    transform.rotateY(random()*Math.PI*2)
    transform.scale.set(size*1.24,size*(.49+random()*.44),size*.88)
    transform.updateMatrix()
    stones.setMatrixAt(placed,transform.matrix)
    const v = .64 + random() * .33
    stones.setColorAt(placed++,tint.setRGB(v * 1.03, v, v * (.91 + random() * .14)))
  }
  stones.castShadow = stones.receiveShadow = true
  scene.add(stones)
  return {
    stoneGeometry, stoneMaterial,
    barkMap: needleTexture,
    setQuality(preset, maxAnisotropy) {
      groves.forEach((grove, species) => {
        grove.geometry = preset.density <= .5 ? crowns[species].simple : crowns[species].full
        grove.count = Math.round(grove.instanceMatrix.count * preset.density)
      })
      stones.count = Math.round(placed * preset.density)
      needleTexture.anisotropy = Math.min(maxAnisotropy, Math.max(2, preset.filtering))
      needleTexture.needsUpdate = true
    },
    dispose() {
      crowns.forEach(({ simple, full }) => { simple.dispose(); full.dispose() })
      // Cairns share stoneGeometry and the world's geometry registry disposes it.
      bedrock.dispose()
      needles.dispose()
      stoneMaterial.dispose()
      needleTexture.dispose()
    }
  }
}
