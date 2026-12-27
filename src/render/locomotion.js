// The chest tracks aim independently of the feet. Short steps use the measured strafe,
// fast lateral movement uses a longer diagonal stride. Each clip plays at ground speed
// divided by its measured stride speed (assets/models/strides.json, from tools/blender/stride.py), so a planted foot stays still on the
// floor instead of gliding.
//
//   const g = gait({ vx, vz, aimYaw, crouch, sprint }, strides)
//   → { clip, rate (below 0 plays in reverse), legYaw, twist }   twist = aimYaw − legYaw, for the spine (radians, clamped)
//
// `Legs` keeps one soldier's legs from frame to frame: standing, the feet stay planted while the chest
// takes small changes of aim, and step round when the aim goes too far or stays off to one side; moving,
// the legs bend round to the way they move at a rate that grows with speed (owner, 2026-12-08: "would
// like the movement and turning and everything to look more natural").
import { wrapAngle, clamp } from '../core/math.js'

const DEG = Math.PI / 180

export const GAIT = {
  // m/s: start moving above one speed, stop below a lower one, so a speed that wobbles near the line
  // (as positions off the network do) doesn't flick between standing and running
  moveAbove: 0.8,
  stopBelow: 0.4,
  // moving more than this far from where you aim starts a backpedal; it lasts until the move comes
  // back within backUntil (the same gap, for the same reason)
  backBeyond: 115 * DEG,
  backUntil: 100 * DEG,
  // Crouched there is one clip, a forward walk. Moving further than `reverseBeyond` from the aim, more
  // than the chest can twist, the legs face the other way and it plays in reverse, until the move
  // comes back within `reverseUntil`. The gap is wide because a change swings the legs right round.
  reverseBeyond: 105 * DEG,
  reverseUntil: 75 * DEG,
  maxTwist: 95 * DEG, // the most the upper body turns from the legs
  rate: [0.5, 2.6], // playback limits, so odd speeds never look frantic or frozen
  // Which measured clip each gait plays. 'sprint' is the soldier's real run (Rifle Charge), so it
  // carries normal running too; the clip named 'run' is a jog of under 2 m/s. Backpedalling plays
  // whichever diagonal back-run (back_left / back_right, measured direction in strides.json dirs)
  // is on the side you're moving to, with the legs turned to line it up.
  clips: { run: 'sprint', sprint: 'sprint', back: ['back_left', 'back_right'], strafe: ['strafe_left', 'strafe_right'], crouch: 'crouch_walk' },
  backRate: 3.05, // backpedals may step faster: they're shorter strides
  // Standing: the chest takes the aim and the feet stay put, until the aim goes past `reach`, or stays
  // past `settle` for `settleAfter` seconds; then the legs step round to it, `stepTime` seconds for a
  // quarter turn (within stepMin..stepMax), on the idle: the feet stay planted and step round by the
  // leg IK (pivot.js), so no clip's steps have to match the angle. On a turn the legs head for the real
  // aim and the chest leads them by at most `lead`, so they never look wrung round under it.
  stand: { settle: 25 * DEG, settleAfter: 0.6, reach: 45 * DEG, stepTime: 0.35, stepMin: 0.3, stepMax: 0.6, lead: 65 * DEG },
  // Moving: the legs turn to the way they move at turn[0] + turn[1] × speed rad/s, so a jog bends round
  // where a sprint turns quickly
  turn: [4, 1.2],
  // Stopping from a run: the braking step (`clip`, tools/blender/moves.py) plays once, `time` seconds,
  // faded in over `fade` seconds (it starts at once), the legs still facing the way they ran, when a
  // soldier that was above `above` m/s in the last `within` seconds stops. Slowing down first, or
  // walking, it just stands.
  stop: { clip: 'stop', above: 3, within: 0.3, time: 0.6, fade: 0.05 },
  // Moving, the chest leans (radians) forward with speed along the legs, further while speeding up and
  // back while braking (per m/s²), and into a turn (per m/s × rad/s of the legs' turn); never past max.
  // `time`: how quickly the lean follows (seconds, soldiers.js smooths it).
  lean: { speed: 0.02, accel: 0.02, turn: 0.012, max: 0.2, time: 0.18 },
  // How quickly another soldier's movement is read off its positions (per second: the velocity follows
  // the positions' own at this rate), and how fast its upper body follows its aim (radians a second),
  // so a flick of the aim turns the chest over a moment instead of in one frame.
  follow: 19,
  aimRate: 10
}

