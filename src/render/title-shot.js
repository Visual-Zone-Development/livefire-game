// A close portrait on the Bastion bridge. Leave the left side clear for navigation.
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'

export const TITLE_SHOT = {
  cam: [-0.68, 4.47, -9.36], target: [0.42, 4.42, -6], fov: 0.534,
  people: [{ team: 'red', code: 'smg', at: [0.43, 3, -7.8], yaw: 4.16 }]
}

export class TitleShot {
  constructor(world, camera) {
    this.world = world
    this.camera = camera
    this.squad = null // { root, people }, once the models have loaded
  }

  /** The portrait, built the first time the models are there. */
  build() {
    const { models, scene, look } = this.world
    if (this.squad || !models) return this.squad
    const root = new TransformNode('title-squad', scene)
    const people = []
    for (const p of TITLE_SHOT.people) {
      const m = models.soldier(p.team)
      m.setGun(p.code) // (measures the hand at the origin, so before placing)
      m.play('idle')
      m.root.position.set(...p.at)
      m.root.rotation.set(0, p.yaw, 0)
      m.root.parent = root
      look.blob(m.root)
      people.push(Object.assign(m, { code: p.code }))
    }
    this.squad = { root, people }
    root.setEnabled(this.world.mode === 'title')
    return this.squad
  }

  show(on) {
    this.build()?.root.setEnabled(on)
  }

  /** A slow drift of the camera, so the shot breathes; the soldier holds a combat stance. */
  update(dt, t) {
    const [cx, cy, cz] = TITLE_SHOT.cam
    const cam = this.camera
    cam.position.set(cx + Math.sin(t * 0.23) * 0.035, cy + Math.sin(t * 0.19) * 0.012, cz + Math.cos(t * 0.18) * 0.035)
    cam.setTarget(new Vector3(...TITLE_SHOT.target))
    cam.fov = TITLE_SHOT.fov * Math.max(1, 1.72 / this.world.engine.getAspectRatio(cam))
    // the stance is re-triggered, so it never fades out
    if (this.build()) for (const m of this.squad.people) {
      m.action('fire', m.code)
      m.update(dt)
    }
  }
}
