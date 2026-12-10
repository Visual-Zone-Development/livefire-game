// Live rockets in 3D, flying the way the host says (net.state.r), carried on between the host's frames
// at the rocket's speed so they don't stutter. Each is a finned gunmetal body with a hot core in its
// nozzle and a flame that flickers behind it, leaves a flame streak and a smoke trail that hangs in the
// air, and is heard as it flies (sound.loop('rocket'), set with `sound`): the roar starts when it appears
// and stops the moment it bursts or the match clears.
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Constants } from '@babylonjs/core/Engines/constants'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { TUNING } from '../core/tuning.js'
import { clamp01 } from '../core/math.js'

const TRAIL_EVERY = 0.03 // seconds between puffs of the trail
const TRAIL_EVERY_LIGHT = 0.08 // …with no GPU: fewer puffs
// The rocket's look (metres): body, the nose and the fins, and the flame's size and flicker.
const SHAPE = { length: 0.52, width: 0.1, nose: 0.16, fin: [0.006, 0.09, 0.12], flame: [0.15, 0.55], flicker: 0.25, core: 0.12 }
// Metres from the camera over which the flame and core grow in: a rocket leaves under a metre from its
// shooter's eye, where its glow would fill the screen.
const CLEAR = [1.5, 4]
const COLOURS = { body: '#3a3f45', nose: '#565c63', band: '#b89436', flame: [1, 0.55, 0.18], core: [1, 0.92, 0.7] }

export class RocketViews {
  #views = new Map() // id → { root, flame, core, seen, at: [x, y, z], d, puffT, roar }
  #mats = null

  constructor(scene, materials, effects) {
    this.scene = scene
    this.materials = materials
    this.effects = effects
    this.light = false // the light tier: a thinner trail
    this.sound = null // (pos) → a loop handle { move(pos), stop() }: the rocket's roar (game.js sets it)
  }

  /** Match the host's live rockets. t: the world's clock. */
  sync(live, t) {
    const seen = new Set()
    for (const [id, r] of Object.entries(live ?? {})) {
      seen.add(id)
      let v = this.#views.get(id)
      if (!v) {
        const at = [r.x, r.y, r.z]
        this.#views.set(id, (v = { ...this.#build(id), seen: t, at, d: r.d, puffT: 0, roar: this.sound?.(at) ?? null }))
      }
      if (r.x !== v.at[0] || r.y !== v.at[1] || r.z !== v.at[2]) {
        v.at = [r.x, r.y, r.z]
        v.seen = t
      }
      v.d = r.d
    }
    for (const [id, v] of this.#views) {
      if (seen.has(id)) continue
      this.#drop(v)
      this.#views.delete(id)
    }
  }

  /** Each frame: carry each rocket on from where the host last put it, flicker its flame, puff its trail. */
  update(dt, t) {
    const speed = TUNING.rocket.speed
    const every = this.light ? TRAIL_EVERY_LIGHT : TRAIL_EVERY
    for (const v of this.#views.values()) {
      const ahead = Math.min(t - v.seen, 0.15) * speed // never more than a short guess past the host
      const p = v.at.map((c, i) => c + v.d[i] * ahead)
      v.root.position.set(p[0], p[1], p[2])
      v.root.lookAt(new Vector3(p[0] + v.d[0], p[1] + v.d[1], p[2] + v.d[2]))
      const cam = this.scene.activeCamera?.globalPosition
      const seen = cam ? clamp01((Math.hypot(p[0] - cam.x, p[1] - cam.y, p[2] - cam.z) - CLEAR[0]) / (CLEAR[1] - CLEAR[0])) : 1
      const k = (1 + (Math.random() * 2 - 1) * SHAPE.flicker) * seen
      v.flame.scaling.set(Math.sqrt(k), k, Math.sqrt(k))
      v.flame.setEnabled(seen > 0)
      v.core.setEnabled(seen > 0)
      v.core.scaling.setAll(Math.max(seen, 0.01))
      v.roar?.move(p)
      v.puffT -= dt
      if (v.puffT <= 0) {
        v.puffT = every
        this.effects.trail([p[0] - v.d[0] * 0.45, p[1] - v.d[1] * 0.45, p[2] - v.d[2] * 0.45], v.d, 1)
      }
    }
  }

