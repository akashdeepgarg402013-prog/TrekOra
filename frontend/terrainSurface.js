import * as THREE from 'three'
import { elevation, terrainBounds } from './terrain.js'

export function createTerrainMeshGeometry() {
  const { west, east, north, south } = terrainBounds
  const grid = new THREE.PlaneGeometry(east - west, south - north, 228, 373)
  grid.rotateX(-Math.PI / 2)
  grid.translate((west + east) / 2, 0, (north + south) / 2)
  const vertices = grid.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, elevation(vertices.getX(i), vertices.getZ(i)))
  }
  grid.computeVertexNormals()
  addTerrainShelter(grid)
  return grid
}

// Measure how far the surrounding terrain rises above each vertex. Sampling the
// mesh itself keeps shaded gullies, exposed spurs and snow pockets in register.
function addTerrainShelter(geometry) {
  const points = geometry.attributes.position
  const columns = geometry.parameters.widthSegments + 1
  const rows = geometry.parameters.heightSegments + 1
  const stepX = geometry.parameters.width / (columns - 1)
  const stepZ = geometry.parameters.height / (rows - 1)
  const heights = new Float32Array(points.count)
  const shelter = new Float32Array(points.count)
  const curvature = new Float32Array(points.count)
  const normals = geometry.attributes.normal
  function sample(row, column) {
    const r = Math.max(0, Math.min(rows - 1, row))
    const c = Math.max(0, Math.min(columns - 1, column))
    return heights[r * columns + c]
  }
  const directions = [[1,0],[-1,0],[0,1],[0,-1]]
  const distances = [2, 6, 14]
  for (let i = 0; i < points.count; i++) heights[i] = points.getY(i)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const i = row * columns + column
      let enclosed = 0
      for (const [dx, dz] of directions) {
        let horizon = 0
        for (const reach of distances) {
          const x = Math.max(0, Math.min(columns - 1, column + dx * reach))
          const z = Math.max(0, Math.min(rows - 1, row + dz * reach))
          const distance = Math.abs(x - column) * stepX + Math.abs(z - row) * stepZ
          if (distance) horizon = Math.max(horizon, (heights[z * columns + x] - heights[i]) / distance)
        }
        enclosed += horizon / Math.sqrt(1 + horizon * horizon)
      }
      shelter[i] = enclosed * .25
      // Cross sections perpendicular to the fall line distinguish convex rock
      // noses from recessed chutes, even at an identical height and slope.
      const tx = -normals.getZ(i), tz = normals.getX(i)
      const length = Math.max(.001, Math.hypot(tx, tz))
      let bend = 0
      for (const reach of [3, 8]) {
        const dc = Math.round(reach * tx / length), dr = Math.round(reach * tz / length)
        bend += (sample(row + dr, column + dc) + sample(row - dr, column - dc)
          - 2 * heights[i]) / (reach * (stepX + stepZ) * .5)
      }
      curvature[i] = Math.max(-1, Math.min(1, bend * .5))
    }
  }
  geometry.setAttribute('crossCurvature', new THREE.BufferAttribute(curvature, 1))
  geometry.setAttribute('terrainShelter', new THREE.BufferAttribute(shelter, 1))
}

const vertexFields = `
  attribute float terrainShelter, crossCurvature;
  varying vec3 landPoint;
  varying vec3 landNormal;
  varying vec2 landShape;
`

