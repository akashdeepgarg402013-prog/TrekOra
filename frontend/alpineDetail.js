import * as THREE from 'three'
import { pathX, riverX } from './terrain.js'

const tau = 2 * Math.PI
const point = (x, y, z) => new THREE.Vector3(x, y, z)

function meshBuilder(withWoodUVs = false) {
  const positions = [], colors = [], indices = [], uvs = []
  return {
    vertex(p, color, u = 0, v = 0) {
      positions.push(p.x, p.y, p.z)
      colors.push(color.r, color.g, color.b)
      if (withWoodUVs) uvs.push(u, v)
      return positions.length / 3 - 1
    },
    triangle(a, b, c) { indices.push(a, b, c) },
    finish() {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      if (withWoodUVs) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    }
  }
}

// A tapered, split stem with lighter exposed wood on its broken tip.
function woodyStem(builder, start, end, rootRadius, tipRadius, sides, random, pale = false) {
  const axis = end.clone().sub(start).normalize()
  const side = point(0, 1, 0).cross(axis)
  if (side.lengthSq() < .001) side.set(1, 0, 0)
  side.normalize()
  const other = axis.clone().cross(side)
  const bark = new THREE.Color(pale ? '#877663' : '#73614b')
  const wood = new THREE.Color('#ada390')
  const rim = [], foot = []
  const length = end.distanceTo(start)
  for (let i = 0; i < sides; i++) {
    const a = i * tau / sides, ridge = .84 + random() * .22
    const radial = side.clone().multiplyScalar(Math.cos(a) * ridge).addScaledVector(other, Math.sin(a) * ridge)
    const tint = bark.clone().multiplyScalar(.64 + random() * .57)
    foot.push(builder.vertex(start.clone().addScaledVector(radial, rootRadius), tint,i/sides,0))
    rim.push(builder.vertex(end.clone().addScaledVector(radial, tipRadius).addScaledVector(axis,(random() - .5) * tipRadius), tint,i/sides,length))
  }
  const core = builder.vertex(end, wood)
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    builder.triangle(foot[i], foot[j], rim[i])
    builder.triangle(rim[i], foot[j], rim[j])
    builder.triangle(core, rim[i], rim[j])
  }
}

function sedgeGeometry(random) {
  const clump = meshBuilder()
  const root = new THREE.Color('#61522e'), olive = new THREE.Color('#92924d')
  for (let i = 0; i < 15; i++) {
    const a = random() * tau, x = Math.cos(a), z = Math.sin(a)
    const radius = random() * .18, reach = .20 + random() * .30
    const height = .26 + random() * .33, width = .021 + random() * .016
    const straw = new THREE.Color(random() < .40 ? '#c9ab77' : '#a4a366')
    const blade = (out, y, sideways) => point(x * out - z * sideways, y, z * out + x * sideways)
    const base = clump.vertex(blade(radius,-.035,0), root)
    const left = clump.vertex(blade(radius + reach * .40,height * .78,-width), olive)
    const right = clump.vertex(blade(radius + reach * .40,height * .78,width), olive)
    const tip = clump.vertex(blade(radius + reach,height * (.42 + random() * .52),.01), straw)
    clump.triangle(base,left,right)
    clump.triangle(left,tip,right)
  }
  return clump.finish()
}

// Bent woody shoots carry alternate leaves. Their silvery ends catch the sun
// on gravel banks and retain a broken outline against the darker conifers.
function willowGeometry(random) {
  const shrub = meshBuilder()
  const leafBase = new THREE.Color('#535d37')
  const mids = ['#7a864e','#78844b','#8a9256','#728248'].map(c => new THREE.Color(c))
  const tipColor = new THREE.Color('#adb184')
  for (let shoot = 0; shoot < 14; shoot++) {
    const a = shoot * 2.4 + random() * .7, h = .48 + random() * .69
    const reach = .22 + random() * .68
    const end = point(Math.cos(a) * reach, h, Math.sin(a) * reach)
    const root = point(end.x * .08, -.07, end.z * .08)
    woodyStem(shrub,root,end,.026,.006,3,random)
    for (let i = 0; i < 8; i++) {
      const t = .24 + i * .095
      const bud = root.clone().lerp(end,t)
      const heading = a + (i % 2 ? 1 : -1) * (.76 + random() * .53)
      const dx = Math.cos(heading), dz = Math.sin(heading)
      const length = .19 + random() * .18, width = length * (.18 + .11 * random())
      const middle = bud.clone().add(point(dx * length * .48, length * .30, dz * length * .48))
      const begin = shrub.vertex(bud,leafBase)
      const left = shrub.vertex(middle.clone().add(point(-dz*width,.015,dx*width)),mids[i % 4])
      const right = shrub.vertex(middle.clone().add(point(dz*width,-.018,-dx*width)),mids[(i+1) % 4])
      const tip = shrub.vertex(bud.clone().add(point(dx*length,length*.52,dz*length)),tipColor)
      shrub.triangle(begin,left,right)
      shrub.triangle(left,tip,right)
    }
  }
  return shrub.finish()
}

