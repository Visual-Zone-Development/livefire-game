// Tracers: short glowing bolts that fly along a shot (pooled), not a line drawn along its whole
// length: a shot at you reads as a streak coming in, and a bolt fades out as it nears your eye so it
// never smears across the view.
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { clamp01 } from '../core/math.js'
import { PALETTE } from './palette.js'

const POOL = 32 // bolts in flight at once, at most

export class TracerPool {
  #bolts = []
  #next = 0
  #mid = new Vector3()

  constructor(scene, materials) {
    this.scene = scene
    this.materials = materials
  }

  fire(from, to, colour = PALETTE.flash, { speed = 260, length = 2.2, width = 0.035 } = {}) {
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2]
    const len = Math.hypot(dx, dy, dz)
    if (len < 0.5) return
    let b = this.#bolts[this.#next]
    if (!b) {
      const m = CreateBox('tracer', { size: 1 }, this.scene)
      m.isPickable = false
      this.#bolts[this.#next] = b = { m, from: new Vector3(), dir: new Vector3(), len: 0, t: 1, life: 0, speed: 0, length: 0 }
    }
    this.#next = (this.#next + 1) % POOL
    b.m.material = this.materials.get('tracer', { emissive: 1, colour })
    b.m.scaling.set(width, width, 0.01)
    b.from.set(from[0], from[1], from[2])
    b.dir.set(dx / len, dy / len, dz / len)
    b.m.position.copyFrom(b.from)
    b.m.lookAt(new Vector3(to[0], to[1], to[2]))
    b.len = len
    b.speed = speed
    b.length = Math.min(length, len * 0.6)
    b.t = 0
    b.life = (len + b.length) / speed
    b.m.setEnabled(true)
  }

  update(dt) {
    const cam = this.scene.activeCamera
    for (const b of this.#bolts) {
      if (!b || b.t >= b.life) continue
      b.t += dt
      const head = Math.min(b.len, b.t * b.speed)
      const tail = Math.max(0, head - b.length)
      if (b.t >= b.life || tail >= b.len) {
        b.m.setEnabled(false)
        continue
      }
      b.from.addToRef(b.dir.scale((head + tail) / 2), this.#mid)
      b.m.position.copyFrom(this.#mid)
      b.m.scaling.z = Math.max(0.01, head - tail)
      // fade out close to the eye
      const near = cam ? Vector3.Distance(cam.globalPosition, this.#mid) : 9
      b.m.visibility = clamp01((near - 0.8) / 1.2)
    }
  }
}