const surfaceSampling = `
  varying vec3 landPoint;
  varying vec3 landNormal;
  varying vec2 landShape;
  uniform sampler2D meadowScan;
  uniform sampler2D screeScan;
  uniform sampler2D cliffScan;
  uniform sampler2D snowScan;
  uniform sampler2D strataScan;
  uniform sampler2D talusScan;
  #ifdef FINE_SURFACE
    uniform sampler2D turfScan;
  #endif

  float landHash(vec2 p) {
    vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y) * a.z);
  }

  float landNoise(vec2 p) {
    vec2 cell = floor(p), part = fract(p);
    vec2 w = part * part * (3. - 2. * part);
    return mix(mix(landHash(cell), landHash(cell + vec2(1.,0.)), w.x),
               mix(landHash(cell + vec2(0.,1.)), landHash(cell + vec2(1.,1.)), w.x), w.y);
  }

  // Project onto both cliff faces and ledges. Tilt the bedding so joints run
  // through the hillside even where the underlying mesh turns sharply.
  vec4 bedrock(vec3 p, vec3 weights) {
    vec2 faceX = vec2(p.z + .14 * p.y, p.y + .18 * p.z);
    vec2 faceZ = vec2(-p.x + .16 * p.y, p.y - .20 * p.x);
    return texture2D(cliffScan, faceX) * weights.x
         + texture2D(cliffScan, p.xz + vec2(.23,.5)) * weights.y
         + texture2D(cliffScan, faceZ + vec2(.53,.19)) * weights.z;
  }

  // Surface gradient in view space. World-unit displacement keeps textures
  // attached to the ground across changes in camera distance and inclination.
  vec3 scannedNormal(vec3 viewPoint, vec3 n, float height) {
    vec3 dx = dFdx(viewPoint);
    vec3 dy = dFdy(viewPoint);
    vec3 across = cross(dy, n), along = cross(n, dx);
    float det = dot(dx, across);
    vec3 gradient = sign(det) * (dFdx(height) * across + dFdy(height) * along);
    return normalize(max(abs(det), 1e-8) * n - gradient);
  }
`