function clearGround(x, z, trailMargin) {
  return Math.abs(x - pathX(z)) > trailMargin && Math.abs(x - riverX(z)) > 5.3 &&
    Math.hypot(x-pathX(13)-6,z-13) > 3.7 && Math.hypot(x-pathX(5)-9,z-5) > 3 &&
    Math.hypot(x-pathX(-83)+5.8,z+83) > 3.4
}

function windthrowGeometry(random, groundAt) {
  const wood = meshBuilder(true)
  for (let i = 0; i < 18; i++) {
    const z = 30 - i * 10 + random() * 3
    const x = pathX(z) + (i % 2 ? -1 : 1) * (2.9 + random() * 6)
    const a = random() * tau, span = 1.8 + random() * 2.3
    const x2 = x + Math.cos(a) * span, z2 = z + Math.sin(a) * span
    if (!clearGround(x,z,2.3) || !clearGround(x2,z2,2.3) ||
        (x-pathX(z)) * (x2-pathX(z2)) < 0) continue
    const radius = .12 + random() * .14
    const foot = point(x,groundAt(x,z) + radius * .52,z)
    const tip = point(x2,groundAt(x2,z2) + radius * .42,z2)
    woodyStem(wood,foot,tip,radius,radius*.47,10,random,true)
    // Branches that snapped when the tree fell remain as irregular stubs.
    for (let j = 0; j < 4; j++) {
      const base = foot.clone().lerp(tip,.15 + j * .20)
      const side = j % 2 ? -1 : 1
      const end = base.clone().add(point(-Math.sin(a)*side*.38,.24+random()*.31,Math.cos(a)*side*.38))
      woodyStem(wood,base,end,.073,.037,5,random)
    }
  }
  return wood.finish()
}

export function makeUnderstory(random, barkMap, groundAt) {
  const group = new THREE.Group()
  const transform = new THREE.Object3D(), tint = new THREE.Color()
  const leaves = new THREE.MeshLambertMaterial({ vertexColors:true, side:THREE.DoubleSide })
  // A spray contains many leaves facing different directions. The upward
  // component approximates diffuse skylight on both sides of the foliage.
  leaves.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      #include <normal_fragment_begin>
      normal = normalize(normal * faceDirection + mat3(viewMatrix) * vec3(0.,1.25,0.));
    `)
  }
  function plantPatch(geometry, capacity, isWillow) {
    const instances = new THREE.InstancedMesh(geometry, leaves, capacity)
    let i = 0
    while (i < capacity) {
      const centerZ = 50 - random() * (isWillow ? 214 : 237)
      const sign = random() < .5 ? -1 : 1
      const bank = random() < (isWillow ? .47 : .29)
      const centerX = bank ? riverX(centerZ) + sign * (5.7 + 7 * random()) :
        pathX(centerZ) + sign * (1.7 + 11 * random() ** 1.7)
      const patchSize = isWillow ? 2 + random() * 3 : 5 + random() * 8
      const sun = random()
      for (let j = 0; j < patchSize && i < capacity; j++) {
        const z = centerZ + (random()-.5)*6, x = centerX + (random()-.5)*5
        if (!clearGround(x,z,isWillow ? 2.1 : 1.25)) continue
        const y = groundAt(x,z)
        if (y > (isWillow ? 38 : 52)) continue
        const size = isWillow ? .65 + random() * .90 : .77 + random() * 1.36
        transform.position.set(x,y-.06,z)
        transform.scale.set(size * (1+random()*.3),size,size)
        transform.rotation.y = random() * tau
        transform.updateMatrix()
        instances.setMatrixAt(i,transform.matrix)
        tint.setRGB(.76+.31*sun,.77+.25*sun,.74+.20*sun).multiplyScalar(.80+random()*.32)
        instances.setColorAt(i++,tint)
      }
    }
    instances.receiveShadow = true
    group.add(instances)
    return instances
  }
  const sedges = plantPatch(sedgeGeometry(random),1640,false)
  const shrubs = plantPatch(willowGeometry(random),180,true)
  // Reuse the narrow trunk photograph already resident in the conifer atlas.
  const bark = new THREE.MeshLambertMaterial({vertexColors:true, map:barkMap})
  bark.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 barkUV = vec2(.009 + .036 * vMapUv.x, .03 + .94 * fract(vMapUv.y * .47));
      vec3 grain = texture2D(map,barkUV).rgb;
      diffuseColor.rgb *= clamp(grain * vec3(4.2,5.0,6.5),vec3(.38),vec3(1.60));
    `)
  }
  const logs = new THREE.Mesh(windthrowGeometry(random,groundAt),bark)
  logs.castShadow = logs.receiveShadow = true
  group.add(logs)
  const counts = {low:[540,56],high:[1080,116],ultra:[1640,180]}
  return {
    group,
    setQuality(id) { [sedges.count, shrubs.count] = counts[id] },
    dispose() {
      for (const plant of group.children) plant.geometry.dispose()
      leaves.dispose()
      bark.dispose()
    }
  }
}
