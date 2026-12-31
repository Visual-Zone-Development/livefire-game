// First-person choreography: the reload and the grenade throw as poses over time, plus the beats
// where sounds land. Pure numbers, no Babylon: viewmodel.js turns a pose into transforms.
//
//   reloadPose(r)     r 0..1 through the reload → { roll, pitch, drop, side, toMag, handOff: [x, y, z] }
//                       roll / pitch (rad), drop and side (rig units) move the gun; toMag 0..1 moves the left
//                       hand from the fore-grip to the magazine; handOff is added to the hand there.
//   throwPose(n)      n 0..1 through the throw → { drop, pitch, hand: [x, y, z], toHand, holding, elbow, release }
//                       hand: where the left hand goes, in the rig's own space (eye at the origin);
//                       toHand 0..1 how far it has left the gun for there; holding: a grenade is in it;
//                       elbow 0..1: how far the left elbow has swung back and out (FEEL.throwElbow).
//   beatsBetween(beats, a, b)   names of beats crossed going from a to b (for sounds)

/** Where the reload makes a sound: the mag coming out, going in, and the chamber or slap. */
export const RELOAD_BEATS = [
  ['magOut', 0.3],
  ['magIn', 0.7],
  ['chamber', 0.86]
]

import { FEEL, TUNING } from '../core/tuning.js'
import { clamp01 } from '../core/math.js'
const smooth = (t) => {
  t = clamp01(t)
  return t * t * (3 - 2 * t)
}
/** 0 → 1 over [a, b]. */
const ramp = (t, a, b) => smooth((t - a) / (b - a))

/**
 * The reload in beats (Halo / CoD style): tilt the gun toward you, the left hand goes to the mag and
 * pulls it, drops out of view with it (the gun dips to hide the swap), comes back and seats the new
 * one with a shove, returns to the fore-grip as the gun snaps back level.
 */
export function reloadPose(r) {
  if (!(r >= 0)) return { roll: 0, pitch: 0, drop: 0, side: 0, toMag: 0, handOff: [0, 0, 0] }
  r = clamp01(r)
  const tilt = ramp(r, 0, 0.15) * (1 - ramp(r, 0.84, 1))
  const toMag = ramp(r, 0.12, 0.28) * (1 - ramp(r, 0.74, 0.88))
  // the hand pulls the mag down and away, then brings the new one back up
  const away = ramp(r, 0.3, 0.45) * (1 - ramp(r, 0.52, 0.68))
  const seat = r > 0.66 && r < 0.76 ? Math.sin(((r - 0.66) / 0.1) * Math.PI) : 0 // the shove up
  const dip = ramp(r, 0.3, 0.42) * (1 - ramp(r, 0.6, 0.72))
  const snap = r > 0.84 && r < 0.95 ? Math.sin(((r - 0.84) / 0.11) * Math.PI) : 0 // the chamber
  return {
    roll: 0.6 * tilt,
    pitch: -0.12 * tilt + 0.16 * dip - 0.06 * snap,
    drop: -0.05 * tilt + 0.07 * dip,
    side: -0.06 * tilt,
    toMag,
    handOff: [-0.04 * away, -0.26 * away + 0.035 * seat, -0.05 * away]
  }
}

/** Where in the throw (0..1) the grenade leaves the hand: the wind-up's share of the whole throw. */
export const THROW_RELEASE = TUNING.grenade.windup / TUNING.grenade.throwTime

/**
 * The throw, fitted to the release (the grenade leaves TUNING.grenade.windup after the press, at
 * n = THROW_RELEASE): the hand comes up with the grenade and cocks back by the ear, whips forward to
 * arm's length and lets go there, then follows through low and comes back to the gun as it rises.
 * release (0..1) rises over the last of the whip, for the view's small follow-through.
 */
