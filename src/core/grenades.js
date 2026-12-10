// Frag grenades: thrown in an arc, bounce off the map, explode after the fuse. Walls block the blast.
//
//   const g = Grenade.thrown(eye, dir, owner, team)
//   if (g.step(dt, map)) explode → g.damageTo(soldier, map) for each soldier
import { TUNING } from './tuning.js'
import { blastAt, blastDamage, blastPush } from './weapons.js'

export class Grenade {
  constructor(x, y, z, { vx = 0, vy = 0, vz = 0, fuse = TUNING.grenade.fuse, owner = null, team = null } = {}) {
    Object.assign(this, { x, y, z, vx, vy, vz, fuse, owner, team })
    this.bounced = 0 // 1 on a step it bounced hard enough to hear
  }

  /** A grenade leaving a hand at the eye, thrown along a unit direction. */
  static thrown(eye, dir, owner, team) {
    const G = TUNING.grenade
    const [x, y, z] = eye.map((v, i) => v + dir[i] * G.throwFrom)
    return new Grenade(x, y, z, { vx: dir[0] * G.speed, vy: dir[1] * G.speed + G.lift, vz: dir[2] * G.speed, owner, team })
  }

  /** Advance it; returns true when it explodes. */
  step(dt, map) {
    const G = TUNING.grenade
    this.fuse -= dt
    this.bounced = 0
    // substeps short enough that it never passes through a wall
    const steps = Math.max(1, Math.ceil((Math.hypot(this.vx, this.vy, this.vz) * dt) / 0.1))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      this.vy -= TUNING.move.objectGravity * h
      const nx = this.x + this.vx * h
      if (this.#hits(map, nx, this.y, this.z)) this.#bounceOff('vx')
      else this.x = nx
      const nz = this.z + this.vz * h
      if (this.#hits(map, this.x, this.y, nz)) this.#bounceOff('vz')
      else this.z = nz
      const ny = this.y + this.vy * h
      if (this.#hits(map, this.x, ny, this.z)) {
        if (this.vy < -2) this.bounced = 1
        this.vy *= -G.bounce
        this.vx *= G.rollFriction
        this.vz *= G.rollFriction
        if (Math.abs(this.vy) < G.restBelow) this.vy = 0
      } else this.y = ny
    }
    return this.fuse <= 0
  }

  /** Blast damage at a point: falls off to 0 at the radius, blocked by walls. */
  damageAt(point, map) {
    const G = TUNING.grenade
    // holds up near the middle and drops off toward the edge (owner's call, 2026-11-20: a frag should pop
    // a shield): a full shield breaks out to about 3 m, and it kills within about 1 m
    return blastAt([this.x, this.y + G.blastLift, this.z], point, G, map)
  }

  /**
   * Blast damage to a soldier ({ x, y, z, crouch, slide } at their feet): measured to the nearest point
   * on the middle of their body (the hit capsule's axis), so a frag at someone's feet hurts as much as
   * one at their chest, and crouching doesn't dodge it.
   */
  damageTo(soldier, map) {
    return blastDamage([this.x, this.y, this.z], soldier, TUNING.grenade, map)
  }

  /** The blast's push on a soldier (weapons.js blastPush): [vx, vy, vz]. */
  pushOn(soldier, map) {
    return blastPush([this.x, this.y, this.z], soldier, TUNING.grenade, map)
  }

  #hits(map, x, y, z) {
    const r = TUNING.grenade.size
    return map.collides(x, y - r, z, r, r * 2)
  }
  #bounceOff(axis) {
    this[axis] *= -TUNING.grenade.bounce
    if (Math.abs(this[axis]) > 1) this.bounced = 1
  }
}
