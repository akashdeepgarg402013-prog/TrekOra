import * as THREE from 'three'
import { terrainSampler } from './alpineRiver.js'

// A snowmelt tributary on the western side of the high valley. Its
// centreline descends the modeled contours to the main river below the treeline.
const course = [
  [-45,-202], [-43.8,-199], [-42.6,-196.5], [-40.5,-195.1], [-39,-192.8],
  [-37.3,-190.2], [-34.8,-188.7], [-33.6,-186.7], [-31.4,-184.7],
  [-28.3,-182], [-25.4,-180.8], [-22.9,-178.8], [-20,-178], [-17.7,-177],
  [-16.5,-175.4], [-15.7,-172.9], [-14.8,-171], [-14.4,-169.9],
]
const curve = new THREE.CatmullRomCurve3(course.map(([x,z]) => new THREE.Vector3(x,0,z)))
const smooth = THREE.MathUtils.smoothstep
const ledges = [8.6, 19.2, 25.4, 39.1]

export function makeHangingFalls(terrain, clock, dusk) {
  const ground = terrainSampler(terrain)
  const group = new THREE.Group()
  const position = [], waterData = [], indices = []
  const rockPositions = [], rockColor = [], rockIndices = []
  const run = curve.getLength()
  const count = Math.ceil(run * 4)
  const cross = 10
  let length = 0, oldY = ground(...course[0])

  for (let row = 0; row <= count; row++) {
    const t = row / count, s = t * run
    const p = curve.getPointAt(t), tangent = curve.getTangentAt(t)
    const crossX = tangent.z, crossZ = -tangent.x
    const height = ground(p.x, p.z)
    const grade = row ? Math.max(0, (oldY-height)*count/run) : .65
    if (row) length += Math.hypot(run/count, height-oldY)
    oldY = height
    // Thin meltwater threads spread over the rock lips and coalesce below.
    const mouth = smooth(t,0,.16)
    const width = (.27 + mouth*.61) * (1.+.16*Math.sin(s*.81)+.14*Math.sin(s*.34))
    for (let j = 0; j <= cross; j++) {
      const u = 2*j/cross-1
      const shelfOffset = u*.34 + .14*Math.sin(u*3.3)
      let lip = 0, shelf = 0
      for (const at of ledges) {
        const along = s - at + shelfOffset
        const upstream = smooth(along,-2.5,0)
        lip += .71*upstream*(1-smooth(along,0,.89))
        shelf += .62*upstream*(1-smooth(along,0,.36))
      }
      const x = p.x + crossX*u*width, z = p.z + crossZ*u*width
      position.push(x,ground(x,z)+.057+lip,z)
      waterData.push(u,length,Math.min(1,grade*.58+lip*.7),Math.min(mouth+.03,1))
      const rockWidth = width + .62+.31*Math.sin(s*.7+u)
      const rx = p.x + crossX*u*rockWidth, rz = p.z + crossZ*u*rockWidth
      const raised = shelf*(1-smooth(Math.abs(u),.65,1))
      rockPositions.push(rx,ground(rx,rz)-.065+raised,rz)
      const tint = .72 + .18*Math.sin(s*.96+u*1.6) + .09*Math.cos(s*.38-u*3)
      rockColor.push(tint*.19,tint*.20,tint*.19)
      if (row < count && j < cross) {
        const a = row*(cross+1)+j,b = a+cross+1
        indices.push(a,b,a+1,b,b+1,a+1)
        rockIndices.push(a,b,a+1,b,b+1,a+1)
      }
    }
  }
  function geometry(vertices,faces) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
    g.setIndex(faces)
    g.computeVertexNormals()
    return g
  }
  const stone = geometry(rockPositions,rockIndices)
  stone.setAttribute('color',new THREE.Float32BufferAttribute(rockColor,3))
  const rock = new THREE.Mesh(stone,new THREE.MeshStandardMaterial({
    vertexColors:true,roughness:.67,side:THREE.DoubleSide,
  }))
  rock.receiveShadow = true
  group.add(rock)
  const sheet = geometry(position,indices)
  sheet.setAttribute('chute', new THREE.Float32BufferAttribute(waterData,4))
  const water = new THREE.MeshStandardMaterial({
    transparent:true, side:THREE.DoubleSide, depthWrite:false, roughness:.31,
  })
  water.forceSinglePass = true
  water.onBeforeCompile = shader => {
    shader.uniforms.fallsTime = clock
    shader.vertexShader = 'attribute vec4 chute; varying vec4 fallData;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nfallData=chute;')
    shader.fragmentShader = `
      varying vec4 fallData;
      uniform float fallsTime;
      float fallHash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+12.77);
        return fract((q.x+q.y)*q.z);
      }
      float fallNoise(vec2 p) {
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(fallHash(i),fallHash(i+vec2(1.,0.)),f.x),
                   mix(fallHash(i+vec2(0.,1.)),fallHash(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float u=fallData.x, y=fallData.y;
      float staticNoise=fallNoise(vec2(u*2.,y*.63));
      float thread=fallNoise(vec2(u*5.+1.3*staticNoise,y*.41-fallsTime*1.65));
      float bubbles=fallNoise(vec2(u*8.+thread*.97,y*.95-fallsTime*3.65));
      float white=smoothstep(.40,.82,.49*thread+.24*bubbles+.30*fallData.z);
      float edge=1.-smoothstep(.60,.95,abs(u)+.22*staticNoise-.12*thread);
      diffuseColor.rgb=mix(vec3(.060,.145,.150),vec3(.77,.86,.86),white);
      diffuseColor.a=edge*fallData.w*(.24+.69*white);
    `)
  }
  const surface = new THREE.Mesh(sheet,water)
  surface.renderOrder = 1
  surface.receiveShadow = true
  group.add(surface)

  // Backlit droplets rise only where the sheet lands below a rock lip.
  // All four impact zones share one draw and the river's paused/resumed clock.
  const impacts = [], phases = []
  for (const at of ledges) {
    for (let i = 0; i < 12; i++) {
      const fraction = (at + .95 + .14*Math.sin(i*2.7))/run
      const p = curve.getPointAt(fraction), axis = curve.getTangentAt(fraction)
      const across = .64*Math.sin(i*8.1 + at)
      const x = p.x+axis.z*across, z = p.z-axis.x*across
      impacts.push(x,ground(x,z)+.12,z)
      phases.push(i/12,axis.x,axis.z)
    }
  }
  const drops = new THREE.BufferGeometry()
  drops.setAttribute('position',new THREE.Float32BufferAttribute(impacts,3))
  drops.setAttribute('burst',new THREE.Float32BufferAttribute(phases,3))
  const spray = new THREE.PointsMaterial({
    size:.41, color:'#d9e7e5', transparent:true, opacity:.23, depthWrite:false,
  })
  spray.onBeforeCompile = shader => {
    shader.uniforms.sprayTime = clock
    shader.uniforms.sprayDusk = dusk
    shader.vertexShader = 'attribute vec3 burst; varying float life; uniform float sprayTime;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        life=fract(sprayTime*.85+burst.x);
        transformed.xz+=burst.yz*life*.62;
        transformed.y+=1.8*life*(1.-life);
      `)
    shader.fragmentShader = 'varying float life; uniform float sprayDusk;\n'+
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float rim=1.-smoothstep(.08,.50,length(gl_PointCoord-vec2(.5)));
        diffuseColor.a*=rim*(1.-life)*smoothstep(0.,.18,life)*(1.-.5*sprayDusk);
      `)
  }
  const mist = new THREE.Points(drops,spray)
  mist.renderOrder = 2
  group.add(mist)
  return group
}
