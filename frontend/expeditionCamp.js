import * as THREE from 'three'
import { elevation, pathX } from './terrain.js'

// Cut the fly into panels that sag between three arched pole sleeves. The
// asymmetric vestibule is tied open so the inner tent is visible from the trail.
const hoops = [
  { z: -1.33, width: .96, height: 1.16 },
  { z: -.48, width: 1.17, height: 1.54 },
  { z: .84, width: 1.20, height: 1.47 },
]
const mix = THREE.MathUtils.lerp
const v3 = (x, y, z) => new THREE.Vector3(x, y, z)

function batch() {
  return { vertices: [], indices: [], colors: [], uvs: [], light: [] }
}

function panel(batch, point, columns, rows, tint, lamp = false) {
  const first = batch.vertices.length / 3
  const color = new THREE.Color(tint)
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const u = col / columns, v = row / rows, sample = point(u, v)
      batch.vertices.push(sample.x, sample.y, sample.z)
      batch.colors.push(color.r, color.g, color.b)
      batch.uvs.push(u, v)
      batch.light.push(lamp * (.22 + .78 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)))
      if (col < columns && row < rows) {
        const i = first + row * (columns + 1) + col
        batch.indices.push(i, i + columns + 1, i + 1, i + 1, i + columns + 1, i + columns + 2)
      }
    }
  }
}

function toMesh(batch, material) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(batch.vertices, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uvs, 2))
  g.setAttribute('tentLight', new THREE.Float32BufferAttribute(batch.light, 1))
  g.setIndex(batch.indices)
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g, material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

function frame(x, z, yaw, scale) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const ground = (u, v) => elevation(x + scale * (c * u + s * v), z + scale * (-s * u + c * v))
  const base = ground(0, 0)
  return (u, h, v) => {
    const xx = x + scale * (c * u + s * v), zz = z + scale * (-s * u + c * v)
    // A pitched roof stays taut across uneven ground. Only the skirt and
    // stake positions follow the local earth all the way to contact.
    const stretch = 1 - THREE.MathUtils.smoothstep(h, .05, 1.30)
    return v3(xx, mix(base, ground(u, v), stretch) + h * scale, zz)
  }
}

const sleeves = '#565145', cord = '#c7a574', alloy = '#8a908e'

