// Guns: fire rate, bursts, magazines, reloads, swapping, spread, falloff, and hitscan traces.
// Pure: the game turns the shots this returns into traces, sounds and tracers.
//
//   const a = new Arsenal()                         // SMG + Sidearm
//   const shots = a.tick(dt, { trigger, triggerPressed, reload, swap })  // shots fired now
//   traceShot(origin, dir, range, targets, map)     → { id, t, head } | null
import { WEAPONS, LOADOUT, TUNING, AIM } from './tuning.js'

// Gameplay and the hands share a draw clock, including weapons taken from pads.
export const drawTime = code => TUNING.weapons.drawTime[code] ?? TUNING.weapons.swapTime

/** One gun you carry: its ammo and where it is in its fire / burst / reload cycle. */
export class Weapon {
  constructor(code) {
    this.code = code
    this.mag = this.def.mag
    this.reserve = this.def.reserve
    this.cd = 0 // seconds until it can fire again (may run a little negative, to keep the rate exact)
    this.burstLeft = 0 // rounds still to come in this burst
    this.burstT = 0 // seconds until the burst's next round
    this.reloadT = 0 // seconds of reload left
    this.queued = false // one semi-auto tap accepted just before the gun is ready
    this.held = 0 // 0..1: how far a gun that settles (def.settle) has tightened under fire
    this.sinceShot = Infinity // seconds since it last fired
  }
  /** Its stats (WEAPONS in tuning.js). */
  get def() {
    return WEAPONS[this.code]
  }
  get reloading() {
    return this.reloadT > 0
  }
  /** Its spread right now (radians), before a sprint's: tighter zoomed, and tighter as a gun that settles is fired. */
  spreadNow(zoomed = false) {
    const d = this.def
    if (d.settle) return d.spread + (d.settle.to - d.spread) * this.held
    return d.pellets || zoomed ? d.spread : d.hipSpread ?? d.spread
  }
  /** What firing it does to your walk (Body.step's `pace`): def.fireWalk while it is under fire, else 1. */
  get pace() {
    return this.def.fireWalk && this.sustained ? this.def.fireWalk : 1
  }
  /** Still under fire: the last shot was recent enough that the next is only just due. */
  get sustained() {
    return this.sinceShot <= this.def.fireGap + TUNING.weapons.sustain
  }

  /** drawT is the draw time remaining after this tick. Returns the number of shots fired. */
  tick(dt, controls = {}, drawT = 0) {
    const shots = this.#cycle(dt, controls, drawT)
    this.sinceShot = shots ? 0 : this.sinceShot + dt
    const s = this.def.settle
    if (s) {
      this.held = Math.max(0, Math.min(1, this.held + (this.sustained ? dt / s.time : -dt / s.rest)))
    }
    return shots
  }

  #cycle(dt, { trigger = false, triggerPressed = false, reload = false }, drawT) {
    const d = this.def
    // Carry fractional time across a cycling shot only. Banking idle time
    // made the second round of every new burst arrive one frame early.
    this.cd = this.cd > 0 ? this.cd - dt : 0
    if (Math.abs(this.cd) < 1e-9) this.cd = 0
    if (this.reloadT > 0) {
      this.reloadT -= dt
      if (this.reloadT <= 1e-9) this.#finishReload()
    }
    // Check the window at the tap. A slow frame crossing the ready time
    // must not expire an accepted tap before we can fire it.
    if (!d.auto && triggerPressed && Math.max(this.cd, drawT, this.reloadT) <= TUNING.weapons.pressBuffer + 1e-9) this.queued = true
    if (this.reloading) return 0
    if (reload && this.mag < d.mag && this.reserve > 0) {
      this.reloadT = d.reload
      this.burstLeft = 0
      this.queued = false
      return 0
    }
    if (drawT > 0) return 0

