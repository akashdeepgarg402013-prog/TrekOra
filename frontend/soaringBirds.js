import * as THREE from 'three'

// Two lammergeiers gliding on the valley thermal. The long wedge tail and
// slotted primaries are recognizable in silhouette at trail distance.
export function makeSoaringBirds() {
  const vertices = []
  const triangle = (a,b,c) => vertices.push(...a,...b,...c)
  for (const side of [-1,1]) {
    const root = [0,0,0], wrist = [side*.75,.11,-.12], elbow = [side*.73,.09,.21]
    triangle(root,wrist,elbow)
    triangle(root,elbow,[0,0,.29])
    for (let i=0;i<5;i++) {
      const u=i/5, v=(i+1)/5
      triangle([wrist[0],.10,-.12+.33*u],
        [side*(1.42-.22*u),.19-.09*u,.01+.45*u],
        [elbow[0],.10,-.12+.33*v])
    }
    triangle([0,-.03,-.28],[side*.095,0,.15],[0,0,.73])
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  const plumage = new THREE.MeshBasicMaterial({color:'#443e37',side:THREE.DoubleSide})
  const birds = new THREE.InstancedMesh(shape,plumage,2)
  const pose = new THREE.Object3D()
  birds.frustumCulled = false
  function glide(time) {
    for (let i=0;i<2;i++) {
      const t = time*(i ? .075 : .091) + i*2.28
      pose.position.set(-8+Math.cos(t)*13,40+i*4+2*Math.sin(t*.87),-87+Math.sin(t)*18)
      pose.rotation.set(-.04,Math.atan2(13*Math.sin(t),-18*Math.cos(t)),-.28+.13*Math.sin(t))
      pose.scale.setScalar(i ? .86 : 1)
      pose.updateMatrix()
      birds.setMatrixAt(i,pose.matrix)
    }
    birds.instanceMatrix.needsUpdate = true
  }
  glide(0)
  return { birds, glide }
}