export function makeExpeditionCamp(dusk) {
  const fly = batch(), lining = batch()
  const hardware = []
  const group = new THREE.Group()
  group.name = 'Expedition tents'
  const pose = new THREE.Object3D(), axis = new THREE.Vector3(), up = v3(0, 1, 0)

  function bar(a, b, radius, tint) {
    axis.subVectors(b, a)
    pose.position.copy(a).lerp(b, .5)
    pose.quaternion.setFromUnitVectors(up, axis.clone().normalize())
    pose.scale.set(radius, axis.length(), radius)
    pose.updateMatrix()
    hardware.push([pose.matrix.clone(), tint])
  }

  function tent(x, z, yaw, scale, palette, doorOpen = true) {
    const world = frame(x, z, yaw, scale)
    function arch(arc, section, offset = 0) {
      const theta = arc * Math.PI
      return v3(Math.cos(theta) * (section.width + offset),
        .035 + (section.height + offset) * Math.sin(theta) ** .86, section.z)
    }
    const worldPoint = p => world(p.x, p.y, p.z)
    // A slight catenary on the unsupported edges and narrow fabric folds
    // break up the specular highlight along each nylon panel.
    for (let h = 0; h < hoops.length - 1; h++) {
      for (let section = 0; section < 4; section++) {
        const tint = palette[section === 0 || section === 3 ? 1 : 0]
        panel(fly, (u, v) => {
          const a = (section + u) / 4
          const p = arch(a, hoops[h]).lerp(arch(a, hoops[h + 1]), v)
          const tension = Math.sin(v * Math.PI) * Math.sin(Math.PI * a)
          const crease = Math.sin((u * 2.3 + v) * Math.PI * 2) * .010 * Math.sin(u * Math.PI)
          p.y -= tension * (.095 + crease)
          p.x *= 1 - .036 * Math.sin(v * Math.PI)
          return worldPoint(p)
        }, 7, 8, tint, h === 1 && section === 1)
      }
    }

    const front = hoops[2], rear = hoops[0]
    for (const end of [-1, 1]) {
      const ring = end > 0 ? front : rear
      for (let section = 0; section < 4; section++) {
        if (end > 0 && doorOpen && section < 2) continue
        panel(fly, (u, v) => {
          const angle = (section + u) / 4
          const p = arch(angle, ring)
          p.x *= 1 - .83 * v
          p.y = .035 + (p.y - .035) * (1 - v ** .92)
          p.z += end * v * (end > 0 ? 1.07 : .76)
          p.y -= Math.sin(v * Math.PI) * .032 * Math.sin(angle * Math.PI)
          return worldPoint(p)
        }, 7, 6, palette[section % 3 ? 0 : 1])
      }
      const ringZ = ring.z - end * .045
      panel(lining, (u, v) => {
        const angle = u * Math.PI
        return world(Math.cos(angle) * ring.width * .95, .02 + v * Math.sin(angle) ** .86 * ring.height * .93, ringZ)
      }, 20, 4, end > 0 ? '#343c34' : '#3a3b30')
      if (end > 0 && doorOpen) {
        // The inner mesh door sits inside the fly, edged by a fabric sill and zip.
        const doorEdge = u => {
          const a = u * Math.PI
          return world(Math.cos(a) * .83, .14 + 1.02 * Math.sin(a) ** .80, ringZ + .018)
        }
        for (let k = 0; k < 18; k++) {
          bar(doorEdge(k / 18), doorEdge((k + 1) / 18), .015 * scale, '#b0a889')
        }
        panel(lining, (u, v) => world((u - .5) * 1.9, .045 + .12 * v, ringZ + .026), 5, 1, '#8f845b')
        // A clipped task light hangs under the fly. Only its diffuser glows at dusk.
        panel(fly, (u, v) => {
          const a = Math.PI * 2 * u, radius = .067 + .018 * Math.sin(Math.PI * v)
          return world(.18 + radius * Math.cos(a), 1.02 + .15 * v, 1.04 + radius * Math.sin(a))
        }, 10, 4, '#ddd0aa', 3.8)
        bar(world(.18,1.16,1.04),world(.18,1.20,1.04), .072*scale, sleeves)
        bar(world(.18,1.20,1.04),world(.18,1.45,.85), .009*scale, alloy)
        // A door rolled back along the arch leaves the inner door in shadow.
        for (let k = 0; k < 10; k++) {
          const arc = k / 20
          bar(worldPoint(arch(arc, ring, .030)), worldPoint(arch(arc + .05, ring, .030)),
            scale * (.036 + .024 * Math.sin(arc * 5)), k === 3 || k === 7 ? sleeves : palette[0])
        }
      }
      for (const side of [-1, 1]) {
        const zTip = ring.z + end * (end > 0 ? 1.07 : .76)
        bar(world(side * .16, .07, zTip), world(side * .34, .01, zTip + .36 * end), .009 * scale, cord)
        bar(world(side * .34, -.05, zTip + .36 * end), world(side * .38, .10, zTip + .32 * end), .016 * scale, alloy)
      }
    }

    for (const ring of hoops) {
      for (let k = 0; k < 20; k++) {
        bar(worldPoint(arch(k / 20, ring, .009)), worldPoint(arch((k + 1) / 20, ring, .009)), .021 * scale, sleeves)
      }
      for (const side of [-1, 1]) {
        const tie = arch(side > 0 ? .20 : .80, ring, .012)
        const stake = world(side * (ring.width + .82), .024, ring.z + .18 * side)
        bar(worldPoint(tie), stake, .008 * scale, cord)
        bar(stake, world(side * (ring.width + .87), .105, ring.z + .16 * side), .012 * scale, alloy)
      }
    }
    // A stiffened eyebrow holds the rain vent clear of the inner mesh.
    const vent = (u, v, hood) => {
      const a = .37 + .26 * u
      const zVent = .10 + .40 * v
      const p = arch(a, hoops[1]).lerp(arch(a, front), (zVent - hoops[1].z) / (front.z - hoops[1].z))
      p.y -= .063 * Math.sin(Math.PI * a)
      p.y += .025 + (hood ? .14 * v * Math.sin(Math.PI * u) : .013)
      return worldPoint(p)
    }
    panel(lining, (u, v) => vent(u, v, false), 8, 3, '#323e37')
    panel(fly, (u, v) => vent(u, v, true), 8, 3, palette[1])
    if (doorOpen) {
      // A loaded pack rests alongside the entrance, with a sleeping pad
      // strapped under the lid and two adjustable poles leaning against it.
      const packX = .97, packZ = 1.66
      const heights = [0, .12, .57, .77, .88], widths = [.15, .25, .26, .23, .14]
      panel(lining, (u, v) => {
        const row = Math.min(3, Math.floor(v * 4)), t = v * 4 - row
        const h = mix(heights[row], heights[row + 1], t)
        const w = mix(widths[row], widths[row + 1], t)
        const a = u * Math.PI * 2
        return world(packX + Math.cos(a) * w, h, packZ + Math.sin(a) * w * .76 - h * .12)
      }, 14, 4, '#626a51')
      bar(world(packX-.32,.80,packZ-.08),world(packX+.32,.80,packZ-.08),.111*scale,'#647777')
      for (const side of [-1,1]) {
        const px = packX + side * .17
        bar(world(px-.025,.80,packZ-.08),world(px+.025,.80,packZ-.08),.118*scale,'#454841')
        bar(world(px,.16,packZ+.16),world(px,.71,packZ+.09),.019*scale,'#393d36')
        const foot = u => world(packX+.34+side*.073 + u*(.23+side*.05), .01 + u*1.03, packZ+.12-u*.30)
        bar(foot(0),foot(.40),.010*scale,alloy)
        bar(foot(.40),foot(.86),.014*scale,'#536364')
        bar(foot(.86),foot(1),.024*scale,'#8b7150')
      }
    }
    // The dark waterproof bathtub skirt fits tightly below the orange fly.
    for (const side of [-1, 1]) {
      panel(lining, (u, v) => {
        const i = u <= .5 ? 0 : 1, along = u <= .5 ? 2 * u : 2 * u - 1
        const width = mix(hoops[i].width, hoops[i + 1].width, along)
        return world(side * width * (.993 + v * .018), -.085 + v * .23, mix(hoops[i].z, hoops[i + 1].z, along))
      }, 16, 1, '#484939')
    }
  }

  tent(pathX(13) + 6, 13, -.43, 1.30, ['#bb7844', '#9d653e'])
  tent(pathX(5) + 9, 5, .47, 1.11, ['#838363', '#6f7558'], false)
  tent(pathX(-83) - 5.8, -83, -.72, 1.17, ['#ad7049', '#935d42'])

  const flyMaterial = new THREE.MeshStandardMaterial({vertexColors: true, side: THREE.DoubleSide, roughness: .83})
  flyMaterial.onBeforeCompile = shader => {
    shader.uniforms.tentDusk = dusk
    shader.vertexShader = 'attribute float tentLight; varying vec2 flyCoord; varying float lampGlow;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nflyCoord = uv; lampGlow = tentLight;')
    shader.fragmentShader = 'uniform float tentDusk; varying vec2 flyCoord; varying float lampGlow;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
        vec2 seamDist = min(flyCoord, 1. - flyCoord);
        float seam = 1. - smoothstep(.0, .016 + fwidth(flyCoord.x), min(seamDist.x, seamDist.y));
        vec2 yarn = flyCoord * vec2(122., 146.);
        float weave = sin(yarn.x*6.283) * sin(yarn.y*6.283);
        float visible = 1. - smoothstep(.14,.49,max(fwidth(yarn.x),fwidth(yarn.y)));
        diffuseColor.rgb *= 1. - .18 * seam + .032 * weave * visible;`).replace(
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.36,.13,.031) * lampGlow * tentDusk;')
  }
  group.add(toMesh(fly, flyMaterial), toMesh(lining, new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .93,
  })))
  const fittings = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6),
    new THREE.MeshStandardMaterial({roughness: .72, metalness: .16}), hardware.length)
  const color = new THREE.Color()
  hardware.forEach(([matrix, tint], i) => {
    fittings.setMatrixAt(i, matrix)
    fittings.setColorAt(i, color.set(tint))
  })
  fittings.castShadow = fittings.receiveShadow = true
  group.add(fittings)
  return group
}