    let shots = this.#continueBurst(dt)
    const pulled = d.auto ? trigger : this.queued
    if (pulled && this.cd <= 0 && this.burstLeft <= 0) {
      this.queued = false
      if (this.mag <= 0) {
        if (this.reserve > 0) this.reloadT = d.reload
        return shots
      }
      this.mag--
      shots++
      this.cd += d.fireGap
      if (d.burst) {
        this.burstLeft = d.burst - 1
        this.burstT = d.burstGap
      }
    }
    return shots
  }

  /** Put the gun away mid-reload or mid-burst: both are lost. */
  holster() {
    this.held = 0
    this.sinceShot = Infinity
    this.reloadT = 0
    this.burstLeft = 0
    this.queued = false
  }

  #finishReload() {
    const take = Math.min(this.def.mag - this.mag, this.reserve)
    this.mag += take
    this.reserve -= take
    this.reloadT = 0
  }

  /** The rest of a burst: rounds come out burstGap apart. */
  #continueBurst(dt) {
    let shots = 0
    if (this.burstLeft <= 0) return 0
    this.burstT -= dt
    while (this.burstT <= 0 && this.burstLeft > 0 && this.mag > 0) {
      this.mag--
      this.burstLeft--
      shots++
      this.burstT += this.def.burstGap
    }
    if (this.mag <= 0) this.burstLeft = 0
    return shots
  }
}

/** The two guns you carry, and which is in your hands. */
export class Arsenal {
  constructor(primary = LOADOUT[0], secondary = LOADOUT[1]) {
    this.slots = [new Weapon(primary), new Weapon(secondary)]
    this.active = 0
    this.swapT = 0 // seconds until a swap (or a pickup) is done
  }
  /** The gun in your hands. */
  get current() {
    return this.slots[this.active]
  }
  /** The other one. */
  get holstered() {
    return this.slots[1 - this.active]
  }
  has(code) {
    return this.slots.some((w) => w.code === code)
  }

  /**
   * Put a picked-up weapon in your hands in place of the current one. ammo: { mag, reserve } for a
   * gun someone dropped (it keeps what they had left); a gun off a pad is full. Returns the code dropped.
   */
  take(code, ammo = null) {
    const dropped = this.current.code
    const w = new Weapon(code)
    if (ammo) {
      w.mag = Math.max(0, Math.min(w.def.mag, ammo.mag ?? w.def.mag))
      w.reserve = Math.max(0, Math.min(w.def.reserve, ammo.reserve ?? w.def.reserve))
    }
    this.slots[this.active] = w
    this.swapT = drawTime(this.current.code)
    return dropped
  }

  /** One tick: swap if asked, then run the gun in hand. Returns how many shots left the barrel. */
  tick(dt, controls = {}) {
    this.swapT = this.swapT - dt < 1e-9 ? 0 : this.swapT - dt
    if (controls.swap && this.swapT <= 0) {
      this.current.holster()
      this.active = 1 - this.active
      this.swapT = drawTime(this.current.code)
    }
    return this.current.tick(dt, controls, this.swapT)
  }
}

/** How much a gun is worth picking up: the starting guns 0, a pickup 1, the power weapon 2. */
export const gunRank = (code) => (WEAPONS[code]?.power ? 2 : WEAPONS[code]?.pickup ? 1 : 0)

/** Damage multiplier at a distance, from the weapon's falloff. */
export function falloffAt(code, dist) {
  const f = WEAPONS[code].falloff
  if (!f || dist <= f[0]) return 1
  if (dist >= f[1]) return f[2]
  return 1 + (f[2] - 1) * ((dist - f[0]) / (f[1] - f[0]))
}

/** Aim direction for a yaw and pitch (pitch up is positive). */
export function aimDir(yaw, pitch) {
  const c = Math.cos(pitch)
  return [Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c]
}

/** Scatter a unit direction inside a cone of `amount` radians. */
export function spreadDir(d, amount, rnd = Math.random) {
  if (!amount) return d
  const a = rnd() * Math.PI * 2
  const r = Math.sqrt(rnd()) * amount
  // two perpendicular vectors
  const up = Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0]
  let px = d[1] * up[2] - d[2] * up[1], py = d[2] * up[0] - d[0] * up[2], pz = d[0] * up[1] - d[1] * up[0]
  const pl = Math.hypot(px, py, pz)
  ;(px /= pl), (py /= pl), (pz /= pl)
  const qx = d[1] * pz - d[2] * py, qy = d[2] * px - d[0] * pz, qz = d[0] * py - d[1] * px
  const x = d[0] + (px * Math.cos(a) + qx * Math.sin(a)) * r
  const y = d[1] + (py * Math.cos(a) + qy * Math.sin(a)) * r
  const z = d[2] + (pz * Math.cos(a) + qz * Math.sin(a)) * r
  const l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}

