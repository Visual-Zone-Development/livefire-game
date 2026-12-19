// Everyone else, as this copy hears and sees them: a rise in someone's fire counter is a shot (tracer,
// muzzle flash, gunfire; a launcher's is a flash and backblast, its rocket drawn on its own), a rise in
// their swing counter a melee, and their movement makes footsteps. Live grenades are watched for bounces.
// All read from the host's view (wire.js).
import { aimDir } from '../core/weapons.js'
import { TUNING, WEAPONS } from '../core/tuning.js'
import { nearMiss } from '../sound/cues.js'

const TRACER_RANGE = 120 // metres a tracer is drawn out to when it hits nothing
const STRIDE = { walk: 1.7, run: 2.2 } // metres between footsteps
const TRACER_COLOUR = { red: '#ffb39e', blue: '#b8ccff' }
const LAUNCHER = 1.1 // metres from a launcher's muzzle back to its tube's rear, where the backblast leaves
const GUARD_PULSE = 0.35 // seconds between the shield flashes that show someone is under a spawn shield

export class OtherSoldiers {
  constructor(game) {
    this.game = game
    this.reset()
  }

  reset() {
    this.seen = new Map() // id → what we saw of them last frame: { fs, ml, sl, x, z, stepT, guardT }
    this.grenades = new Map() // id → previous position, velocity and time since motion
  }

  update(dt) {
    const { match } = this.game
    const v = match.view
    const myTeam = match.mine?.t
    for (const [id, p] of Object.entries(v.p ?? {})) {
      if (id === match.myId) continue
      let o = this.seen.get(id)
      if (!o) this.seen.set(id, (o = { fs: p.fs, ml: p.ml ?? 0, sl: p.sl, x: p.x, z: p.z, stepT: 0, guardT: 0 }))
      // Under a spawn shield (Team Deathmatch) their shield keeps flashing: shooting them does nothing yet.
      o.guardT = p.iv && p.al ? o.guardT - dt : 0
      if (p.iv && p.al && o.guardT <= 0) {
        o.guardT = GUARD_PULSE
        this.game.world.flashSoldier(id, 'shield')
      }
      if (p.fs > o.fs && p.al) this.#shot(p)
      if ((p.ml ?? 0) > o.ml) this.game.sound.play('melee', { pos: [p.x, p.y + 1.2, p.z] })
      if (p.sl && !o.sl) this.game.sound.play('slide', { pos: [p.x, p.y, p.z] })
      this.#steps(o, p, v.m?.range, p.t !== myTeam)
      o.fs = p.fs
      o.ml = p.ml ?? 0
      o.sl = p.sl
      o.x = p.x
      o.z = p.z
    }
    this.#bounces(dt, v.g ?? {})
  }

  /** Their shot: a tracer from their gun (low, on their right) to where it stops, a flash and the sound. */
  #shot(p) {
    const { world, sound, match } = this.game
    const eye = [p.x, p.y + (p.cr || p.sl ? TUNING.body.crouchEye : TUNING.body.eye), p.z]
    const d = aimDir(p.yw, p.pt)
    const t = match.map.ray(eye, d, TRACER_RANGE)
    const end = Number.isFinite(t) ? t : TRACER_RANGE
    const right = [Math.cos(p.yw), 0, -Math.sin(p.yw)]
    const muzzle = [eye[0] + d[0] * 0.7 + right[0] * 0.2, eye[1] - 0.3 + d[1] * 0.7, eye[2] + d[2] * 0.7 + right[2] * 0.2]
    sound.play('shot', { code: p.w, pos: eye })
    if (WEAPONS[p.w]?.projectile) {
      // a launcher: no tracer (the rocket itself flies), a big flash, and the backblast out of the tube's rear
      const rear = [muzzle[0] - d[0] * LAUNCHER, muzzle[1] - d[1] * LAUNCHER, muzzle[2] - d[2] * LAUNCHER]
      world.muzzle(muzzle, 0.5, false, p.w)
      world.launch(muzzle, d, rear)
      return
    }
    world.tracer(muzzle, [eye[0] + d[0] * end, eye[1] + d[1] * end, eye[2] + d[2] * end], TRACER_COLOUR[p.t])
    world.muzzle(muzzle, 0.22, false, p.w)
    // a round that passed close by your head whizzes past it (not once you're down)
    const me = this.game.player?.body
    if (!me || !match.mine?.al) return
    const miss = nearMiss(eye, d, end, [me.x, me.y + TUNING.body.eye, me.z])
    if (miss) sound.play('whiz', { pos: miss.at })
  }

  #steps(o, p, range, enemy) {
    const moved = Math.hypot(p.x - o.x, p.z - o.z)
    if (!p.al || moved <= 0.01) return
    o.stepT -= moved
    if (o.stepT > 0) return
    o.stepT = p.sp ? STRIDE.run : STRIDE.walk
    // Not the range's dummies: they slide on rails, and their heavy steps across the hall sounded like
    // gunfire (owner, 2026-11-20).
    if (!p.cr && !range) this.game.sound.play('step', { pos: [p.x, p.y, p.z], enemy, run: !!p.sp })
  }

  /** Detect banks on any axis. A repeated snapshot must not erase the approach direction. */
  #bounces(dt, live) {
    for (const [id, g] of Object.entries(live)) {
      const prev = this.grenades.get(id)
      if (!prev) {
        this.grenades.set(id, { x: g.x, y: g.y, z: g.z, vx: 0, vy: 0, vz: 0, age: 0 })
        continue
      }
      prev.age += dt
      if (g.x === prev.x && g.y === prev.y && g.z === prev.z) continue
      const span = Math.max(prev.age, 0.001)
      const vx = (g.x - prev.x) / span, vy = (g.y - prev.y) / span, vz = (g.z - prev.z) / span
      if (vx * prev.vx < -2 || vz * prev.vz < -2 || vy > 0.5 && prev.vy < -0.5) {
        const at = [prev.x, prev.y, prev.z]
        this.game.sound.play('bounce', { pos: at })
        this.game.world.impact(at, 'wall')
      }
      Object.assign(prev, { x: g.x, y: g.y, z: g.z, vx, vy, vz, age: 0 })
    }
    for (const id of this.grenades.keys()) if (!(id in live)) this.grenades.delete(id)
  }
}