const paintSurface = `
  #include <color_fragment>
  vec3 p = landPoint, n = normalize(landNormal);
  float altitude = p.y;
  float slope = 1. - clamp(n.y, 0., 1.);
  float basin = clamp(landShape.x, 0., 1.);
  vec2 xz = p.xz;
  float outcrop = landNoise(xz * .056 + vec2(3.7,1.2));
  float lichenPatch = landNoise(xz * .17 + vec2(.9,2.1));
  vec3 weights = pow(abs(n), vec3(3.));
  weights /= max(weights.x + weights.y + weights.z, .0001);

  vec4 meadow = texture2D(meadowScan, vec2(.086*p.x + .036*p.z, .086*p.z - .036*p.x));
  vec4 gravel = texture2D(screeScan, vec2(.34*p.x - .13*p.z, .34*p.z + .13*p.x));
  vec3 shifted = p + vec3(3.8*outcrop, 1.65*lichenPatch, 2.6*outcrop);
  vec4 cliff = bedrock(shifted * .066, weights);
  float dip = p.y + .22*p.x - .16*p.z + 6.*outcrop;
  float strike = .73*p.z + .61*p.x + 5.*lichenPatch;
  // Separate projections on the two cliff faces prevent the horizontal
  // strata from stretching into stripes when the wall turns toward the sun.
  vec2 uvSide = vec2(.053*p.z + .14*outcrop, dip*.078 + .18*lichenPatch);
  vec2 uvFront = vec2(-.046*p.x + .17*lichenPatch, dip*.071 - .26*outcrop);
  float sideBlend = weights.x / max(.0001, weights.x + weights.z);
  vec4 beds = mix(texture2D(strataScan,uvFront),texture2D(strataScan,uvSide),sideBlend);
  beds.rgb = max(vec3(.012), (beds.rgb-.16)*1.25 + .16);
  vec4 rubble = texture2D(talusScan, vec2(.072*p.x + .039*p.z,.072*p.z - .039*p.x));
  float geology = landNoise(vec2(strike*.028, dip*.044))*.66 + .34*outcrop;
  float bedded = (.10 + .65*smoothstep(.26,.74,geology)) * smoothstep(.03,.51,slope);
  cliff = mix(cliff, beds, bedded);
  vec4 firn = texture2D(snowScan, (p.xz + p.y * vec2(.32,-.31)) * .108);

  #ifdef FINE_SURFACE
    vec4 turf = texture2D(turfScan, vec2(.52*p.x + .15*p.z, .52*p.z - .15*p.x));
    meadow.rgb *= clamp(turf.rgb / vec3(.139,.159,.059), vec3(.55), vec3(1.65));
    meadow.a = mix(meadow.a, turf.a, .5);
    vec4 chips = bedrock(shifted * .31 + vec3(.51,.3,.14), weights);
    cliff.rgb *= clamp(pow(chips.rgb / vec3(.185), vec3(.28)), vec3(.69), vec3(1.29));
    cliff.a = mix(cliff.a, chips.a, .20);
  #endif

  float exposure = (outcrop-.5)*.35 + (lichenPatch-.5)*.18 + (meadow.a-.5)*.15;
  float exposed = slope + exposure + smoothstep(22.,76.,altitude)*.31;
  float loose = smoothstep(.13,.38,exposed);
  float ledge = smoothstep(.28,.58,exposed);
  vec3 earth = meadow.rgb * mix(vec3(.76,.85,.70), vec3(1.18,1.10,.90), outcrop);
  float chute = smoothstep(-.05,.38,landShape.y + (lichenPatch-.5)*.23);
  float spur = 1.-smoothstep(-.39,-.015,landShape.y + (outcrop-.5)*.17);
  // Avalanche tracks expose the cut faces high up and spread into talus on
  // gentler ground. The stone blocks are sampled at their own physical scale.
  float fan = smoothstep(.025,.26,basin) * (1.-smoothstep(.28,.61,slope));
  fan *= smoothstep(.28,.68,.46*outcrop + .26*lichenPatch + .43*chute);
  loose = max(loose,fan*.88);
  ledge *= 1.-.77*fan;
  vec3 talus = mix(gravel.rgb, rubble.rgb, .52+.41*fan);
  talus *= mix(vec3(.88,.90,.96),vec3(1.07,1.02,.92),outcrop);
  vec3 landColor = mix(mix(earth, talus, loose), cliff.rgb, ledge);
  float relief = mix(mix((meadow.a-.5)*.18, (mix(gravel.a,rubble.a,.72)-.5)*.47, loose), (cliff.a-.5)*1.35, ledge);

  // Wind scours exposed vertical ribs. Snow gathers preferentially on shelves
  // and sheltered channels; the scan breaks up the edge of each snow tongue.
  float snowline = 64. + 16.*(outcrop-.5) + 7.*(lichenPatch-.5) + 24.*slope - 9.*basin + 6.*n.x + 12.*spur - 18.*chute;
  float holdsSnow = smoothstep(.42,.76,n.y + (cliff.a-.5)*.55 + (lichenPatch-.5)*.23 + .19*chute - .25*spur);
  float snowDepth = altitude - snowline + (cliff.a-.5)*9.;
  float cover = smoothstep(-1.,6.,snowDepth) * holdsSnow;
  vec3 snowColor = firn.rgb * mix(vec3(.87,.91,.97), vec3(1.07,1.05,1.02), firn.a);
  landColor = mix(landColor, snowColor, cover);
  relief = mix(relief, (firn.a-.5)*.29, cover);

  float path = 9. + 6.*sin(p.z*.033) + 2.*sin(p.z*.077);
  float river = -13. + 5.*sin(p.z*.038);
  path += .24 * (landNoise(vec2(p.z*.51,8.4))-.5);
  float shoulder = .62 + .33*lichenPatch + .24*meadow.a;
  float ragged = .09 + gravel.a * .26;
  float footway = 1. - smoothstep(shoulder*.51, shoulder+ragged, abs(p.x-path));
  footway *= smoothstep(-192.,-176.,p.z) * (1.-smoothstep(65.,70.,p.z));
  float stream = abs(p.x-river);
  float channel = (1.-smoothstep(3.15 + .45*outcrop, 4.6 + .72*lichenPatch, stream));
  channel *= smoothstep(-200.,-192.,p.z) * (1.-smoothstep(94.,99.,p.z));
  float wet = channel * (1.-smoothstep(2.5, 4.18, stream));
  vec3 pebbles = gravel.rgb * mix(vec3(1.09,1.07,1.01), vec3(.53,.61,.62), wet);
  // Compacted soil occupies the centre line; coarse material accumulates
  // on its shoulders and occasionally breaks through the trampled tread.
  float shoulders = smoothstep(.09,shoulder,abs(p.x-path));
  float exposedStones = smoothstep(.51,.73,rubble.a + .12*(lichenPatch-.5));
  vec3 tread = mix(gravel.rgb*vec3(.84,.74,.61), rubble.rgb,
                   clamp(.25*shoulders+.65*exposedStones,0.,1.));
  pebbles = mix(pebbles,tread,footway);
  float deposit = max(footway, channel);
  landColor = mix(landColor, pebbles, deposit);
  relief = mix(relief, (gravel.a-.5)*.19, deposit);
  // Local horizon occlusion helps crevices retain depth even without shadows.
  float occlusion = 1. - .45 * max(0.,basin-.09);
  diffuseColor.rgb = landColor * occlusion;
`

