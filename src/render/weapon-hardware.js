// First-person hardware. Batch the chamfered plates, slots and fasteners
// of each rigid assembly into one vertex-coloured mesh.
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { FP_LIGHT_MASK } from './models.js'
import { armSurface } from './arm-shield.js'
import { armEnergy } from './first-person-feel.js'
import { GUN_LOOKS } from './gun-looks.js'
import { INSTRUMENTS, counterState, actionTravel } from './weapon-detail.js'

const black = [0.018, 0.023, 0.032], steel = [0.19, 0.23, 0.27], slate = [0.064, 0.082, 0.107]
const bright = [0.39, 0.43, 0.46]

function mount(mesh, parent, material) {
  mesh.parent = parent
  mesh.material = material
  mesh.renderingGroupId = 1
  mesh.layerMask |= FP_LIGHT_MASK
  mesh.isPickable = false
  mesh.alwaysSelectAsActiveMesh = true
  return mesh
}

function assembly(name, parent, material, build) {
  const positions = [], indices = [], colors = []
  function face(points, colour) {
    const first = positions.length / 3
    for (const [x, y, z] of points) {
      positions.push(x / 1000, y / 1000, z / 1000)
      colors.push(...colour, 1)
    }
    for (let i = 2; i < points.length; i++) indices.push(first, first + i - 1, first + i)
  }
  build((x, y, z, width, height, depth, cut, colour, drop = 0) => {
    const w = width / 2, h = height / 2, c = cut
    const xy = [[-w+c,-h],[w-c,-h],[w,-h+c],[w,h-c],[w-c,h],[-w+c,h],[-w,h-c],[-w,-h+c]]
    const ring = dz => xy.map(([a,b]) => [x+a,y+b-(dz > 0 ? drop : 0),z+dz])
    const back = ring(-depth/2), front = ring(depth/2)
    face(back, colour)
    for (let i = 0; i < 8; i++) {
      const j = (i+1)%8
      face([back[i], front[i], front[j], back[j]], colour)
    }
    face(front.reverse(), colour)
  })
  const mesh = new Mesh(name, parent.getScene())
  const data = new VertexData()
  data.positions = positions
  data.indices = indices
  data.colors = colors
  data.normals = []
  VertexData.ComputeNormals(positions, indices, data.normals)
  data.applyToMesh(mesh)
  return mount(mesh, parent, material)
}

export function fitArmour(scene, limbs, team) {
  const enamel = team === 'blue' ? [0.13, 0.46, 0.88] : [0.84, 0.21, 0.12]
  const mat = new StandardMaterial('fp-satin', scene)
  mat.specularColor.set(0.23, 0.26, 0.3)
  mat.specularPower = 48
  // Give the rear-facing bevels a soft fill where the key is behind them.
  mat.emissiveColor.set(0.49, 0.54, 0.59)
  mat.metadata = { halo: 0 } // Fill light must stay out of the bloom pass.
  const cuffs = mat.clone('fp-cuffs')
  const gloves = mat.clone('fp-gloves')
  const wrist = armSurface(scene, limbs, cuffs, true)
  const hand = armSurface(scene, limbs, gloves, false)
  for (const [side, limb] of Object.entries(limbs)) {
    const sign = side === 'left' ? -1 : 1
    assembly('wrist-seal', limb.fore, cuffs, plate => {
      plate(0,0,-14,78,82,47,23,slate)
      for (const z of [-31,-23,-15,-7,1]) plate(0,0,z,82,86,5,24,steel)
      plate(0,0,-47,90,94,25,28,black)
      plate(0,0,-46,94,98,18,29,slate)
      for (const z of [-56,-36]) plate(0,0,z,95,99,2,29,steel)
      // Overlapping vambrace shells, with a dark flexible seam at the cuff.
      for (let i=0;i<3;i++) {
        const z = -78-i*40, w = 98+i*8
        plate(0,0,z,w,w+4,40,30,slate)
        plate(0,0,z+1,w+4,w+8,34,32,bright)
        plate(0,0,z+2,w+6,w+10,27,33,i === 0 ? steel : enamel)
        // Small exposed metal edges on the raised ridges.
        for (const x of [-1,1]) {
          plate(x*14,(w+10)/2,z-8+i*2,7+i*2,2,2,0.6,bright)
          plate(x*(w+6)/2,6-i*5,z-11,2,9+i*3,2,0.6,bright)
        }
        plate(0,(w+10)/2,z,27,4,18,2,slate)
        plate(0,(w+14)/2,z,16,2,4,1,bright)
      }
      plate(sign*44,0,-90,31,56,80,10,black)
      plate(sign*49,0,-90,29,48,71,9,slate)
      for (let i=0;i<3;i++) plate(sign*64,0,-72-i*10,4,34,4,1,steel)
    })
    assembly('glove-guard', limb.node, gloves, plate => {
      plate(sign*12,-3,0,11,61,46,5,slate)
      for (let i=0;i<3;i++) {
        const z = 16-i*16
        plate(sign*17,-3,z,9,57-i*4,14,4,steel)
        plate(sign*21,-3,z,4,43-i*4,10,2,slate)
      }
    })
  }
  let lit = false
  return {
    metal: mat,
    pulse(fx, reduced) {
      const active = !!(fx?.shield || fx?.broke || fx?.full)
      if (!active && !lit) return
      lit = active
      const gain = reduced ? 0.35 : 1
      wrist.pulse.power = gain * armEnergy(fx, true)
      hand.pulse.power = gain * armEnergy(fx, false)
    },
    dispose() {
      wrist.dispose()
      hand.dispose()
      cuffs.dispose()
      gloves.dispose()
      mat.dispose()
    }
  }
}

