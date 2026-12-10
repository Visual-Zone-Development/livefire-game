// The title screen, staged like the concept's first-person view (concept/fp-view.png): on Bastion's
// south bridge, a Red soldier in the right foreground facing a Blue soldier on the Core deck ahead. The
// left of the frame stays clear for the menu. Built once the models load; shown only in 'title' mode.
// Positions are Bastion's (concept/maps/bastion.json): the bridge and deck are at 3 m.
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'

export const TITLE_SHOT = {
  cam: [-0.9, 4.3, -9.7], target: [0.6, 4.7, 2], fov: 0.75,
  people: [
    { team: 'red', code: 'smg', at: [0.85, 3, -7.2], yaw: 0.5 },
    { team: 'blue', code: 'carbine', at: [1.6, 3, -1.6], yaw: 3.4 }
  ]
}

export class TitleShot {
  constructor(world, camera) {
    this.world = world
    this.camera = camera
    this.squad = null // { root, people }, once the models have loaded
  }

  /** The two soldiers, built the first time the models are there. */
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

  /** A slow drift of the camera, so the shot breathes; both soldiers hold their combat stance. */
  update(dt, t) {
    const [cx, cy, cz] = TITLE_SHOT.cam
    const cam = this.camera
    cam.position.set(cx + Math.sin(t * 0.17) * 0.35, cy + Math.sin(t * 0.11) * 0.05, cz + Math.cos(t * 0.13) * 0.2)
    cam.setTarget(new Vector3(...TITLE_SHOT.target))
    cam.fov = TITLE_SHOT.fov
    // the stance is re-triggered, so it never fades out
    if (this.build()) for (const m of this.squad.people) {
      m.action('fire', m.code)
      m.update(dt)
    }
  }
}
