// Breacher hard surfaces in glTF rest space, millimetres. Bake into the two
// shared meshes once, so LOD, shield shells and ragdolls use the same armour.
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'

// Sample small flat patches in the existing team atlases (same UVs on both).
const paint = [1512, 728], joint = [984, 88], alloy = [1464, 24]

// Second UV set, separate from the team texture. Each tile has a 20 px gutter.
const panel = { shell: 0, series: 1, chest: 2, knee: 3, shin: 4, pack: 6, edge: 7 }

export function buildPlates(detailed) {
  const data = new VertexData()
  const uvs2 = [], colors = [], positions = [], normals = [], indices = [], uvs = [], matricesIndices = [], matricesWeights = []
  Object.assign(data, { uvs2, colors, positions, normals, indices, uvs, matricesIndices, matricesWeights })

  // A local frame for each stack of plates. X runs across the face, Y up.
  function frame(origin, outward, bones) {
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
        // Reserve the left border for unmasked faces. Y flags exposed hardware.
        if (mask === null) uvs2.push(0, tile === alloy ? 1 : 0)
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
    return { point, face }
  }

  // A broad chamfer turns the shell into the limb. Keep the dark
  // backing buried so the edge reads as one plate in profile.
  function shell({ point, face }, outline, mask, shear = 0) {
    const ring = (scale, depth) => outline.map(([x,y]) => point(x*scale+shear*depth,y*scale,depth))
    let previous = ring(0.89,-49)
    face([...previous].reverse(),joint)
    function band(scale, depth, tile, light, wear = null) {
      const next = ring(scale,depth)
      for (let i=0;i<next.length;i++) {
        const j=(i+1)%next.length
        face([previous[i],previous[j],next[j],next[i]],tile,light,wear,[[0,1],[1,1],[1,0],[0,0]])
      }
      previous = next
    }
    // A dark gasket at the base separates overlapping plates. Keep the
    // team colour on the broad bevel and the bright wear at its lip.
    band(1,-24,joint,0.76)
    band(0.81,-5,paint,0.83)
    band(0.75,0,paint,1.12,panel.edge)
    const width = Math.max(...outline.map(([x]) => Math.abs(x)))
    const height = Math.max(...outline.map(([,y]) => Math.abs(y)))
    face(previous,paint,1,mask,outline.map(([x,y]) => [0.5+x/(2*width),0.5-y/(2*height)]))
  }

  function stack(origin, outward, bones) {
    const { point, face } = frame(origin, outward, bones)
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

  // Leave the flexible midsection visible between the chest and belt.
  const belt = stack([0,1047,174],[0,0,1],[0])
  belt(joint,0,0,8,109,63,32,12,5,4)
  if (detailed) belt(alloy,0,0,11,72,33,10,7,3,3)

  // Leave the original helmet shell and visor uninterrupted at both distances.
  for (const sign of [-1,1]) {
    const shoulder = sign > 0 ? 12 : 20
    // Paint the number directly on the shoulder. The whole cap follows
    // the same shoulder/arm blend through recoil and overhead poses.
    const cap = frame([sign*314,1499,-27],[sign,0.50,0.09],[shoulder,shoulder+1,0.58])
    shell(cap,[[-32,-74],[32,-74],[69,-42],[91,19],[67,63],[33,76],
      [-33,76],[-67,63],[-91,19],[-69,-42]],detailed ? panel.series : panel.shell)
    // The vambrace sits along the outside of the sloped forearm, clear of
    // the wrist seam and the elbow hinge.
    const cuff = frame([sign*451,1120,-48],[sign,0.39,-0.06],[shoulder+2])
    shell(cuff,[[-21,-76],[21,-76],[40,-56],[55,50],[31,79],[-31,79],[-55,50],[-40,-56]],panel.shell)
    // The elbow cup straddles the hinge, leaving the inner bend open.
    const elbow = stack([sign*344,1190,-124],[sign*0.44,-0.15,-1],[shoulder+1,shoulder+2,0.48])
    elbow(joint,0,0,6,85,89,32,22,9,7)
    // Sweep up from the sternum toward each arm. Mirror the profile
    // and reverse the winding. Shear the back toward the arm so the
    // inner walls clear the centre line all the way down to the suit.
    const chest = frame([sign*91,1446,168],[sign*0.38,0.56,1],[shoulder,10,0.36])
    const outline = [[-65,-80],[13,-74],[76,-43],[95,25],[72,72],[28,82],[-70,56],[-90,28],[-90,-53]]
    if (sign < 0) outline.reverse()
    shell(chest,outline.map(([x,y]) => [sign*x,y]),panel.chest,-sign*0.36)
    const thigh = sign > 0 ? 1 : 5
    // Keep the side skirts rigid on the thigh. Stop above the kneecap
    // and below the belt so neither end bridges a moving joint.
    const guard = frame([sign*238,761,80],[sign*0.81,-0.022,0.59],[thigh])
    shell(guard,[[-23,-100],[23,-100],[46,-68],[68,56],[44,105],
      [-44,105],[-68,56],[-46,-68]],panel.shin)

    // Keep the knee cap between the rotating thigh and shin. The greave
    // stays on the lower leg so its upper edge slides under the cap.
    const knee = frame([sign*188,536,109],[sign*0.09,-0.12,1],[thigh+1,thigh,0.57])
    shell(knee,[[-20,-60],[20,-60],[48,-28],[53,23],[34,57],
      [-34,57],[-53,23],[-48,-28]],panel.knee)
    const shin = frame([sign*218,345,33],[sign*0.11,-0.30,1],[thigh+1])
    shell(shin,[[-18,-108],[18,-108],[35,-78],[55,62],[38,98],
      [-38,98],[-55,62],[-35,-78]],panel.shin)

    // The two feet have different toe pivots. Follow the donor boot's
    // foot/toe weighting, with a softer bend near the ball of the foot.
    const foot = thigh+2, toe = foot+1
    const capBones = [foot,toe,sign > 0 ? 0.38 : 0.19]
    const toeCap = stack([sign*306,76,155],[sign*0.25,1.12,1],capBones)
    toeCap(joint,0,0,9,116,72,34,19,9,7)
    const ankle = stack([sign*303,160,-84],[sign,0.10,-0.15],[foot,thigh+1,0.52])
    ankle(joint,0,0,9,86,71,29,20,9,5)
    const pack = stack([sign*96,1409,-167],[sign*0.25,0.14,-1],[10])
    pack(paint,0,8,20,121,198,52,28,14,7,panel.pack)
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
// Fade out at the collar, wrists, knees and ankles to preserve the hinges.
function ramp(t) {
  const k = Math.max(0, Math.min(1, t))
  return k*k*(3-2*k)
}

function shapeArmour({ positions }) {
  for (let i=0; i<positions.length; i+=3) {
    const x = positions[i], y = positions[i+1], z = positions[i+2]
    if (y <= 0.20 || y >= 1.58) continue
    const width = Math.abs(x)
    // Each leg slopes out from the hip in the bind pose. Contract around
    // its own axis so the knee stays over the boot. Exclude the hands.
    if (y < 0.95) {
      if (width > 0.33) continue
      const calf = ramp((y-0.20)/0.14)*ramp((0.52-y)/0.11)
      const thigh = ramp((y-0.57)/0.11)*ramp((0.95-y)/0.13)
      const taper = 0.14*calf + 0.10*thigh
      const centre = Math.sign(x)*(0.30-0.20*y)
      positions[i] -= (x-centre)*taper*ramp(width/0.10)
      positions[i+2] -= (z+0.064*calf)*taper
      continue
    }
    const waist = ramp((y-0.95)/0.10)*ramp((1.32-y)/0.18)*(1-ramp((width-0.22)/0.05))
    const torso = ramp((y-1.06)/0.29)*ramp((1.58-y)/0.085)
    const forearm = ramp((width-0.235)/0.06)*ramp((y-0.98)/0.08)*ramp((1.23-y)/0.08)
    const axis = 0.38 - (y-1.11)*0.46
    positions[i] += x*(0.045*torso-0.084*waist) + Math.sign(x)*(width-axis)*0.075*forearm
    positions[i+2] += z*(0.035*torso-0.065*waist) + (z+0.04)*0.075*forearm
  }
}

export function fitPlates(container) {
  for (const mesh of container.meshes) {
    if (!mesh.name.startsWith('soldier_lod')) continue
    const base = VertexData.ExtractFromMesh(mesh,true,true)
    base.colors = creaseTint(base)
    // Negative UV2 distinguishes the original visor from dark plate seams.
    base.uvs2 = new Float32Array(base.uvs.length).fill(-1)
    base.merge(buildPlates(mesh.name === 'soldier_lod0'))
    shapeArmour(base)
    base.applyToMesh(mesh)
  }
}