  clear() {
    for (const v of this.#views.values()) this.#drop(v)
    this.#views.clear()
  }

  #drop(v) {
    v.roar?.stop()
    v.root.dispose(false, false)
  }

  /** The flame's and the core's materials: additive glow, shared by every rocket. */
  #glow() {
    if (this.#mats) return this.#mats
    const make = (name, rgb) => {
      const m = new StandardMaterial(name, this.scene)
      m.disableLighting = true
      m.emissiveColor = new Color3(...rgb)
      m.alphaMode = Constants.ALPHA_ADD
      m.alpha = 0.9
      m.disableDepthWrite = true
      m.backFaceCulling = false
      return m
    }
    this.#mats = { flame: make('rocket-flame', COLOURS.flame), core: make('rocket-core', COLOURS.core) }
    return this.#mats
  }

  /** A rocket, along +z the way it flies: a body, a nose cone, a band, four fins and a nozzle, its core and flame. */
  #build(id) {
    const S = SHAPE
    const root = new TransformNode(`rocket-${id}`, this.scene)
    const along = (m, z) => {
      m.rotation.x = Math.PI / 2
      m.position.z = z
      return m
    }
    const body = along(CreateCylinder(`rb-${id}`, { height: S.length, diameter: S.width, tessellation: 10 }, this.scene), 0)
    const nose = along(CreateCylinder(`rn-${id}`, { height: S.nose, diameterTop: 0, diameterBottom: S.width, tessellation: 10 }, this.scene), S.length / 2 + S.nose / 2)
    const nozzle = along(CreateCylinder(`rz-${id}`, { height: 0.06, diameterTop: S.width * 0.8, diameterBottom: S.width * 0.95, tessellation: 10 }, this.scene), -S.length / 2 - 0.03)
    const band = along(CreateCylinder(`rd-${id}`, { height: 0.035, diameter: S.width * 1.04, tessellation: 10 }, this.scene), S.length / 2 - 0.06)
    const fins = []
    for (let i = 0; i < 4; i++) {
      const f = CreateBox(`rf-${id}-${i}`, { width: S.fin[0], height: S.fin[1], depth: S.fin[2] }, this.scene)
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      f.position.set(Math.cos(a) * (S.width / 2 + S.fin[1] / 2 - 0.01), Math.sin(a) * (S.width / 2 + S.fin[1] / 2 - 0.01), -S.length / 2 + S.fin[2] / 2)
      f.rotation.z = a - Math.PI / 2
      fins.push(f)
    }
    // three draws for the solid parts: the dark body and fins, the lighter nose and nozzle, the band
    const dark = Mesh.MergeMeshes([body, ...fins], true)
    const light = Mesh.MergeMeshes([nose, nozzle], true)
    dark.material = this.materials.get('rocket', { colour: COLOURS.body })
    light.material = this.materials.get('rocket-nose', { colour: COLOURS.nose })
    band.material = this.materials.get('rocket-band', { colour: COLOURS.band, emissive: 0.15 })
    const solid = [dark, light, band]
    for (const m of solid) m.parent = root
    const glow = this.#glow()
    const core = CreateSphere(`rc-${id}`, { diameter: S.core, segments: 6 }, this.scene)
    core.position.z = -S.length / 2 - 0.06
    core.material = glow.core
    core.parent = root
    // the flame: a cone pointing back out of the nozzle, its base at the nozzle so it stretches backward
    const flame = new TransformNode(`rfl-${id}`, this.scene)
    flame.parent = root
    flame.position.z = -S.length / 2 - 0.06
    flame.rotation.x = -Math.PI / 2 // its local +y (the cone's length) points back along -z
    const cone = CreateCylinder(`rflc-${id}`, { height: S.flame[1], diameterTop: 0, diameterBottom: S.flame[0], tessellation: 8 }, this.scene)
    cone.position.y = S.flame[1] / 2
    cone.material = glow.flame
    cone.parent = flame
    for (const m of [...solid, core, cone]) m.isPickable = false
    return { root, flame, core }
  }
}