/** Hitboxes for a soldier at feet (x, y, z): a body capsule and a head sphere. */
export function hitboxes(p) {
  const low = p.crouch || p.slide
  const top = low ? TUNING.body.crouchHeight : TUNING.body.height
  const eye = low ? TUNING.body.crouchEye : TUNING.body.eye
  const H = TUNING.hitbox
  return {
    a: [p.x, p.y + H.bodyBottom, p.z], // body capsule, bottom centre
    b: [p.x, p.y + top - H.bodyTopInset, p.z], // body capsule, top centre
    r: H.bodyRadius,
    head: [p.x, p.y + eye + H.headLift, p.z],
    hr: H.headRadius
  }
}

/**
 * A blast's damage to a soldier ({ x, y, z, crouch, slide } at their feet). blast: { damage, radius, blastLift }.
 * Measured from the burst (raised blastLift, so the floor under it doesn't block it) to the nearest point on
 * the middle of their body, so a blast at their feet hurts as much as one at their chest and crouching
 * doesn't dodge it. Holds up near the middle and drops to 0 at the radius; a wall in between blocks it.
 */
export function blastDamage(at, soldier, { damage, radius, blastLift = 0 }, map) {
  const c = [at[0], at[1] + blastLift, at[2]]
  const hb = hitboxes(soldier)
  const point = [hb.a[0], Math.min(hb.b[1], Math.max(hb.a[1], c[1])), hb.a[2]]
  return blastAt(c, point, { damage, radius }, map)
}

/**
 * A blast's push on a soldier ({ x, y, z, crouch, slide } at their feet): [vx, vy, vz] to add to their
 * body (Body.push). Away from the blast, measured to the same point on their body as the damage and
 * falling off the same way (with the square of the distance, to nothing at the radius); walls block it.
 * cfg: { radius, blastLift, pushSpeed, pushLift } (TUNING.rocket or TUNING.grenade). The push is never
 * downward: a blast above you shoves you aside (and up a little), and one at your feet throws you straight up.
 */
export function blastPush(at, soldier, { radius, blastLift = 0, pushSpeed = 0, pushLift = 0 }, map) {
  const c = [at[0], at[1] + blastLift, at[2]]
  const hb = hitboxes(soldier)
  const point = [hb.a[0], Math.min(hb.b[1], Math.max(hb.a[1], c[1])), hb.a[2]]
  const k = blastAt(c, point, { damage: 1, radius }, map)
  if (k <= 0) return [0, 0, 0]
  const dx = point[0] - c[0], dy = point[1] - c[1], dz = point[2] - c[2]
  const d = Math.hypot(dx, dy, dz)
  const [ux, uy, uz] = d > 1e-3 ? [dx / d, dy / d, dz / d] : [0, 1, 0]
  // pushSpeed straight away from the blast, but always at least pushLift upward: a blast beside you
  // hops you off the floor as it shoves you aside; one at your feet throws you up at pushSpeed.
  return [ux * pushSpeed * k, Math.max(uy * pushSpeed, pushLift) * k, uz * pushSpeed * k]
}

/** The blast numbers for a 'boom' event's kind: 'rocket' or 'frag'. */
export const blastTuning = (kind) => (kind === 'rocket' ? TUNING.rocket : TUNING.grenade)

/** A blast centred at c, at one point: damage × (1 − (d / radius)²), 0 past the radius or behind a wall. */
export function blastAt(c, point, { damage, radius }, map) {
  const d = Math.hypot(point[0] - c[0], point[1] - c[1], point[2] - c[2])
  if (d >= radius) return 0
  if (map && !map.clear(c, point)) return 0
  return damage * (1 - (d / radius) ** 2)
}

/**
 * The first soldier a ray hits before the map stops it. targets: [{ id, x, y, z, crouch, slide }].
 * Heads are checked with their own sphere, so a ray grazing the head counts as a headshot.
 */
export function traceShot(o, d, range, targets, map) {
  const wall = map ? map.ray(o, d, range) : Infinity
  const limit = Math.min(range, wall)
  let best = null
  for (const t of targets) {
    const hb = hitboxes(t)
    const th = raySphere(o, d, hb.head, hb.hr, limit)
    const tb = rayCapsule(o, d, hb.a, hb.b, hb.r, limit)
    const tt = Math.min(th, tb)
    if (tt < limit && (!best || tt < best.t)) best = { id: t.id, t: tt, head: th <= tb + TUNING.hitbox.headFirst && th < limit }
  }
  return best ?? { id: null, t: wall < range ? wall : range, head: false, wall: wall < range }
}