/** The gait for one soldier this frame. Yaw convention: facing (sin yaw, cos yaw) in x, z. */
export function gait({ vx = 0, vz = 0, aimYaw = 0, crouch = false, sprint = false }, strides = {}, dirs = {}, was = {}) {
  const speed = Math.hypot(vx, vz)
  if (speed < (was.moving ? GAIT.stopBelow : GAIT.moveAbove)) return { clip: crouch ? GAIT.clips.crouch : 'idle', rate: crouch ? 0 : 1, legYaw: aimYaw, twist: 0, speed, moving: false, back: false, reverse: false }
  const moveYaw = Math.atan2(vx, vz)
  const rel = wrapAngle(moveYaw - aimYaw)
  const back = !crouch && Math.abs(rel) > (was.back ? GAIT.backUntil : GAIT.backBeyond)
  const reverse = crouch && Math.abs(rel) > (was.reverse ? GAIT.reverseUntil : GAIT.reverseBeyond)
  let clip = crouch ? GAIT.clips.crouch : sprint ? GAIT.clips.sprint : GAIT.clips.run
  // the legs face the way you move, the chest turns back to aim
  let legRel = reverse ? wrapAngle(rel + Math.PI) : rel
  // Keep the sideways stance through small fluctuations in heading and speed.
  const side = GAIT.clips.strafe[rel > 0 ? 1 : 0]
  const lateral = !back && !crouch && !sprint && !!strides[side] && Number.isFinite(dirs[side]) &&
    Math.abs(rel) > (was.lateral ? 65 : 72) * DEG && Math.abs(rel) < (was.lateral ? 113 : 105) * DEG
  const short = lateral && speed < (was.short ? 2.05 : 1.7)
  if (short) {
    clip = side
    legRel = wrapAngle(rel - dirs[side] * DEG)
  } else if (back || lateral) {
    // the back-run that travels to the side you're moving to; turn the legs so its line is yours
    const [a, b] = GAIT.clips.back
    const da = ((dirs[a] ?? 135) * Math.PI) / 180, db = ((dirs[b] ?? -135) * Math.PI) / 180
    // Near straight back, a tiny correction used to flip both the clip
    // and the leg target by 90 degrees. Keep the planted side until the
    // opposite diagonal is clearly closer.
    const bias = was.clip === a ? 18 * DEG : was.clip === b ? -18 * DEG : 0
    const useA = Math.abs(wrapAngle(rel - da)) <= Math.abs(wrapAngle(rel - db)) + bias
    clip = useA ? a : b
    legRel = wrapAngle(rel - (useA ? da : db))
  }
  const twist = Math.max(-GAIT.maxTwist, Math.min(GAIT.maxTwist, -legRel))
  const legYaw = wrapAngle(aimYaw - twist)
  const stride = strides[clip] || 1
  const rate = Math.max(GAIT.rate[0], Math.min(back || (lateral && !short) ? GAIT.backRate : GAIT.rate[1], speed / stride))
  return { clip, rate: reverse ? -rate : rate, legYaw, twist, speed, moving: true, back, reverse, lateral, short }
}

/** How far a moving soldier's chest leans: { forward, side } in radians (+ forward, + to the right). */
export function bodyLean({ vx = 0, vz = 0, ax = 0, az = 0, turnRate = 0, legYaw = 0 }) {
  const L = GAIT.lean
  const fx = Math.sin(legYaw), fz = Math.cos(legYaw)
  const along = vx * fx + vz * fz
  const speed = Math.hypot(vx, vz)
  return {
    forward: clamp(L.speed * along + L.accel * (ax * fx + az * fz), -L.max, L.max),
    side: clamp(L.turn * speed * turnRate + 0.012 * (vx * fz - vz * fx) + 0.006 * (ax * fz - az * fx), -L.max, L.max)
  }
}

const smooth = (t) => t * t * (3 - 2 * t)

/** One soldier's legs from frame to frame: planted, stepping round, or moving (see the top of the file). */
export class Legs {
  constructor() {
    this.legYaw = 0 // where the legs face (radians)
    this.moving = false // last frame's gait, for its hysteresis
    this.lateral = this.short = false
    this.back = false
    this.reverse = false // crouch-walking backwards
    this.offFor = 0 // seconds the aim has stayed past `settle` while standing
    this.turn = null // a step round in progress: { from, to, t, dur }
    this.aim = null // the aim the body shows (radians): it follows the real one at GAIT.aimRate
    this.sinceFast = Infinity // seconds since it last moved faster than GAIT.stop.above
    this.braking = 0 // seconds left of the braking step (GAIT.stop), 0 when not braking
  }

  /** Stand the legs facing `yaw` at once (a new soldier, or after a slide, jump or death). */
  place(yaw) {
    this.legYaw = yaw
    this.clip = null
    this.moving = false
    this.lateral = this.short = false
    this.back = false
    this.reverse = false
    this.offFor = 0
    this.turn = null
    this.aim = yaw
    this.sinceFast = Infinity
    this.braking = 0
  }

