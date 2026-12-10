// The gun in your hands, drawn after the world (rendering group 1) so it never clips into walls.
// With the real models it's your arms holding it (viewmodel.js); before they load, a block gun.
//
//   const gun = new FirstPersonGun(world, eyeCamera)
//   gun.set(code, pose)    each frame ('' for no gun); pose from the camera director
//
// pose.stretch (view-fov.js gunStretch) widens everything in your hands across and up, so the gun
// keeps its size on screen at any field of view. It is applied to the one node both guns hang on,
// so the muzzle (muzzleLocal) is where the gun you see has it.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Viewmodel } from './viewmodel.js'
import { buildBlockGun } from './block-art.js'

export class FirstPersonGun {
  constructor(world, eye) {
    this.world = world
    this.hands = new TransformNode('hands', world.scene)
    this.hands.parent = eye
    this.vm = null // the viewmodel, once the models load
    this.vmTeam = ''
    this.block = null // the block gun before then
    this.blockCode = ''
  }

  show(on) {
    this.hands.setEnabled(on)
  }

  /** The models just loaded: drop the block gun. */
  reset() {
    this.block?.dispose()
    this.block = null
    this.blockCode = '__reload'
  }

  set(code, pose = {}) {
    const { models, scene } = this.world
    const k = pose.stretch ?? 1
    this.hands.scaling.set(k, k, 1)
    if (models) {
      const team = pose.team ?? 'red'
      if (this.vm && this.vmTeam !== team) {
        this.vm.dispose()
        this.vm = null
      }
      if (!this.vm) {
        this.vm = new Viewmodel({ scene, parent: this.hands, models, team })
        this.vmTeam = team
      }
      if (code) this.vm.setWeapon(code)
      this.vm.update(pose.dt ?? 1 / 60, { ...pose, hidden: pose.hidden || !code })
      return
    }
    this.#setBlock(code, pose)
  }

  /** The block gun, with a simple bob, recoil, reload dip and sprint tilt. */
  #setBlock(code, pose) {
    if (code !== this.blockCode) {
      this.block?.dispose()
      this.blockCode = code
      this.block = code ? buildBlockGun(this.world.scene, this.world.materials, code, false, 1) : null
      if (this.block) {
        this.block.parent = this.hands
        this.block.scaling.setAll(0.7)
      }
    }
    const held = this.block
    if (!held) return
    const t = pose.t ?? 0
    const bob = pose.bob ?? 0
    const zoom = pose.zoom ?? 0
    const reload = pose.reload ?? 0
    const sprint = pose.sprint ?? 0
    const recoil = pose.recoil ?? 0
    held.setEnabled(!pose.hidden)
    held.position.set(
      0.17 - zoom * 0.17 + Math.sin(t * 9) * 0.01 * bob,
      -0.17 + zoom * 0.07 - Math.abs(Math.cos(t * 9)) * 0.01 * bob - reload * 0.2 - sprint * 0.04,
      0.45 - recoil * 0.05
    )
    held.rotation.set(-recoil * 0.12 + reload * 0.6, -0.04 + sprint * 0.5, sprint * 0.35 + (pose.tilt ?? 0))
  }

  /** Your shot: the viewmodel's recoil; returns how hard to shake the camera (0..1). */
  fire(code) {
    return this.vm?.fire(code) ?? 0.1
  }
  /** The view's visual kick [pitch, yaw]: the view kicks, your aim doesn't. */
  get viewKick() {
    return this.vm?.viewKick ?? [0, 0]
  }
  muzzleNode() {
    return this.vm?.muzzleNode() ?? null
  }
  muzzle() {
    return this.vm?.muzzle() ?? null
  }
  muzzleLocal(eye) {
    return this.vm?.muzzleLocal(eye) ?? null
  }
}