export function makeTerrainSurface(redraw) {
  let disposed = false
  let filtering = 1
  const loader = new THREE.TextureLoader()
  const textures = new Set()
  const uniforms = {}
  const material = new THREE.MeshStandardMaterial({ roughness: .90 })

  function scan(uniformName, filename, fallbackColor, deferred = false) {
    const pixel = new THREE.DataTexture(new Uint8Array([...fallbackColor, 128]), 1, 1)
    pixel.colorSpace = THREE.SRGBColorSpace
    pixel.needsUpdate = true
    textures.add(pixel)
    uniforms[uniformName] = { value: pixel }
    const load = () => {
      const asset = loader.load('/surfaces/' + filename + '.webp', () => {
        if (disposed) return
        asset.anisotropy = filtering
        uniforms[uniformName].value = asset
        redraw()
      })
      asset.colorSpace = THREE.SRGBColorSpace
      asset.wrapS = asset.wrapT = THREE.RepeatWrapping
      asset.anisotropy = filtering
      textures.add(asset)
    }
    if (!deferred) load()
    return load
  }
  scan('cliffScan', 'bedrock', [119,120,119])
  scan('meadowScan', 'meadow', [92,99,65])
  scan('screeScan', 'scree', [132,123,108])
  scan('strataScan', 'strata', [124,122,117])
  scan('talusScan', 'talus', [124,125,114])
  scan('snowScan', 'snow', [211,217,221])
  let loadTurf = scan('turfScan', 'turf', [104,111,68], true)

  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = vertexFields + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      landPoint = position;
      landNormal = normal;
      landShape = vec2(terrainShelter, crossCurvature);
    `)
    shader.fragmentShader = surfaceSampling + shader.fragmentShader
      .replace('#include <color_fragment>', paintSurface)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(mix(.97,.80,cover), .45, wet);
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        normal = scannedNormal(-vViewPosition, normal, relief);
      `)
  }

  return {
    material,
    setQuality(detailed, anisotropy) {
      if (detailed && loadTurf) {
        loadTurf()
        loadTurf = null
      }
      if (Boolean(material.defines.FINE_SURFACE) !== detailed) {
        if (detailed) material.defines.FINE_SURFACE = 1
        else delete material.defines.FINE_SURFACE
        material.needsUpdate = true
      }
      if (anisotropy !== filtering) {
        filtering = anisotropy
        for (const texture of textures) {
          if (texture.isDataTexture) continue
          texture.anisotropy = filtering
          if (texture.image) texture.needsUpdate = true
        }
      }
    },
    dispose() {
      disposed = true
      textures.forEach(texture => texture.dispose())
      material.dispose()
    }
  }
}
