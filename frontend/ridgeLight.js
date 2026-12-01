import * as THREE from 'three'

// Sample the skyline seen from each patch of terrain. Camera-local shadow maps
// handle nearby trees and tents; these bearings cover the distant massif too.
export function addRidgeLight(geometry, material, direction) {
  const vertices = geometry.attributes.position
  const { widthSegments, heightSegments, width, height } = geometry.parameters
  const stride = widthSegments + 1
  const stepX = width / widthSegments, stepZ = height / heightSegments
  const packed = new Uint8Array(vertices.count * 4)
  const field = new Float32Array(vertices.count)
  for (let i = 0; i < field.length; i++) field[i] = vertices.getY(i)
  const bearings = [-Math.PI / 4, 0, Math.PI / 4, Math.PI / 2]
  for (const [index, bearing] of bearings.entries()) {
    const offsets = [7, 11, 17, 25, 37, 53, 74, 99, 130, 166].map(range => ({
      x: Math.round(Math.cos(bearing) * range / stepX),
      z: Math.round(Math.sin(bearing) * range / stepZ),
      range,
    }))
    for (let row = 0; row <= heightSegments; row++) {
      for (let col = 0; col <= widthSegments; col++) {
        const i = row * stride + col
        let horizon = 0
        for (const offset of offsets) {
          const c = col + offset.x, r = row + offset.z
          if (c < 0 || c > widthSegments || r < 0 || r > heightSegments) break
          horizon = Math.max(horizon, (field[r * stride + c] - field[i]) / offset.range)
        }
        packed[i * 4 + index] = Math.round(255 * Math.atan(horizon) / (Math.PI / 2))
      }
    }
  }
  geometry.setAttribute('ridgeAngles', new THREE.BufferAttribute(packed, 4, true))

  const installSurface = material.onBeforeCompile.bind(material)
  const directional = 'getDirectionalLightInfo( directionalLight, directLight );'
  const lights = THREE.ShaderChunk.lights_fragment_begin.replace(directional, directional + `
    #if UNROLLED_LOOP_INDEX == 0
      directLight.color *= ridgeVisibility;
    #endif`)
  material.onBeforeCompile = shader => {
    installSurface(shader)
    shader.uniforms.ridgeSun = {value: direction}
    shader.vertexShader = 'attribute vec4 ridgeAngles; uniform vec3 ridgeSun; varying float ridgeVisibility;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float sector = clamp(atan(ridgeSun.z,ridgeSun.x)*1.27323954+1.,0.,3.);
        int first = min(int(sector),2);
        float horizon = mix(ridgeAngles[first],ridgeAngles[first+1],sector-float(first))*1.57079633;
        float clearance = asin(clamp(ridgeSun.y,-1.,1.))-horizon;
        ridgeVisibility = mix(.24,1.,smoothstep(-.07,.06,clearance));
      `)
    shader.fragmentShader = 'varying float ridgeVisibility;\n' +
      shader.fragmentShader.replace('#include <lights_fragment_begin>',lights)
  }
}
