import * as THREE from 'three'
import { clamp, riverX } from './terrain.js'

// Water, its shore, and its stones all meet the actual rendered triangles.
export function terrainSampler(terrain) {
  const positions = terrain.attributes.position
  const { widthSegments: columns, heightSegments: rows } = terrain.parameters
  const stride = columns + 1
  const x0 = positions.getX(0), z0 = positions.getZ(0)
  const dx = (positions.getX(columns) - x0) / columns
  const dz = (positions.getZ(rows * stride) - z0) / rows
  return (x, z) => {
    const u = clamp((x - x0) / dx, 0, columns - .0001)
    const v = clamp((z - z0) / dz, 0, rows - .0001)
    const i = Math.floor(v) * stride + Math.floor(u)
    const fx = u % 1, fz = v % 1
    const right = positions.getY(i + 1), below = positions.getY(i + stride)
    if (fx + fz < 1) return (1 - fx - fz) * positions.getY(i) + fx * right + fz * below
    return (fx + fz - 1) * positions.getY(i + stride + 1) + (1 - fz) * right + (1 - fx) * below
  }
}

function makeWaterMaterial(time, conditions, detail, rippleMap) {
  const material = new THREE.MeshStandardMaterial({
    transparent: true, depthWrite: false, roughness: .19, metalness: 0,
  })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      flowSeconds: time, blueHour: conditions.dusk, hydraulicDetail: detail,
      streamMap: { value: rippleMap },
      skyAtlas: conditions.reflection.atlas,
      skyGain: conditions.reflection.gain,
      skyReady: conditions.reflection.ready,
    })
    shader.vertexShader = `
      attribute vec3 channel;
      attribute vec4 ridge;
      attribute float riffle;
      uniform float flowSeconds;
      varying float streamRiffle;
      varying vec3 streamPosition, streamChannel;
      varying vec4 streamRidge;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      streamRiffle = riffle;
      float speed = flowSeconds * 1.8;
      float agitation = max(riffle, channel.y) * smoothstep(.1,.4,channel.x);
      transformed.y += agitation * (.047*sin(position.z*2.7-speed+position.x*.4)
                                  + .021*sin(position.x*3.2+position.z-speed*1.2));
      streamPosition = transformed; streamChannel = channel; streamRidge = ridge;
    `)
    shader.fragmentShader = `
      varying vec3 streamPosition, streamChannel;
      varying vec4 streamRidge;
      uniform float flowSeconds, blueHour, hydraulicDetail;
      uniform sampler2D streamMap, skyAtlas;
      uniform vec3 skyGain;
      uniform float skyReady;
      varying float streamRiffle;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float depth = max(streamChannel.x, 0.);
      float wake = streamChannel.y;
      // Local coordinates follow the bend. A second scale breaks up travelling crests.
      float s = streamPosition.z;
      float center = -13. + 5.*sin(s*.038);
      float across = streamPosition.x-center;
      vec2 uv0 = vec2(across*.31 + s*.009, (s - flowSeconds*1.08)*.24);
      vec2 uv1 = mat2(.89,-.45,.45,.89)*vec2(across*.57, (s-flowSeconds*.81)*.52);
      vec3 pulse = texture2D(streamMap,uv0).rgb;
      vec3 eddy = texture2D(streamMap, uv1 + pulse.gr*.085).rgb;
      vec2 gradient = (pulse.rg-.5)*.58 + (eddy.gr-.5)*.23;
      if (hydraulicDetail > .5) {
        vec2 capillary = texture2D(streamMap, uv1*2.65 + vec2(flowSeconds*.035,0.)).rg-.5;
        gradient += capillary*.10;
      }
      // A bedrock ledge holds a broken standing wave; its small bubbles wash downstream.
      float chop = streamRiffle * (.64 + .36*sin(s*3.4 + across*1.3 + pulse.g*2.));
      float cascade = smoothstep(.19,.68,streamChannel.z) * smoothstep(.08,.5,depth);
      float aeration = clamp(wake*1.28 + chop + cascade*(.5 + .42*pulse.b), 0., 1.);
      float ribbons = smoothstep(.23,.64,pulse.b*.69 + eddy.b*.31);
      float foam = smoothstep(.19,.86,aeration) * (.26 + .74*ribbons);
      gradient *= .82 + aeration*1.9;
      gradient.y += chop * .16 * sin(s*3.4 + across*1.3);
      vec3 waterNormal = normalize(vec3(gradient.x,1.,gradient.y+streamChannel.z));
      vec3 eye = normalize(cameraPosition - streamPosition);
      float facing = clamp(dot(eye,waterNormal),0.,1.);
      float fresnel = .023+.92*pow(1.-facing,5.);
      float opticalDepth = depth/max(.29,facing);
      float sediment = (1.-exp(-opticalDepth*.68))*(1.-.60*cascade);
      // Glacial flour gives sunlit water a mineral green-blue body colour.
      // Shallow borders transmit the photographed gravel and submerged stones.
      diffuseColor.rgb = mix(vec3(.090,.232,.180),vec3(.030,.164,.163),sediment);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.74,.84,.81),foam);

      // Grazing angles reflect the valley; clear edge water exposes real bed geometry.
      diffuseColor.a = max(max(sediment*.92,fresnel),foam)*smoothstep(-.025,.09,streamChannel.x);
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(mat3(viewMatrix)*waterNormal);
    `).replace('#include <opaque_fragment>', `
      vec3 reflected = reflect(-eye,waterNormal);
      vec2 azimuth = normalize(reflected.xz + vec2(.00001));
      vec2 ridgePair = vec2(azimuth.x < 0. ? streamRidge.x : streamRidge.y,
                             azimuth.y < 0. ? streamRidge.z : streamRidge.w);
      float skyline = dot(ridgePair,azimuth*azimuth);
      float skyVisible = smoothstep(skyline-.075,skyline+.075,reflected.y/max(length(reflected.xz),.001));
      vec3 reflectedLand = mix(vec3(.043,.068,.051),vec3(.044,.049,.068),blueHour);
      vec3 reflectedSky = mix(vec3(.52,.69,.77),vec3(.26,.22,.31),blueHour);
      // The same photographic sky atlas is shared with the backdrop. The sampled
      // near ridge masks its reflection whenever the river lies below the wall.
      float altitude = asin(clamp(reflected.y,-1.,1.));
      float latitude = altitude + .20*smoothstep(.05,.85,reflected.z)*exp(-2.5*abs(altitude));
      vec2 skyUv = vec2(.5+atan(reflected.x,-reflected.z)/6.2831853,(latitude+.4712389)/2.0420352);
      vec3 reflectedPhoto = texture2D(skyAtlas,skyUv,1.25).rgb*skyGain;
      reflectedSky = mix(reflectedSky,reflectedPhoto,skyReady);
      vec3 reflection = mix(reflectedLand,reflectedSky,skyVisible);
      outgoingLight = mix(outgoingLight,reflection, fresnel*(1.-foam)) + totalSpecular*.13;
      #include <opaque_fragment>
    `)
  }
  return material
}

