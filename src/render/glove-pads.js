// Bake articulated pads into each shared hand before instancing. The glove
// rig's local +Y follows the finger, and -Z faces away from the grip.
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'

export function fitFingerPads(hand) {
  const base = VertexData.ExtractFromMesh(hand, true, true)
  base.colors = new Float32Array(base.positions.length / 3 * 4).fill(1)
  const pads = new VertexData()
  Object.assign(pads, { positions: [], normals: [], colors: [], uvs: [], indices: [], matricesIndices: [], matricesWeights: [] })
  for (const bone of hand.skeleton.bones) {
    const match = /^f_(index|middle|ring|pinky)\.0([12])\.[LR]$/.exec(bone.name)
    if (!match) continue
    const small = match[1] === 'pinky', tip = match[2] === '2'
    const bind = bone.getAbsoluteInverseBindMatrix().clone().invert()
    // End short of the hinge. The smaller middle pad leaves the fingertip soft.
    const width = (small ? 14 : 18) - (tip ? 2 : 0)
    const length = tip ? (small ? 11 : 17) : (small ? 17 : 24)
    const height = (small ? 12 : 15) - (tip ? 2 : 0)
    function ring(inset, depth) {
      const x = width/2-inset, a = 1+inset, b = length-inset, c = 3-inset/2
      return [[-x+c,a],[x-c,a],[x,a+c],[x,b-c],[x-c,b],[-x+c,b],[-x,b-c],[-x,a+c]]
        .map(([u,v]) => Vector3.TransformCoordinates(new Vector3(u/1000,v/1000,-depth/1000),bind))
    }
    function face(points, light) {
      const start = pads.positions.length/3
      const [a,b,c] = points
      const n = Vector3.Cross(b.subtract(a),c.subtract(a)).normalize()
      for (const [i,p] of points.entries()) {
        pads.positions.push(p.x,p.y,p.z)
        pads.normals.push(n.x,n.y,n.z)
        pads.uvs.push(0,0)
        pads.colors.push(light,light,light,1)
        pads.matricesIndices.push(bone.getIndex(),0,0,0)
        pads.matricesWeights.push(1,0,0,0)
        if (i >= 2) pads.indices.push(start,start+i-1,start+i)
      }
    }
    const foot = ring(0,4), edge = ring(0,height-2), top = ring(2,height)
    for (let i=0;i<8;i++) {
      const j=(i+1)%8
      face([foot[j],foot[i],edge[i],edge[j]],0.24)
      face([edge[j],edge[i],top[i],top[j]],1.85)
    }
    face(top.reverse(),tip ? 0.65 : 0.94)
  }
  base.merge(pads)
  base.applyToMesh(hand)
}