/**
 * Bullet magnetism, as Halo does it: a shot that would just miss an enemy is bent onto them, if the
 * miss is within `angle` radians of the edge of their head or body, they're within `range` metres and
 * nothing solid is in the way. A shot that already hits, or misses by more, is left alone.
 */
export function magnetize(o, d, range, targets, map, angle) {
  if (!(angle > 0) || !targets.length) return d
  if (traceShot(o, d, range, targets, map).id) return d
  let best = null
  for (const t of targets) {
    const hb = hitboxes(t)
    const mid = [hb.a[0], (hb.a[1] + hb.b[1]) / 2, hb.a[2]]
    for (const [c, r] of [[hb.head, hb.hr], [hb.a, hb.r], [mid, hb.r], [hb.b, hb.r]]) {
      const v = [c[0] - o[0], c[1] - o[1], c[2] - o[2]]
      const dist = Math.hypot(...v)
      if (dist > range || dist < 1e-3) continue
      const u = v.map((x) => x / dist)
      const ang = Math.acos(Math.max(-1, Math.min(1, u[0] * d[0] + u[1] * d[1] + u[2] * d[2])))
      const edge = Math.asin(Math.min(1, r / dist))
      const miss = ang - edge
      if (miss > angle || (best && miss >= best.miss)) continue
      if (map && map.ray(o, u, dist) < dist - r) continue // behind a wall
      best = { miss, u, ang, edge }
    }
  }
  if (!best) return d
  // turn the shot toward that point, to halfway inside its edge
  const turn = Math.max(0, best.ang - best.edge * 0.5)
  const dot = best.u[0] * d[0] + best.u[1] * d[1] + best.u[2] * d[2]
  const p = [best.u[0] - d[0] * dot, best.u[1] - d[1] * dot, best.u[2] - d[2] * dot]
  const pl = Math.hypot(...p)
  if (pl < 1e-9) return d
  const out = d.map((x, i) => x * Math.cos(turn) + (p[i] / pl) * Math.sin(turn))
  const l = Math.hypot(...out)
  return out.map((x) => x / l)
}

/** How far a gun's shots are bent (radians): its magnetism, halved while zoomed. */
/** The bullet magnetism angle (radians): halved zoomed, and none unscoped on a scopedAssist gun. */
/**
 * How far a gun's aim assist reaches, in metres (AIM.range): friction and pull (aim.js) and bullet
 * magnetism stop past it. None unscoped on a gun with scopedAssist, and none for a gun with no entry.
 */
export const assistRange = (code, zoomed = false) => (WEAPONS[code]?.scopedAssist && !zoomed ? 0 : AIM.range[code] ?? 0)

/**
 * How far away an enemy turns your reticle red (a teammate green), in metres: the gun's aim-assist
 * range, zoomed or not, as in Halo; AIM.redRange for a gun with no assist.
 */
export const reticleRange = (code) => AIM.redRange?.[code] ?? AIM.range[code] ?? 0

export const magnetAngle = (code, zoomed = false) => (WEAPONS[code]?.scopedAssist && !zoomed ? 0 : ((TUNING.magnet[code] ?? 0) * Math.PI) / 180 / (zoomed ? 2 : 1))

function raySphere(o, d, c, r, maxT) {
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2]
  const b = ox * d[0] + oy * d[1] + oz * d[2]
  const cc = ox * ox + oy * oy + oz * oz - r * r
  const disc = b * b - cc
  if (disc < 0) return Infinity
  const t = -b - Math.sqrt(disc)
  return t >= 0 && t <= maxT ? t : Infinity
}

/** Ray vs a vertical capsule from a to b (same x, z), radius r. */
function rayCapsule(o, d, a, b, r, maxT) {
  // infinite vertical cylinder first
  const ox = o[0] - a[0], oz = o[2] - a[2]
  const A = d[0] * d[0] + d[2] * d[2]
  let best = Infinity
  if (A > 1e-9) {
    const B = ox * d[0] + oz * d[2]
    const C = ox * ox + oz * oz - r * r
    const disc = B * B - A * C
    if (disc >= 0) {
      const t = (-B - Math.sqrt(disc)) / A
      const y = o[1] + d[1] * t
      if (t >= 0 && t <= maxT && y >= a[1] && y <= b[1]) best = t
    }
  }
  return Math.min(best, raySphere(o, d, a, r, maxT), raySphere(o, d, b, r, maxT))
}