function cobbleGeometry(detailed) {
  const geometry = detailed ? new THREE.IcosahedronGeometry(1, 1) : new THREE.DodecahedronGeometry(1, 0)
  const position = geometry.attributes.position
  const colors = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const grain = Math.sin(x*8.2 + z*4.9)*Math.cos(y*8.9 - z*1.2)
    const erosion = .95 + grain*.085
    position.setXYZ(i, x*erosion, y*erosion, z*erosion)
    const patina = .79 + grain*.075 + .09*y
    colors.push(patina*.99,patina,patina*1.02)
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  return geometry
}

export function makeAlpineRiver(terrain, time, atmosphere, onTextureLoad) {
  const ground = terrainSampler(terrain)
  const group = new THREE.Group()
  const start = 114, end = -201, step = .5, columns = 16
  const rows = Math.round((start-end)/step)
  const sections = []
  for (let i=0; i<=rows; i++) {
    const z = start-i*step, x = riverX(z)
    // Smooth the longitudinal bed profile and prevent uphill pools at noisy vertices.
    let bed = 0, sum = 0
    for (let j=-8; j<=8; j++) {
      const weight = 9 - Math.abs(j), sample = z+j*.8
      bed += ground(riverX(sample),sample)*weight
      sum += weight
    }
    const head = THREE.MathUtils.smoothstep(z,end,end+10)
    const level = Math.max(i ? sections[i-1].level+.00045 : -Infinity,
      bed/sum + .84*head + .045*Math.sin(z*.19))
    const banks = [-1,1].map(side => {
      for (let w=.25; w<8; w+=.23) {
        if (ground(x+side*w,z) > level+.09) return w
      }
      return 8
    })
    sections.push({ x,z,level,banks })
  }

  let seed = 3741
  function random() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  const stones = [], obstacles = []
  for (let station=start-6; station>end+8; station-=4.8+random()*10) {
    const number = 2+Math.floor(random()*5), offset = random()*.96-.48
    for (let n=0; n<number; n++) {
      const z = station + (random()-.5)*4.5
      const {level} = sections[Math.round((start-z)/step)]
      const x = riverX(z) + offset*4 + (random()-.5)*2.5
      const bed = ground(x,z)
      const radius = Math.max(.22+random()**1.7*.69, n===0 ? Math.min(1.3, (level-bed+.11)/.95) : 0)
      const y = bed+radius*.29
      stones.push({x,z,y,radius,flatten:.66,tone:.51+random()*.35})
      // Only rocks large enough to disturb the surface leave a visible wake.
      if (y+radius*.66>level-.08) obstacles.push({x,z,radius})
    }
  }
  // Oblique cobble bars constrict the flow at several steep reaches. Their
  // partly submerged crests anchor both the standing waves and their broken tails.
  const bars = []
  for (const station of [-144,-102,-64,-39,-16,12,54]) {
    const side = random()<.5 ? 1 : -1
    const width = Math.min(...sections[Math.round((start-station)/step)].banks)
    bars.push({z:station,side,width})
    for (let n=0;n<7;n++) {
      const xOffset = side * width * (.98 - n*.21)
      const z = station + xOffset*side*.54 + random()*.45
      const x = riverX(z) + xOffset
      const bed = ground(x,z), level = sections[Math.round((start-z)/step)].level
      const radius = Math.min(1.4,Math.max(.18,(level-bed+.07+random()*.19)/.79))
      stones.push({x,z,y:bed+.23*radius,radius,flatten:.59,tone:.58+random()*.25})
      if (bed+.82*radius>level-.12) obstacles.push({x,z,radius})
    }
  }
  const boulderCount = stones.length
  for (let i=0; i<1250; i++) {
    const {x: center,z,banks,level} = sections[Math.floor(random()*rows)]
    const side = random()<.5 ? 0 : 1
    const spread = .42+random()*.76
    const x = center + (side===0 ? -1 : 1)*banks[side]*spread
    const radius = .07+random()**2*.24
    const y = ground(x,z)
    stones.push({x,z,y:y+.02,radius,flatten:.48+random()*.24,tone:(y<level?.52:.72)+random()*.24})
  }
  const lithology = ['#92918a','#8f8980','#66716f','#b0a997','#888786']
  const geometry = cobbleGeometry(true)
  const lowGeometry = cobbleGeometry(false)
  const stoneMaterial = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.73})
  const gravel = new THREE.InstancedMesh(geometry,stoneMaterial,stones.length)
  const pose = new THREE.Object3D(), tint = new THREE.Color()
  stones.forEach(({x,y,z,radius,flatten,tone},i) => {
    pose.position.set(x,y,z)
    pose.scale.set(radius*(1.05+random()*.42),radius*flatten,radius*(.81+random()*.32))
    pose.rotation.set(.08*(random()-.5),random()*Math.PI,.10*(random()-.5))
    pose.updateMatrix()
    gravel.setMatrixAt(i,pose.matrix)
    tint.set(lithology[Math.floor(random()*lithology.length)]).multiplyScalar(tone)
    gravel.setColorAt(i,tint)
  })
  gravel.receiveShadow = true
  group.add(gravel)

  const positions = [], indices = [], channels = [], horizons = [], riffles = []
  for (let i=0; i<=rows; i++) {
    const {x,z,level,banks} = sections[i]
    const bar = bars.find(bar => Math.abs(z-bar.z)<7)
    const nearby = obstacles.filter(stone => z>=stone.z-1.7 && z<=stone.z+4.7)
    const slope = Math.max(0,(sections[Math.min(rows,i+1)].level-sections[Math.max(0,i-1)].level)/(2*step))
    // Sample the real valley silhouette for reflections at this reach of the stream.
    const skyline = [[-1,0],[1,0],[0,-1],[0,1]].map(([dx,dz])=>{
      let angle = .005
      for (let d=7; d<164; d*=1.48) angle = Math.max(angle,(ground(x+dx*d,z+dz*d)-level)/d)
      return angle
    })
    for (let j=0; j<=columns; j++) {
      const fraction = (2*j/columns)-1
      const xx = x + fraction*banks[fraction<0 ? 0 : 1]
      const depth = level-ground(xx,z)
      let wake = 0
      for (const stone of nearby) {
        const along = z-stone.z, lateral = Math.abs(xx-stone.x)
        const scaled = along/stone.radius
        const collar = Math.abs(Math.hypot(xx-stone.x,along*1.2)-stone.radius*1.08)
        const rim = Math.exp(-collar*collar/(.16+stone.radius*.23)**2)
        const spread = stone.radius*.62+Math.max(0,along)*.20
        const tail = scaled>0 ? Math.exp(-scaled*.44-(lateral-spread)**2/(stone.radius*.43+.22)**2) : 0
        wake = Math.max(wake,rim*.86,tail)
      }
      positions.push(xx,level,z)
      channels.push(depth,wake,slope)
      horizons.push(...skyline)
      let riffle = 0
      if (bar) {
        const across = (xx-x)*bar.side
        const downstream = z - bar.z - across*.54
        const barExtent = THREE.MathUtils.smoothstep(across/bar.width,-.65,-.20)
        const breaking = Math.exp(-((downstream-.48)**2)/.52)
        const tail = downstream>0 ? .43*Math.exp(-downstream*.62) : 0
        riffle = (breaking+tail)*barExtent*THREE.MathUtils.smoothstep(depth,.05,.38)
      }
      riffles.push(Math.min(1,riffle))
      if (i<rows && j<columns) {
        const a = i*(columns+1)+j, b = a+columns+1
        indices.push(a,a+1,b,b,a+1,b+1)
      }
    }
  }
  const channel = new THREE.BufferGeometry()
  channel.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  channel.setAttribute('channel',new THREE.Float32BufferAttribute(channels,3))
  channel.setAttribute('riffle',new THREE.Float32BufferAttribute(riffles,1))
  channel.setAttribute('ridge',new THREE.Float32BufferAttribute(horizons,4))
  channel.setIndex(indices)
  channel.computeVertexNormals()

  const ripples = new THREE.TextureLoader().load('/stream-ripples.webp',onTextureLoad)
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping
  const detail = {value:0}
  const water = makeWaterMaterial(time,atmosphere,detail,ripples)
  const surface = new THREE.Mesh(channel,water)
  surface.receiveShadow = true
  group.add(surface)
  return {
    group,
    setQuality(id, filtering) {
      detail.value = id==='low' ? 0 : 1
      gravel.geometry = id==='low' ? lowGeometry : geometry
      gravel.count = boulderCount + (id==='ultra' ? 1250 : id==='high' ? 900 : 490)
      if (ripples.anisotropy !== filtering) {
        ripples.anisotropy = filtering
        ripples.needsUpdate = true
      }
    },
    dispose() {
      geometry.dispose()
      lowGeometry.dispose()
      stoneMaterial.dispose()
      channel.dispose()
      water.dispose()
      ripples.dispose()
    },
  }
}
