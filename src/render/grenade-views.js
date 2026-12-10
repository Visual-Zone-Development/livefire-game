// Live grenades in 3D: each tumbles as fast as it is moving (and lies still once it has stopped),
// with a halo that pulses with its band as the fuse runs down (render/grenade-look.js).
import { TUNING } from '../core/tuning.js'
import { grenadeMesh } from './grenade-mesh.js'
import { tumbleRate } from './grenade-look.js'

export class GrenadeViews {
  #meshes = new Map() // id → mesh, with born, its tumble axis and angle, and where it was last frame

  constructor(scene) {
    this.scene = scene
  }

  /** Match the host's live grenades (net.state.g). t: the world's clock. */
  sync(live, t) {
    const seen = new Set()
    for (const [id, p] of Object.entries(live ?? {})) {
      seen.add(id)
      let m = this.#meshes.get(id)
      if (!m) {
        m = grenadeMesh(this.scene, { size: 1.2, halo: true })
        m.born = t
        m.seen = t
        m.spin = [Math.random() * 0.6 - 0.3, 0.7 + Math.random() * 0.3, Math.random() * 0.5 - 0.25]
        m.angle = Math.random() * 6
        m.last = [p.x, p.y, p.z]
        this.#meshes.set(id, m)
      }
      const dt = t - m.seen
      if (dt > 0) {
        const speed = Math.hypot(p.x - m.last[0], p.y - m.last[1], p.z - m.last[2]) / dt
        m.angle += tumbleRate(speed) * dt
        m.last = [p.x, p.y, p.z]
        m.seen = t
      }
      m.root.position.set(p.x, p.y, p.z)
      m.root.rotation.set(m.angle * m.spin[0], m.angle * m.spin[1], m.angle * m.spin[2])
      m.setFuse(1 - (t - m.born) / TUNING.grenade.fuse, t)
    }
    for (const [id, m] of this.#meshes) {
      if (seen.has(id)) continue
      m.dispose()
      this.#meshes.delete(id)
    }
  }

  clear() {
    for (const m of this.#meshes.values()) m.dispose()
    this.#meshes.clear()
  }
}