  /**
   * Advance `dt` seconds. → { clip, rate, loop, legYaw, twist, aimYaw (the aim the body shows), stepping
   * (0, or how far through a step) }. The body follows a flick of the aim over a moment; `snap` shows the
   * real aim at once (a shot, so the tracer leaves the gun the way it went).
   */
  step({ aimYaw: realAim = 0, snap = false, vx = 0, vz = 0, crouch = false, sprint = false }, dt, strides = {}, dirs = {}) {
    this.aim = this.aim === null || snap ? realAim : turnToward(this.aim, realAim, GAIT.aimRate, dt)
    const aimYaw = this.aim
    const g = gait({ vx, vz, aimYaw, crouch, sprint }, strides, dirs, this)
    const stopped = this.moving && !g.moving
    this.moving = g.moving
    this.clip = g.clip
    this.back = g.back
    this.reverse = g.reverse
    this.lateral = g.lateral
    this.short = g.short
    let { clip, rate } = g
    let stepping = 0
    const B = GAIT.stop
    if (g.moving) this.braking = 0
    else if (stopped && !crouch && this.sinceFast <= B.within) this.braking = B.time
    this.sinceFast = g.speed > B.above ? 0 : this.sinceFast + dt
    if (this.braking > 0) {
      // the braking step: once through, facing the way it ran; then the ready stance
      this.braking = Math.max(0, this.braking - dt)
      this.offFor = 0
      return { clip: B.clip, rate: 1, loop: false, legYaw: this.legYaw, twist: clamp(wrapAngle(aimYaw - this.legYaw), -GAIT.maxTwist, GAIT.maxTwist), aimYaw, stepping: 0, speed: g.speed }
    }
    if (g.moving) {
      this.turn = null
      this.offFor = 0
      this.legYaw = turnToward(this.legYaw, g.legYaw, GAIT.turn[0] + GAIT.turn[1] * g.speed, dt)
    } else {
      const S = GAIT.stand
      const off = wrapAngle(aimYaw - this.legYaw)
      this.offFor = Math.abs(off) > S.settle ? this.offFor + dt : 0
      const timeFor = (from) => clamp((S.stepTime * Math.abs(wrapAngle(realAim - from))) / (Math.PI / 2), S.stepMin, S.stepMax)
      if (this.turn) {
        // follow an aim that keeps moving, taking as long as the whole turn wants
        const turn = this.turn
        turn.to = realAim
        turn.dur = Math.max(turn.dur, timeFor(turn.from))
      } else if (Math.abs(off) > S.reach || this.offFor >= S.settleAfter) {
        this.turn = { from: this.legYaw, to: realAim, t: 0, dur: timeFor(this.legYaw) }
      }
      if (this.turn) {
        const turn = this.turn
        turn.t = Math.min(turn.dur, turn.t + dt)
        const k = turn.t / turn.dur
        this.legYaw = wrapAngle(turn.from + wrapAngle(turn.to - turn.from) * smooth(k))
        if (k >= 1) {
          this.turn = null
          this.offFor = 0
        } else stepping = k || 1e-6
      }
    }
    if (!g.moving && !snap) {
      // standing, the chest leads the legs by at most `lead`
      const lead = GAIT.stand.lead
      this.aim = wrapAngle(this.legYaw + clamp(wrapAngle(this.aim - this.legYaw), -lead, lead))
    }
    const shown = this.aim
    const twist = clamp(wrapAngle(shown - this.legYaw), -GAIT.maxTwist, GAIT.maxTwist)
    return { clip, rate, loop: true, legYaw: this.legYaw, twist, aimYaw: shown, stepping, speed: g.speed }
  }
}

/** Turn an angle toward a target at up to `rate` radians per second (the body turns, never snaps). */
export function turnToward(current, target, rate, dt) {
  const d = wrapAngle(target - current)
  const step = rate * dt
  return Math.abs(d) <= step ? target : wrapAngle(current + Math.sign(d) * step)
}

// How far the chest turns away from the aim while a gun is held (radians; + is right shoulder back,
// left shoulder forward). A long gun is shouldered the way a rifleman stands, bladed to the target, so
// the left hand reaches the fore-grip; squared up, that arm can't get there across the chest and both
// hands bunch at the grip. A pistol is held square, pushed out from between the shoulders.
export const BLADE = 0.6
export function chestBlade({ holding = false, shouldered = false } = {}) {
  return holding && shouldered ? BLADE : 0
}


// Remote positions carry no grounded bit. Follow the floor through ramps and keep
// the airborne pose through zero vertical speed. The landing dip peaks after 65 ms.
export class JumpPose {
  air = false
  elapsed = 0
  impact = 0
  descent = 0

  step(gap, vy, dt, enabled = true) {
    const air = enabled && gap > 0.08 && (this.air || Math.abs(vy) > 1.2)
    if (air !== this.air) this.elapsed = 0
    else this.elapsed += dt
    if (!enabled || air) this.impact = 0
    else if (this.air) this.impact = clamp(Math.max(this.descent, -vy) / 5, 0, 1)
    this.descent = air ? Math.max(this.descent, -vy) : 0
    this.air = air
    const t = this.elapsed
    return this.impact * smooth(clamp(t < 0.065 ? t / 0.065 : (0.26 - t) / 0.195, 0, 1))
  }
}

// Use elapsed time rather than the number of snapshots. No vertical aim
// interpolation on a firing frame, when the barrel must follow the shot.
export function followPitch(previous, pitch, dt, fired) {
  if (previous == null || fired) return pitch
  return pitch + (previous - pitch) * Math.exp(-24 * dt)
}

export function followVelocity(previous, delta, dt) {
  return previous + (delta / dt - previous) * -Math.expm1(-GAIT.follow * dt)
}
