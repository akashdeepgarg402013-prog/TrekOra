import * as THREE from 'three'

// The sky and mountains are an already exposed photograph. Grade it in linear
// light without applying the renderer's scene tone mapping to the photo twice.
const stops = [
  { at: 0,   haze: '#b6bfca', direct: '#ffe0b8', ambient: '#d6e1ed', light: 3.05, fill: 1.30, direction: [.68,.44,-.54], gain: [1.06,.91,.83], afterglow: .05 },
  { at: .4,  haze: '#b6c6ce', direct: '#fff2db', ambient: '#cfdfef', light: 2.95, fill: 1.40, direction: [.66,.78,-.28], gain: [.95,.99,1.02], afterglow: 0 },
  { at: .76, haze: '#c1b8ae', direct: '#ffce9a', ambient: '#c7d6ed', light: 2.56, fill: 1.26, direction: [.73,.38,.51], gain: [1.02,.80,.71], afterglow: .06 },
  { at: 1,   haze: '#697992', direct: '#becde5', ambient: '#aebfda', light: .98, fill: 1.05, direction: [.31,.32,.86], gain: [.22,.30,.45], afterglow: .025 },
].map(stop => ({
  ...stop,
  haze: new THREE.Color(stop.haze),
  direct: new THREE.Color(stop.direct),
  ambient: new THREE.Color(stop.ambient),
  direction: new THREE.Vector3(...stop.direction).normalize(),
  gain: new THREE.Vector3(...stop.gain),
}))

const photos = {
  low: '/sky/khumbu-horizon-low.webp',
  high: '/sky/khumbu-horizon.webp',
}

export function makeValleySky(scene, sunlight, hemisphere, onLoad = () => {}) {
  const direction = new THREE.Vector3()
  const uniforms = {
    atlas: { value: null },
    photoReady: { value: 0 },
    gain: { value: new THREE.Vector3(1, 1, 1) },
    haze: { value: scene.fog.color },
    afterglow: { value: 0 },
    dusk: { value: 0 },
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms,
    vertexShader: `
      varying vec3 sightline;
      void main() {
        sightline = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 sightline;
      uniform sampler2D atlas;
      uniform vec3 gain, haze;
      uniform float photoReady, afterglow, dusk;

      void main() {
        vec3 d=normalize(sightline);
        float azimuth=atan(d.x,-d.z);
        float height=asin(clamp(d.y,-1.,1.));
        // The local atlas retains the full photographed sky and 27° below the horizon.
        // The returning view looks out over the modeled valley. Lift the
        // sampled latitude there so only the distant cloud deck meets its rim.
        float returnView=smoothstep(.05,.85,d.z);
        float skyLatitude=height+.20*returnView*exp(-2.5*abs(height));
        vec2 uv=vec2(.5+azimuth/6.2831853,(skyLatitude+.4712389)/2.0420352);
        vec3 photo=texture2D(atlas,uv).rgb;
        vec3 fallback=mix(haze,vec3(.19,.36,.55),smoothstep(0.,.9,d.y));
        vec3 sky=mix(fallback,photo,photoReady)*gain;
        float horizon=exp(-8.*abs(d.y-.09));
        sky+=vec3(1.,.48,.23)*afterglow*horizon;
        // Far land below eye level dissolves into the terrain fog at the lookout.
        sky=mix(haze,sky,smoothstep(-.075,.085,height));

        // A small crescent comes into view over the returning trail at twilight.
        vec3 moonDir=normalize(vec3(-.23,.225,1.));
        vec3 east=normalize(cross(vec3(0.,1.,0.),moonDir));
        vec2 disc=vec2(dot(d,east),dot(d,cross(moonDir,east)))/.0054;
        float aa=clamp(fwidth(disc.x),.03,.65);
        float crescent=(1.-smoothstep(1.-aa,1.+aa,length(disc)))*
          smoothstep(.91-aa,.91+aa,length(disc-vec2(-.38,.17)));
        float cloudVeil=1.-.72*smoothstep(.34,.73,dot(photo,vec3(.21,.72,.07)));
        sky+=vec3(.80,.81,.75)*crescent*step(.99,dot(d,moonDir))*cloudVeil*dusk;
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(515,40,24),material)
  sky.renderOrder = -10
  scene.add(sky)

  const loader = new THREE.TextureLoader()
  const loaded = new Map()
  const pending = new Set()
  let wanted = 'low'
  let disposed = false
  function usePhoto(key) {
    const texture = loaded.get(key)
    if (!texture) return
    uniforms.atlas.value = texture
    uniforms.photoReady.value = 1
    onLoad()
  }
  function requestPhoto(key) {
    if (loaded.has(key)) { usePhoto(key); return }
    if (pending.has(key)) return
    pending.add(key)
    loader.load(photos[key], texture => {
      pending.delete(key)
      if (disposed || (key === 'high' && wanted === 'low')) {
        texture.dispose()
        return
      }
      texture.colorSpace = THREE.SRGBColorSpace
      texture.wrapS = THREE.RepeatWrapping
      loaded.set(key, texture)
      if (key === wanted || !uniforms.photoReady.value) usePhoto(key)
    }, undefined, () => pending.delete(key))
  }
  requestPhoto('low')

  let previous = -1
  return {
    direction,
    dusk: uniforms.dusk,
    reflection: { atlas: uniforms.atlas, gain: uniforms.gain, ready: uniforms.photoReady },
    setQuality(id) {
      wanted = id === 'low' ? 'low' : 'high'
      requestPhoto(wanted)
      if (wanted === 'low' && loaded.has('low') && loaded.has('high')) {
        loaded.get('high').dispose()
        loaded.delete('high')
      }
    },
    update(progress, elapsed, camera) {
      sky.position.copy(camera.position)
      if (progress === previous) return
      previous = progress
      let index = 0
      while (index < stops.length - 2 && progress > stops[index + 1].at) index++
      const from = stops[index], to = stops[index + 1]
      const blend = THREE.MathUtils.smoothstep(progress, from.at, to.at)
      scene.fog.color.lerpColors(from.haze, to.haze, blend)
      sunlight.color.lerpColors(from.direct, to.direct, blend)
      hemisphere.color.lerpColors(from.ambient, to.ambient, blend)
      direction.lerpVectors(from.direction, to.direction, blend).normalize()
      uniforms.gain.value.lerpVectors(from.gain, to.gain, blend)
      uniforms.afterglow.value=THREE.MathUtils.lerp(from.afterglow,to.afterglow,blend)
      uniforms.dusk.value=THREE.MathUtils.smoothstep(progress,.79,1.)
      sunlight.intensity=THREE.MathUtils.lerp(from.light,to.light,blend)
      hemisphere.intensity=THREE.MathUtils.lerp(from.fill,to.fill,blend)
    },
    dispose() {
      disposed = true
      loaded.forEach(texture => texture.dispose())
      loaded.clear()
      sky.geometry.dispose()
      material.dispose()
    },
  }
}