export function throwPose(n) {
  if (!(n >= 0)) return { drop: 0, pitch: 0, hand: [0, 0, 0], toHand: 0, holding: false, elbow: 0, release: 0 }
  n = clamp01(n)
  const R = THROW_RELEASE
  const down = ramp(n, 0, 0.1) * (1 - ramp(n, 0.65, 1)) // the gun dips a touch as the hand leaves it, then settles
  // an overhand throw: the hand comes up from beside the gun, draws back high by the ear, whips
  // forward and up to arm's length (the release), then follows through down and across the body
  const keys = [
    [0, [-0.25, -0.2, 0.5]],
    [R * 0.4, [-0.28, 0.08, 0.3]],
    [R * 0.62, [-0.25, 0.16, 0.24]],
    [R, [-0.09, 0.084, 0.76]],
    [R + 0.09, [0.025, -0.075, 0.86]],
    [R + 0.31, [-0.065, -0.34, 0.49]]
  ]
  let hand = keys[keys.length - 1][1]
  for (let k = 1; k < keys.length; k++) {
    if (n <= keys[k][0]) {
      const [t0, a] = keys[k - 1], [t1, b] = keys[k]
      // Accelerate into release, carry the wrist through it, then brake.
      const f = (n - t0) / (t1 - t0)
      const u = t1 === R ? f * f : t0 === R ? f * (2 - f) : smooth(f)
      hand = a.map((v, i) => v + (b[i] - v) * u)
      break
    }
  }
  const toHand = ramp(n, 0, 0.05) * (1 - ramp(n, 0.59, 0.91))
  const open = ramp(n, R - 0.04, R + 0.045) * (1 - ramp(n, R + 0.26, 0.9))
  return { open, twist: toHand * (0.38 - 0.98 * ramp(n, R - 0.08, R + 0.12)), drop: FEEL.throwGun.drop * down, pitch: FEEL.throwGun.pitch * down, hand, toHand, holding: n < R, elbow: toHand, release: ramp(n, R * 0.72, R) * (1 - ramp(n, R, R + 0.2)) }
}

/**
 * The first-person melee swing as keyframes (FEEL.melee in tuning.js, tunable live under ?debug), n from
 * 0 to 1 over TUNING.melee.swing: a short wind-up back and to the right, a fast drive forward and across
 * the middle with the gun turned side-on (the blow lands at the peak, n 0.4), a beat held there, then
 * back. Returns offsets for the gun: { side (left is -), lift, push (forward), pitch, yaw, roll }.
 */
const REST = { side: 0, lift: 0, push: 0, pitch: 0, yaw: 0, roll: 0 }
export function meleePose(n, keys = FEEL.melee) {
  if (!(n >= 0) || n >= 1) return { ...REST }
  let i = 0
  while (i < keys.length - 2 && n > keys[i + 1].t) i++
  const a = keys[i], b = keys[i + 1]
  const k = smooth((n - a.t) / (b.t - a.t))
  const out = {}
  for (const f of Object.keys(REST)) out[f] = (a[f] ?? 0) + ((b[f] ?? 0) - (a[f] ?? 0)) * k
  return out
}

export function beatsBetween(beats, a, b) {
  if (!(b >= 0)) return []
  const from = a >= 0 && a <= b ? a : -1 // a reload that just started (or restarted) counts from the top
  return beats.filter(([, at]) => at > from && at <= b).map(([name]) => name)
}

// The support hand plants as the body rises, presses down and comes back
// to the foregrip as the feet move onto the ledge (Body.#stepClamber).
export function clamberPose(t) {
  const reach = ramp(t, 0, 0.21) * (1 - ramp(t, 0.58, 0.96))
  const press = ramp(t, 0.12, 0.6)
  const pull = ramp(t, 0.46, 0.9)
  return {
    hand: [-0.21 - 0.055 * press, -0.065 - 0.38 * press, 0.72 - 0.12 * press - 0.2 * pull],
    toHand: reach, elbow: 0.42 * reach, open: reach, twist: -1.14 * reach,
    drop: (0.07 + 0.045 * press) * reach, pitch: (0.24 - 0.12 * pull) * reach, holding: false
  }
}