export class WeaponHardware {
  constructor(gun, code, metal) {
    this.code = code
    const fit = INSTRUMENTS[code]
    const w = fit.width
    const scene = gun.getScene()
    const bezel = fit.recessed ? gun : assembly('ammo-bezel', gun, metal, plate => {
      // A broad saddle beds into the stock. The rear glass stays centred
      // on the bore, leaving the sides of the receiver clear.
      if (fit.rail) {
        const shell = [0.37, 0.39, 0.42]
        plate(0,-12,31,w+13,38,62,8,steel,14)
        plate(0,-10,31,w+15,34,56,7,shell,14)
        plate(0,-4,30,w+10,w*0.69+13,60,7,shell,19)
        for (const x of [-1,1]) {
          plate(x*(w/2+8),-12,19,2,5,26,1,slate,6)
          plate(x*(w/2+8),-12,8,3,4,4,1,bright)
        }
      }
      plate(0,0,4,w+7,w*0.69+5,10,4,steel)
      plate(0,0,1,w+5,w*0.69+3,4,3,bright)
      plate(0,0,0,w+3,w*0.69,3,2,black)
    })
    if (!fit.recessed) {
      bezel.position.set(...fit.at).scaleInPlace(0.001)
      bezel.rotation.set(fit.pitch, fit.yaw, 0)
    }
    this.texture = new DynamicTexture('rounds', { width: 256, height: 160 }, scene, true)
    this.material = new StandardMaterial('ammo-glass', scene)
    this.material.disableLighting = true
    this.material.emissiveTexture = this.texture
    this.material.diffuseColor = Color3.Black()
    const screen = mount(CreatePlane('ammo-glass', { width: w/1000, height: w/1600 }, scene), bezel, this.material)
    this.screen = screen
    if (fit.recessed) screen.position.set(...fit.at).scaleInPlace(0.001)
    else screen.position.z = -0.002
    if (fit.rail) {
      const rail = assembly('action-rail', gun, metal, plate => {
        plate(0,0,0,13,22,108,4,slate)
        plate(-7,0,0,3,14,98,1,black)
        for (const z of [-48,48]) plate(-8,0,z,4,6,5,1.8,bright)
      })
      rail.position.set(...fit.rail).scaleInPlace(0.001)
      this.bolt = assembly('action-slide', rail, metal, plate => {
        plate(-9,0,0,6,12,49,2,steel)
        plate(-12,0,9,1,3,24,0.4,bright)
        plate(-13,0,-12,8,16,17,3,black)
        for (const z of [-17,-12,-7]) plate(-17,0,z,3,12,2,1,bright)
      })
    }
  }

  setSlideOffset(offset) {
    this.screen.position.z = INSTRUMENTS[this.code].at[2] / 1000 + offset
  }

  update(ammo, reload, age, dt) {
    if (this.bolt) this.bolt.position.z = 0.019 - 0.038 * actionTravel(this.code, age, ammo, reload, dt)
    if (this.painted && ammo === this.ammo) return
    this.painted = true
    this.ammo = ammo
    const { digits, low, bars } = counterState(this.code, ammo)
    const ctx = this.texture.getContext()
    // Tinted LCD under the sight. The coating is fixed, even as the
    // magazine changes, and the digits stay legible on a small mip level.
    if (!this.glass) {
      this.glass = ctx.createLinearGradient(0, 0, 48, 160)
      this.glass.addColorStop(0, '#26516a')
      this.glass.addColorStop(0.42, '#102834')
      this.glass.addColorStop(0.43, '#081721')
      this.glass.addColorStop(1, '#040a12')
    }
    ctx.fillStyle = this.glass
    ctx.fillRect(0, 0, 256, 160)
    const ink = low ? '#ff5635' : GUN_LOOKS[this.code].accent
    ctx.fillStyle = low ? '#ff7650' : this.code === 'smg' || this.code === 'sidearm' ? '#98ffe1' : '#ffe18b'
    ctx.textAlign = 'center'
    ctx.font = '700 158px Rajdhani, monospace'
    ctx.fillText(digits, 128, 119, 190)
    for (let i=0;i<8;i++) {
      ctx.fillStyle = i < bars ? ink : '#293742'
      ctx.fillRect(20+i*27, 132, 22, 11)
    }
    this.texture.update()
  }

  dispose() {
    this.material.dispose()
    this.texture.dispose()
  }
}
