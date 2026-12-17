// Breacher hard surfaces in glTF rest space, millimetres. Bake into the two
// shared meshes once, so LOD, shield shells and ragdolls use the same armour.
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'

// Sample small flat patches in the existing team atlases (same UVs on both).
const paint = [1512, 728], joint = [984, 88], alloy = [1464, 24]

// Second UV set, separate from the team texture. Each tile has a 20 px gutter.
const panel = { shell: 0, series: 1, chest: 2, knee: 3, shin: 4, brow: 5, pack: 6, edge: 7 }

export function buildPlates(detailed) {
  const data = new VertexData()
  const uvs2 = [], colors = [], positions = [], normals = [], indices = [], uvs = [], matricesIndices = [], matricesWeights = []
  Object.assign(data, { uvs2, colors, positions, normals, indices, uvs, matricesIndices, matricesWeights })

  // A local frame for each stack of plates. X runs across the face, Y up.
  function stack(origin, outward, bones) {
    const n = new Vector3(...outward).normalize()
    const right = Vector3.Cross(Vector3.Up(), n).normalize()
    const up = Vector3.Cross(n, right)
    function point(x, y, z) {
      return new Vector3(...origin).addInPlace(right.scale(x)).addInPlace(up.scale(y)).addInPlace(n.scale(z)).scaleInPlace(0.001)
    }
    function face(vertices, tile, light = 1, mask = null, coords = null) {
      const start = positions.length / 3
      const [a,b,c] = vertices
      const normal = Vector3.Cross(b.subtract(a), c.subtract(a)).normalize()
      vertices.forEach((v,i) => {
        positions.push(v.x,v.y,v.z)
        colors.push(light,light,light,1)
        normals.push(normal.x,normal.y,normal.z)
        const angle = i*2*Math.PI/vertices.length
        uvs.push((tile[0]+4*Math.cos(angle))/2048,(tile[1]+4*Math.sin(angle))/2048)
        if (mask === null) uvs2.push(0, 0)
        else {
          const [u,v] = coords[i]
          uvs2.push(((mask%4)*256+20+216*u)/1024, (Math.floor(mask/4)*256+20+216*v)/512)
        }
        matricesIndices.push(bones[0],bones[1] ?? 0,0,0)
        const weight = bones[2] ?? 1
        matricesWeights.push(weight,1-weight,0,0)
        if (i >= 2) indices.push(start,start+i-1,start+i)
      })
    }
    return (tile,x,y,z,w,h,depth,cut,bevel,taper=0,mask=null) => {
      const coords = []
      const ring = (inset,offset) => {
        const a=w/2-inset, b=h/2-inset, c=cut-inset*0.5, low=a-taper
        return [[-low+c,-b],[low-c,-b],[low,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-low,-b+c]]
          .map(([u,v]) => {
            if (inset) coords.push([0.5+u/(2*a),0.5-v/(2*b)])
            return point(x+u,y+v,z+offset)
          })
      }
      const foot = ring(0,-depth), lip = ring(0,-bevel), top = ring(bevel,0)
      face(top,tile,1,mask,coords)
      face([...foot].reverse(),joint)
      for (let i=0;i<8;i++) {
        const j=(i+1)%8
        face([foot[i],foot[j],lip[j],lip[i]],tile === paint ? alloy : joint,0.62)
        face([lip[i],lip[j],top[j],top[i]],tile,tile === paint ? 1.42 : 1.15,
          tile === paint ? panel.edge : null, [[0,1],[1,1],[1,0],[0,0]])
      }
    }
  }

  const brow = stack([0,1714,149],[0,0.36,1],[17])
  brow(joint,0,-3,0,114,29,30,9,3)
  brow(paint,0,6,6,108,38,35,11,6,3,panel.brow)
  const chin = stack([0,1581,121],[0,-0.2,1],[17])
  chin(alloy,0,0,3,99,38,27,10,5,6)
  if (detailed) {
    brow(alloy,0,7,9,32,15,11,5,2,2)
    chin(joint,0,0,5,47,17,6,5,2)
  }
  for (const sign of [-1,1]) {
    const shoulder = sign > 0 ? 12 : 20
    const cap = stack([sign*315,1477,-29],[sign,0.52,0.13],[shoulder,shoulder+1,0.58])
    cap(joint,0,0,0,203,183,74,43,12,18)
    cap(paint,0,9,19,201,172,59,42,20,19,panel.shell)
    cap(alloy,0,-78,-4,153,42,47,12,6,5)
    if (detailed) {
      cap(joint,0,10,22,132,88,12,16,4,12)
      cap(paint,0,12,28,122,77,10,14,6,12,panel.series)
      for (const x of [-37,-25]) cap(alloy,x,13,30,7,40,5,2,1)
      for (const x of [-48,48]) cap(joint,x,-78,-1,22,11,5,4,2)
    }
    // The vambrace sits along the outside of the sloped forearm, clear of
    // the wrist seam and the elbow hinge. Both layers follow the same bone.
    const cuff = stack([sign*450,1114,-47],[sign,0.39,-0.06],[shoulder+2])
    cuff(joint,0,0,5,127,172,40,25,7,13)
    cuff(paint,0,3,16,118,158,36,23,12,14)
    if (detailed) {
      cuff(alloy,0,17,19,71,76,9,13,5,6)
      for (const y of [-2,17,36]) cuff(joint,0,y,21,48,9,6,3,1)
    }
    const chest = stack([sign*83,1448,145],[sign*0.42,0.42,1],[shoulder,10,0.55])
    chest(joint,0,0,10,166,140,58,24,7,14)
    chest(paint,0,7,23,156,119,54,21,11,14,panel.chest)
    if (detailed) {
      chest(alloy,0,28,25,107,19,9,6,3)
      chest(joint,0,28,27,90,10,5,3,1)
    }
    const temple = stack([sign*72,1707,126],[sign*0.54,0.29,1],[17])
    temple(joint,0,-5,1,72,29,32,9,3)
    temple(paint,0,4,6,74,36,34,11,6)
    const thigh = sign > 0 ? 1 : 5
    const knee = stack([sign*186,522,88],[0,-0.24,1],[thigh+1,thigh,0.65])
    knee(joint,0,0,9,148,151,60,32,8,11)
    knee(paint,0,6,23,137,128,42,28,15,11,panel.knee)
    const shin = stack([sign*208,353,24],[sign*0.05,-0.31,1],[thigh+1])
    shin(alloy,0,0,13,116,206,47,24,8,21)
    shin(paint,0,4,22,103,190,39,21,12,19,panel.shin)
    if (detailed) {
      knee(alloy,0,27,26,84,16,9,5,2)
      shin(joint,0,17,24,18,111,7,5,2,1)
    }
    const pack = stack([sign*96,1409,-167],[sign*0.25,0.14,-1],[10])
    pack(joint,0,0,21,148,254,68,32,9,6)
    pack(paint,0,16,37,134,210,54,28,16,7,panel.pack)
    if (detailed) {
      pack(alloy,0,17,40,84,120,12,14,5)
      for (let y=-21;y<64;y+=20) pack(joint,0,y,43,63,12,6,4,2)
    }
    const ear = stack([sign*115,1650,4],[sign,0,0.14],[17])
    ear(joint,0,0,6,104,106,34,26,8,10)
    ear(paint,0,3,14,95,96,25,22,8,9)
    if (detailed) {
      ear(alloy,0,4,17,63,61,10,12,4,5)
      for (const y of [-9,4,17]) ear(joint,0,y,19,39,7,6,2,1)
    }
  }
  return data
}

