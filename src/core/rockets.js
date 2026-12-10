// The Hammer's rockets: fly straight and fast, burst on the first wall, floor or soldier they touch (or at
// the end of their flight), and hurt everyone near the burst the way a frag does. The host flies them.
//
//   const r = Rocket.fired(eye, dir, owner, team)
//   const burst = r.step(dt, map, targets)   → null while flying, else { x, y, z, direct }  (direct: the id it struck)
//   r.damageTo(soldier, map)                 blast damage once it has burst
import { TUNING } from './tuning.js'
import { blastDamage, blastPush, hitboxes } from './weapons.js'

export class Rocket {
  constructor(x, y, z, { dir = [0, 0, 1], owner = null, team = null, life = TUNING.rocket.life } = {}) {
    this.x = x
    this.y = y
    this.z = z
    this.dir = dir // unit direction of flight; rockets don't drop
    this.owner = owner
    this.team = team
    this.life = life // seconds of flight left: it bursts in the air when this runs out
  }

  /** A rocket leaving the Hammer's tube, just in front of the eye, along a unit direction. */
  static fired(eye, dir, owner, team) {
    const R = TUNING.rocket
    return new Rocket(eye[0] + dir[0] * R.fireFrom, eye[1] + dir[1] * R.fireFrom, eye[2] + dir[2] * R.fireFrom, { dir, owner, team })
  }

  /**
   * Fly for dt. targets: { id, team, alive, x, y, z, crouch, slide } (soldier views); the owner and their
   * team are passed through. Returns where it burst, or null while still flying.
   */
  step(dt, map, targets = []) {
    const R = TUNING.rocket
    const step = Math.min(dt, Math.max(0, this.life))
    this.life -= dt
    const dist = R.speed * step
    const [dx, dy, dz] = this.dir
    // In short pieces, so it can't pass through a thin wall or a soldier between frames.
    const pieces = Math.max(1, Math.ceil(dist / R.substep))
    const h = dist / pieces
    for (let i = 0; i < pieces; i++) {
      const nx = this.x + dx * h
      const ny = this.y + dy * h
      const nz = this.z + dz * h
      const struck = targets.find((t) => t.alive && t.id !== this.owner && touches(t, [nx, ny, nz], R.size))
      if (struck) return this.#burst(nx, ny, nz, struck.id)
      if (map && map.collides(nx, ny - R.size, nz, R.size, R.size * 2)) return this.#burst(this.x, this.y, this.z, null) // just short of the wall, on this side of it
      this.x = nx
      this.y = ny
      this.z = nz
    }
    return this.life <= 0 ? this.#burst(this.x, this.y, this.z, null) : null
  }

  /** Blast damage to a soldier ({ x, y, z, crouch, slide } at their feet), as a frag's: walls block it. */
  damageTo(soldier, map) {
    const R = TUNING.rocket
    return blastDamage([this.x, this.y, this.z], soldier, R, map)
  }

  /** The blast's push on a soldier (weapons.js blastPush): [vx, vy, vz]. */
  pushOn(soldier, map) {
    return blastPush([this.x, this.y, this.z], soldier, TUNING.rocket, map)
  }

  #burst(x, y, z, direct) {
    Object.assign(this, { x, y, z })
    this.life = 0
    return { x, y, z, direct }
  }
}

/** Does a ball of radius r at p touch a soldier's hit capsule or head? */
function touches(t, p, r) {
  const hb = hitboxes(t)
  const y = Math.min(hb.b[1], Math.max(hb.a[1], p[1]))
  if (Math.hypot(p[0] - hb.a[0], p[1] - y, p[2] - hb.a[2]) <= hb.r + r) return true
  return Math.hypot(p[0] - hb.head[0], p[1] - hb.head[1], p[2] - hb.head[2]) <= hb.hr + r
}