// Estimate creases from adjacent edges in rest space. Darken inside corners
// and lift exposed ridges. The tint stays fixed to the surface during animation.
function creaseTint({ positions, normals, indices }) {
  const count = positions.length / 3
  const bend = new Float32Array(count), samples = new Uint16Array(count)
  function edge(i,j) {
    const a = i*3, b = j*3
    const x = positions[b]-positions[a], y = positions[b+1]-positions[a+1], z = positions[b+2]-positions[a+2]
    const len = Math.sqrt(x*x+y*y+z*z)
    if (len < 0.0001) return
    bend[i] += (x*normals[a]+y*normals[a+1]+z*normals[a+2])/len
    bend[j] -= (x*normals[b]+y*normals[b+1]+z*normals[b+2])/len
    samples[i]++
    samples[j]++
  }
  for (let i=0;i<indices.length;i+=3) {
    const a=indices[i], b=indices[i+1], c=indices[i+2]
    edge(a,b)
    edge(b,c)
    edge(c,a)
  }
  const colors = new Float32Array(4*count)
  for (let i=0;i<count;i++) {
    const k = bend[i]/(samples[i] || 1)
    const light = Math.max(0.42,Math.min(1.22,0.94-k*(k>0 ? 2.1 : 0.87)))
    colors.fill(light,4*i,4*i+3)
    colors[4*i+3]=1
  }
  return colors
}

// Reshape the shared rest mesh, including the plates, before it is skinned.
// Fade out at the collar, belt and wrists so joint positions stay unchanged.
function ramp(t) {
  const k = Math.max(0, Math.min(1, t))
  return k*k*(3-2*k)
}

function shapeArmour({ positions }) {
  for (let i=0; i<positions.length; i+=3) {
    const x = positions[i], y = positions[i+1], z = positions[i+2]
    if (y <= 0.98 || y >= 1.58) continue
    const width = Math.abs(x)
    const torso = ramp((y-1.06)/0.29)*ramp((1.58-y)/0.085)
    const forearm = ramp((width-0.235)/0.06)*ramp((y-0.98)/0.08)*ramp((1.23-y)/0.08)
    const axis = 0.38 - (y-1.11)*0.46
    positions[i] += x*0.105*torso + Math.sign(x)*(width-axis)*0.16*forearm
    positions[i+2] += z*0.075*torso + (z+0.04)*0.16*forearm
  }
}

export function fitPlates(container) {
  for (const mesh of container.meshes) {
    if (!mesh.name.startsWith('soldier_lod')) continue
    const base = VertexData.ExtractFromMesh(mesh,true,true)
    base.colors = creaseTint(base)
    base.uvs2 = new Float32Array(base.uvs.length)
    base.merge(buildPlates(mesh.name === 'soldier_lod0'))
    shapeArmour(base)
    base.applyToMesh(mesh)
  }
}
