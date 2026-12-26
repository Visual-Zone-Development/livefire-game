// First-person clips written as data: a gun's own reload as key poses over the reload's 0..1, for the
// gun, the left hand and the gun's moving parts (the nodes its model is built with, concept/guns/<code>.json),
// plus the beats where its sounds land. A gun without a clip of its own plays the shared reload
// (fpanim.js reloadPose). Pure numbers, no Babylon: viewmodel.js turns a pose into transforms.
//
//   reloadPose(r, code)   r 0..1 through the reload (or -1) → {
//                           yaw, pitch, roll (rad), drop, side, push (rig units): the gun's move;
//                           toMag 0..1: the left hand from the fore-grip to the magazine (and grab [x, y, z]
//                           from it: where on the magazine it holds it); handOff [x, y, z]
//                           added to it there; handTurn [pitch, yaw, roll]: the hand's turn there;
//                           handFlat 0..1: the hand laid open (finger-poses.js handWeights.left flat);
//                           handTwist (rad): the hand turned on about the gun's long axis, after handTurn;
//                           parts: { node: { pos: [x, y, z], rot: [pitch, yaw, roll], show } } offsets of the
//                           gun's moving parts in the gun's own axes (x right, y up, z toward the muzzle);
//                           show false hides a part, true shows it, null leaves it to the ammo }
//   reloadBeats(code)     [[name, at], ...]: where the reload's sounds land (sound/events.js reloadBeat)
//   rocketsShown(ammo)    which of the Hammer's two rockets show in its bores with this many in the clip
//   beltShown(ammo)       which lengths of the Anvil's belt still hang out of its box with this many left
//   firePose(t, code)     t seconds since the shot (or -1) → { yaw, pitch, roll, drop, side, push }: a gun's own
//                         firing kick laid over the springs (FEEL.recoil), or all zero for a gun without one
//
// A track is a list of keys [t, value], eased (smoothstep) from one key to the next and held before the
// first and after the last. A value is a number or a list of numbers; a `show` track steps instead.
import { reloadPose as sharedReload, RELOAD_BEATS } from './fpanim.js'
import { WEAPONS } from '../core/tuning.js'
import { clamp01 } from '../core/math.js'

const smooth = (t) => {
  t = clamp01(t)
  return t * t * (3 - 2 * t)
}

/** A track's value at t: eased between keys, held at the ends. */
export function sampleTrack(keys, t) {
  if (!keys?.length) return 0
  if (t <= keys[0][0]) return keys[0][1]
  for (let k = 1; k < keys.length; k++) {
    const [t1, b] = keys[k]
    if (t > t1) continue
    const [t0, a] = keys[k - 1]
    const u = smooth((t - t0) / (t1 - t0))
    return Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * u) : a + (b - a) * u
  }
  return keys[keys.length - 1][1]
}
/** A step track's value at t: the last key at or before t. */
function stepTrack(keys, t) {
  let v = null
  for (const [at, s] of keys) if (t >= at) v = s
  return v
}

const ZERO = [0, 0, 0]

/**
 * The Hammer's reload (2.5 s, WEAPONS.hammer.reload), the clip changed from the back. The launcher comes
 * off the shoulder, muzzle tipped up and turned so its rear sits low and right of centre, where you can
 * see it. The left hand closes on the clip's handle (the bright pull bar) and turns it a quarter turn to
 * unlock it, draws the spent clip back out of the tubes (the launcher lifts as it comes free), holds it
 * up a moment, its rocket bases toward you, and drops it away below. A fresh one comes
 * up (the launcher dips with its weight) and lines up behind the tubes; the hand opens flat on its back
 * face and shoves it home, bouncing off as the launcher kicks forward and settles. The hand takes the
 * handle again and turns it back to lock, swings down clear of the launcher and back under the sleeve, and the launcher comes back
 * up onto the shoulder from below. The clip's offsets are where the hand holds it: the hand follows the
 * clip.
 */
const CLIP_PATH = [
  [0.29, ZERO],
  [0.37, [0, 0.01, -0.14]], // drawn back out of the tubes
  [0.41, [-0.1, -0.01, -0.12]], // turned to show its side and both rocket bases, clear of the crosshair,
  [0.47, [-0.11, -0.02, -0.12]], // and held a moment, in view
  [0.54, [-0.16, -0.42, -0.26]], // then dropped away below, out of sight
  [0.58, [-0.16, -0.42, -0.26]],
  [0.62, [-0.11, -0.02, -0.12]], // the fresh one, up the way the spent one went
  [0.68, [-0.04, 0, -0.14]],
  [0.71, [0, 0.015, -0.13]], // and slid across behind the tubes
  [0.735, [0, 0.008, -0.1]], // lined up
  [0.77, ZERO] // shoved home
]
// Where the left hand holds on, from the clip's middle (GRIPS mag), and how it is turned there.
const AT_BAR = [0, -0.02, -0.08] // the handle (the pull bar)
const AT_FACE = [0, 0.03, -0.075] // the heel on the back plate between the rocket bases, above the handle
const HOLDING = [-1.4, 0, 0] // palm up under the clip, fingers over its rim
const PUSHING = [-1.2, 0.4, 0.4] // the palm flat on the back plate, the back of the glove toward you
const UNLOCKED = Math.PI / 2 // the handle turned a quarter turn, about the tubes' axis
const HAMMER_RELOAD = {
  gun: {
    yaw: [[0, 0], [0.16, 0.45], [0.86, 0.45], [1, 0]],
    pitch: [[0, 0], [0.16, -0.42], [0.35, -0.42], [0.39, -0.56], [0.43, -0.38], [0.47, -0.42], [0.58, -0.42], [0.64, -0.36], [0.72, -0.42], [0.77, -0.43], [0.785, -0.52], [0.82, -0.39], [0.85, -0.42], [0.875, -0.36], [0.96, 0]],
    roll: [[0, 0], [0.16, 0.3], [0.86, 0.3], [0.96, -0.025], [1, 0]],
    drop: [[0, 0], [0.07, 0.1], [0.16, -0.2], [0.2, -0.16], [0.26, -0.16], [0.3, -0.2], [0.35, -0.2], [0.39, -0.24], [0.43, -0.19], [0.47, -0.2], [0.58, -0.2], [0.64, -0.17], [0.72, -0.2], [0.81, -0.16], [0.87, -0.16], [0.94, 0.085], [1, 0]],
    side: [[0, 0], [0.16, 0], [0.88, 0], [1, 0]],
    push: [[0, 0], [0.16, 0.15], [0.77, 0.15], [0.785, 0.18], [0.82, 0.14], [0.85, 0.15], [0.93, 0.2], [0.975, 0]] // back to its distance first, then it rises (no lunge at you)
  },
  hand: {
    toMag: [[0.06, 0], [0.17, 1], [0.91, 1], [0.98, 0]],
    grab: [[0.71, AT_BAR], [0.735, AT_FACE], [0.79, AT_FACE], [0.82, AT_BAR]],
    turn: [[0.06, ZERO], [0.17, HOLDING], [0.71, HOLDING], [0.735, PUSHING], [0.79, PUSHING], [0.82, HOLDING], [0.91, HOLDING], [0.98, ZERO]],
    twist: [[0.19, 0], [0.24, UNLOCKED], [0.71, UNLOCKED], [0.735, 0], [0.79, 0], [0.82, UNLOCKED], [0.87, 0]], // turning the handle, with it
    flat: [[0.71, 0], [0.735, 0.6], [0.8, 0.6], [0.83, 0]], // opened, fingers together and a little curled, to shove the clip home
    // added to where the hand is: the bounce off the shove, and a drop down the clip's left edge, clear of
    // the launcher, on the way back to the sleeve
    off: [[0.77, ZERO], [0.8, [0, 0, -0.04]], [0.83, ZERO], [0.89, ZERO], [0.93, [-0.08, -0.12, 0]], [0.98, ZERO]]
  },
  parts: {
    clip: { pos: CLIP_PATH, rot: [[0.37, ZERO], [0.41, [0.6, -0.4, 0.3]], [0.47, [0.62, -0.42, 0.32]], [0.54, [0.7, 0, 0.4]], [0.58, [0.7, 0, 0.4]], [0.62, [0.6, -0.4, 0.3]], [0.71, ZERO]] },
    handle: { rot: [[0.19, ZERO], [0.24, [0, 0, UNLOCKED]], [0.82, [0, 0, UNLOCKED]], [0.87, ZERO]] },
    rocket_top: { show: [[0, null], [0.29, false], [0.77, true]] },
    rocket_bot: { show: [[0, null], [0.29, false], [0.77, true]] }
  },
  beats: [
    ['latch', 0.235], // the handle unlocks
    ['magOut', 0.3],
    ['magIn', 0.77],
    ['chamber', 0.87] // and locks
  ]
}

/**
 * The Hammer's shot (0.6 s): the launcher slams back into the shoulder and the tubes jump up and a little
 * right as the rocket leaves, hang there a beat, then sink back down past rest with the weight and settle.
 * Seconds, not a share: the shot is the same length whatever the gun's fire rate. In rig units and radians,
 * as the reload (push negative is back toward you; pitch negative is the muzzle up).
 */
const HAMMER_FIRE = {
  len: 0.6,
  gun: {
    push: [[0, 0], [0.035, -0.11], [0.12, -0.085], [0.32, 0.008], [0.6, 0]],
    pitch: [[0, 0], [0.04, -0.2], [0.14, -0.15], [0.36, 0.025], [0.6, 0]],
    roll: [[0, 0], [0.05, 0.07], [0.2, 0.03], [0.42, -0.012], [0.6, 0]],
    drop: [[0, 0], [0.045, -0.035], [0.18, -0.02], [0.38, 0.018], [0.6, 0]], // up with the kick, then down with the weight
    side: [[0, 0], [0.05, 0.022], [0.25, 0.01], [0.6, 0]],
    yaw: [[0, 0], [0.05, -0.035], [0.3, -0.01], [0.6, 0]]
  }
}

// Move the support
// hand relative to each grip, clear the housing on the way down, then let
// the palm open briefly as it presses home. Sound and motion share the keys.
function reloadClip({ out, seat, settle, roll, yaw, lift, reach, turn, twist = -0.18 }) {
  const pull = out + 0.14
  const ready = seat - 0.14
  const grip = out - 0.035
  return {
    beats: [['magOut', out], ['magIn', seat], ['chamber', settle]],
    parts: {},
    gun: {
      roll: [[0, 0], [grip, roll], [pull, roll * 0.8], [seat, roll], [settle, roll * 0.58], [1, 0]],
      yaw: [[0, 0], [out, yaw], [ready, yaw * 0.65], [seat, yaw], [1, 0]],
      pitch: [[0, 0], [grip, -0.14], [pull, -0.035], [seat - 0.025, -0.075],
        [seat + 0.025, -0.15], [settle, -0.055], [settle + 0.05, 0.018], [1, 0]],
      drop: [[0, 0], [out, -lift], [pull, -lift * 0.45], [seat - 0.02, -lift * 0.68],
        [seat + 0.025, -lift * 1.1], [settle, -lift * 0.3], [settle + 0.05, 0.008], [1, 0]],
      side: [[0, 0], [out, -0.05], [pull, -0.02], [seat, -0.055], [1, 0]],
      // A short forward impulse at magazine contact, then a smaller catch at lockup.
      push: [[0, 0], [out, -0.03], [pull, -0.055], [seat, -0.025],
        [seat + 0.022, -0.012], [seat + 0.067, -0.032], [settle, -0.04],
        [settle + 0.024, -0.047], [1, 0]]
    },
    hand: {
      toMag: [[0.08, 0], [grip, 1], [seat + 0.035, 1], [settle + 0.035, 0]],
      grab: [[0, ZERO]],
      off: [[0, ZERO], [out, ZERO], [pull, reach], [ready, [reach[0] * 0.5, reach[1], 0]],
        [seat, [0, 0.012, 0]], [seat + 0.035, ZERO], [1, ZERO]],
      twist: [[0.08, 0], [(0.08 + grip) / 2, twist], [grip, 0],
        [seat + 0.035, 0], [(seat + settle) / 2 + 0.035, twist * 0.8], [settle + 0.035, 0]],
      turn: [[0.08, ZERO], [grip, turn], [seat, turn], [settle + 0.035, ZERO]],
      flat: [[seat - 0.075, 0], [seat, 0.42], [settle, 0]]
    }
  }
}

// Keep the glove on the moving magazine. It clears the well vertically
// before the hand draws it out of view, then returns on the insertion line.
const SMG_RELOAD = reloadClip({ out: 0.26, seat: 0.65, settle: 0.83, roll: -0.54, yaw: -0.38, lift: 0.072, reach: ZERO, turn: [0.02, -0.08, -0.14] })
// Hold the receiver up through extraction. The seat gives it a short
// upward knock, then the shoulder catches the stock as the bolt closes.
SMG_RELOAD.gun.drop = [[0, 0], [0.22, -0.068], [0.37, -0.041], [0.57, -0.056],
  [0.63, -0.048], [0.67, -0.079], [0.73, -0.055], [0.9, 0.009], [1, 0]]
SMG_RELOAD.gun.pitch = [[0, 0], [0.22, -0.12], [0.39, -0.045], [0.63, -0.08],
  [0.675, -0.145], [0.78, -0.095], [0.9, 0.026], [1, 0]]
SMG_RELOAD.hand.twist = [[0.08, 0], [0.15, -0.24], [0.225, 0], [0.685, 0], [0.77, -0.19], [0.865, 0]]
SMG_RELOAD.parts.clip = { pos: [
  [0.26, ZERO], [0.32, [0, -0.066, 0]], [0.42, [-0.105, -0.33, -0.09]],
  [0.48, [-0.078, -0.315, -0.02]], [0.575, [0, -0.075, 0]], [0.65, ZERO]
] }
SMG_RELOAD.hand.off = [
  [0.08, ZERO], [0.15, [-0.05, -0.045, 0]], [0.225, ZERO],
  [0.63, ZERO], [0.65, [0, 0.009, 0]], [0.685, ZERO],
  [0.76, [-0.045, -0.045, 0]], [0.865, ZERO]
]

// The support hand drops to the magazine floor plate before extracting it.
// Keep it on the magazine until the palm taps it home.
const SIDEARM_RELOAD = reloadClip({ twist: -0.12, out: 0.22, seat: 0.61, settle: 0.79, roll: -0.64, yaw: -0.43, lift: 0.063, reach: ZERO, turn: [-0.18, 0.12, -0.3] })
SIDEARM_RELOAD.parts.clip = { pos: [
  [0.22, ZERO], [0.31, [0, -0.123, 0]], [0.365, [-0.05, -0.25, -0.045]],
  [0.445, [-0.07, -0.255, -0.02]], [0.515, [0, -0.134, 0]], [0.61, ZERO]
] }
SIDEARM_RELOAD.hand.off = [
  [0.08, ZERO], [0.14, [-0.026, -0.018, 0]], [0.185, ZERO],
  [0.595, ZERO], [0.61, [0, 0.008, 0]], [0.645, ZERO],
  [0.72, [-0.025, -0.016, 0]], [0.825, ZERO]
]

// Sweep outside the firing hand to reach the rear magazine.
const CARBINE_RELOAD = reloadClip({ twist: -0.26, out: 0.32, seat: 0.69, settle: 0.88, roll: -0.55, yaw: -0.46, lift: 0.085, reach: ZERO, turn: [0.05, -0.15, -1.04] })
CARBINE_RELOAD.parts.clip = { pos: [
  [0.32, ZERO], [0.38, [0, -0.09, 0]], [0.465, [-0.08, -0.26, -0.04]],
  [0.535, [-0.09, -0.26, 0]], [0.615, [0, -0.098, 0]], [0.69, ZERO]
] }
CARBINE_RELOAD.hand.off = [
  [0.08, ZERO], [0.195, [-0.115, -0.055, 0]], [0.285, ZERO],
  [0.67, ZERO], [0.69, [0, 0.009, 0]], [0.725, ZERO],
  [0.81, [-0.115, -0.055, 0]], [0.915, ZERO]
]

// The receiver lifts first, then the weight of the barrel pulls it past rest.
const SCATTER_FIRE = {
  len: 0.46,
  gun: {
    pitch: [[0, 0], [0.048, -0.078], [0.13, -0.037], [0.26, 0.016], [0.46, 0]],
    push: [[0, 0], [0.042, -0.036], [0.19, 0.007], [0.36, 0]],
    roll: [[0, 0], [0.065, -0.042], [0.22, 0.011], [0.4, 0]]
  }
}

const SCATTER_RELOAD = reloadClip({ twist: -0.21, out: 0.28, seat: 0.72, settle: 0.88, roll: -0.61, yaw: -0.34, lift: 0.081, reach: ZERO, turn: [0.07, -0.12, -1.05] })
// Offset the forward palm seat when the hand rotates onto the wide magazine.
SCATTER_RELOAD.hand.grab = [[0, [0, 0.01, -0.079]]]
SCATTER_RELOAD.parts.clip = { pos: [
  [0.28, ZERO], [0.35, [0, -0.085, 0]], [0.435, [-0.102, -0.30, -0.075]],
  [0.53, [-0.085, -0.29, -0.02]], [0.65, [0, -0.09, 0]], [0.72, ZERO]
] }
SCATTER_RELOAD.hand.off = [
  [0.08, ZERO], [0.165, [-0.088, -0.058, 0]], [0.245, ZERO],
  [0.70, ZERO], [0.72, [0, 0.011, 0]], [0.755, ZERO],
  [0.83, [-0.08, -0.048, 0]], [0.915, ZERO]
]

const LONGSHOT_RELOAD = reloadClip({ twist: -0.16, out: 0.34, seat: 0.74, settle: 0.9, roll: -0.46, yaw: -0.28, lift: 0.078, reach: ZERO, turn: [0.05, -0.09, -1.05] })
LONGSHOT_RELOAD.hand.grab = [[0, [0, 0.006, -0.022]]]
LONGSHOT_RELOAD.parts.clip = { pos: [
  [0.34, ZERO], [0.41, [0, -0.096, 0]], [0.49, [-0.09, -0.29, -0.07]],
  [0.56, [-0.08, -0.28, -0.04]], [0.66, [0, -0.09, 0]], [0.74, ZERO]
] }
LONGSHOT_RELOAD.hand.off = [
  [0.08, ZERO], [0.19, [-0.085, -0.05, 0]], [0.305, ZERO],
  [0.72, ZERO], [0.74, [0, 0.009, 0]], [0.775, ZERO],
  [0.86, [-0.085, -0.05, 0]], [0.935, ZERO]
]

// A long box magazine just ahead of the trigger: straight down out of the well, away, and back up the same line.
const RANGER_RELOAD = reloadClip({ twist: -0.2, out: 0.3, seat: 0.7, settle: 0.88, roll: -0.52, yaw: -0.31, lift: 0.08, reach: ZERO, turn: [0.06, -0.1, -1.04] })
RANGER_RELOAD.parts.clip = { pos: [
  [0.3, ZERO], [0.35, [0, -0.085, 0]], [0.41, [-0.08, -0.115, -0.02]], [0.45, [-0.08, -0.115, -0.02]], // clear of the well, and shown a moment
  [0.505, [-0.13, -0.38, -0.08]], [0.54, [-0.13, -0.38, -0.08]],
  [0.6, [-0.05, -0.15, 0]], [0.64, [0, -0.1, 0]], [0.7, ZERO]
] }
// The gun stays up while the magazine is out in view, and right of the crosshair throughout.
RANGER_RELOAD.gun.drop = [[0, 0], [0.3, -0.08], [0.45, -0.075], [0.55, -0.045], [0.68, -0.055], [0.725, -0.088], [0.88, -0.024], [0.93, 0.008], [1, 0]]
RANGER_RELOAD.gun.side = [[0, 0], [0.265, 0.045], [0.72, 0.045], [1, 0]]
RANGER_RELOAD.gun.pitch = [[0, 0], [0.265, -0.12], [0.44, -0.06], [0.675, -0.075], [0.725, -0.11], [0.88, -0.05], [0.93, 0.018], [1, 0]]
RANGER_RELOAD.parts.rounds = { show: [[0, null], [0.52, true]] } // the fresh magazine shows its rounds at the lips
// Then the hand goes up to the bolt's handle, takes hold and runs it forward: that is the last sound.
const BOLT_BACK = [-0.097, 0.15, -0.123], BOLT_HOME = [-0.097, 0.15, -0.087] // from the magazine's middle (GRIPS mag)
RANGER_RELOAD.hand.toMag = [[0.08, 0], [0.265, 1], [0.9, 1], [0.975, 0]]
RANGER_RELOAD.hand.grab = [[0.735, ZERO], [0.83, BOLT_BACK], [0.88, BOLT_HOME]] // with the bolt (actionTravel in weapon-detail.js)
RANGER_RELOAD.hand.turn = [[0.08, ZERO], [0.265, [0.06, -0.1, -1.04]], [0.735, [0.06, -0.1, -1.04]], [0.825, [-0.5, 0.9, 0.3]], [0.9, [-0.5, 0.9, 0.3]], [0.975, ZERO]]
RANGER_RELOAD.hand.twist = [[0.08, 0], [0.175, -0.2], [0.265, 0]]
RANGER_RELOAD.hand.flat = [[0.1, 0], [0.175, 0.3], [0.265, 0], [0.625, 0], [0.7, 0.42], [0.78, 0.2], [0.825, 0]]
RANGER_RELOAD.hand.off = [
  [0.08, ZERO], [0.175, [-0.065, -0.05, 0]], [0.265, ZERO],
  [0.68, ZERO], [0.7, [0, 0.009, 0]], [0.735, ZERO],
  [0.785, [-0.06, 0, -0.02]], [0.83, ZERO],
  [0.9, ZERO], [0.94, [-0.025, -0.01, 0]], [0.975, ZERO]
]

/**
 * The Anvil's reload (3.5 s), a belt change. The gun dips and the left hand comes off the fore-grip to the
 * feed cover, thumbs its latch and throws it open. The gun rolls up to show its left side while the hand
 * takes the spent box out to the left, with whatever belt it had left, and drops it. The fresh box comes up
 * into view under a full belt, which slides in over the tray, and the hand claps the cover shut on it: that
 * is what locks the gun.
 */
const COVER_OPEN = 0.9
/** The spot on the cover's left edge the hand holds, from the box's middle (GRIPS mag), with the cover turned this far open. */
function onCover(turn) {
  const [up, back] = [0.012, -0.258] // from the hinge (the cover node in concept/guns/anvil.json)
  const y = up * Math.cos(turn) - back * Math.sin(turn), z = up * Math.sin(turn) + back * Math.cos(turn)
  return [-0.045, 0.218 + y, 0.065 + z]
}
const AT_LATCH = [-0.045, 0.215, -0.225] // the hand's first touch, back at the yellow latch
const AT_BOX = [-0.02, -0.01, 0]
const PALM_IN = [-0.5, 0.9, 0.3] // the wrist turned in over the cover, so the hand shows past its own cuff
const ON_BOX = [0.05, -0.1, -0.5]
const BELT_HANGS = [0, 0, -1.1]
const ANVIL_RELOAD = {
  // low and pushed away while the hand is up at the cover, so the arm stays under the crosshair; lifted for the box
  gun: {
    roll: [[0, 0], [0.14, -0.2], [0.24, -0.2], [0.33, -0.42], [0.69, -0.42], [0.79, -0.2], [0.89, -0.2], [1, 0]],
    yaw: [[0, 0], [0.14, -0.24], [0.33, -0.36], [0.7, -0.36], [0.89, -0.2], [1, 0]],
    pitch: [[0, 0], [0.13, 0.15], [0.165, 0.17], [0.22, 0.11], [0.33, -0.08], [0.4, -0.03], [0.62, -0.05], [0.7, -0.08], [0.8, 0.14], [0.845, 0.2], [0.88, 0.13], [1, 0]],
    drop: [[0, 0], [0.13, 0.14], [0.22, 0.13], [0.33, 0], [0.4, -0.03], [0.62, -0.01], [0.7, -0.02], [0.8, 0.15], [0.845, 0.15], [0.88, 0.12], [1, 0]],
    side: [[0, 0], [0.13, 0.03], [0.33, 0.05], [0.62, 0.055], [0.7, 0.07], [0.8, 0.035], [1, 0]],
    push: [[0, 0], [0.13, 0.14], [0.22, 0.14], [0.33, 0.05], [0.69, 0.05], [0.71, 0.066], [0.8, 0.13], [0.87, 0.13], [0.97, 0]]
  },
  hand: {
    toMag: [[0.05, 0], [0.14, 1], [0.88, 1], [0.965, 0]],
    grab: [[0.16, AT_LATCH], [0.17, AT_LATCH], [0.205, onCover(0.42)], [0.3, AT_BOX], [0.71, AT_BOX], [0.8, onCover(COVER_OPEN)], [0.82, onCover(COVER_OPEN * 0.648)], [0.845, onCover(0)]],
    off: [[0.05, ZERO], [0.095, [-0.09, 0.03, 0]], [0.14, ZERO], [0.21, ZERO], [0.255, [-0.12, 0, 0]], [0.3, ZERO],
      [0.7, ZERO], [0.755, [-0.12, 0.02, 0]], [0.8, ZERO], [0.87, ZERO], [0.92, [-0.09, 0, 0]], [0.965, ZERO]],
    twist: [[0, 0]],
    turn: [[0.05, ZERO], [0.14, PALM_IN], [0.21, PALM_IN], [0.3, ON_BOX], [0.7, ON_BOX], [0.8, PALM_IN], [0.87, PALM_IN], [0.965, ZERO]],
    flat: [[0.77, 0], [0.81, 0.7], [0.87, 0.7], [0.91, 0]]
  },
  parts: {
    cover: { rot: [[0.16, ZERO], [0.205, [0.42, 0, 0]], [0.25, [COVER_OPEN + 0.08, 0, 0]], [0.28, [COVER_OPEN, 0, 0]], [0.8, [COVER_OPEN, 0, 0]], [0.82, [COVER_OPEN * 0.648, 0, 0]], [0.845, ZERO]] },
    // out to the left and back first, so the belt clears the tray and the barrel, then away; back the same way
    clip: {
      pos: [[0.34, ZERO], [0.4, [-0.11, 0.01, -0.045]], [0.46, [-0.15, -0.04, -0.06]], [0.52, [-0.2, -0.45, -0.1]], [0.56, [-0.2, -0.45, -0.1]], [0.62, [-0.15, -0.04, -0.06]], [0.655, [-0.1, 0.01, -0.03]], [0.69, ZERO]],
      rot: [[0.4, ZERO], [0.46, [0, 0.12, 0.16]], [0.52, [0.2, 0.2, 0.5]], [0.56, [0.2, 0.2, 0.5]], [0.62, [0, 0.12, 0.16]], [0.655, ZERO]]
    },
    // the fresh belt, once the spent box is out of sight
    belt_1: { show: [[0, null], [0.54, true]], rot: [[0.37, ZERO], [0.46, BELT_HANGS], [0.62, BELT_HANGS], [0.68, ZERO]] }, // its loose end hangs until it is laid in the tray
    belt_2: { show: [[0, null], [0.54, true]] }, belt_3: { show: [[0, null], [0.54, true]] }
  },
  beats: [['latch', 0.165], ['magOut', 0.345], ['magIn', 0.685], ['chamber', 0.845]]
}

export const FP_CLIPS = {
  smg: { reload: SMG_RELOAD },
  sidearm: { reload: SIDEARM_RELOAD },
  carbine: { reload: CARBINE_RELOAD },
  ranger: { reload: RANGER_RELOAD },
  anvil: { reload: ANVIL_RELOAD },
  scattergun: { reload: SCATTER_RELOAD, fire: SCATTER_FIRE },
  longshot: { reload: LONGSHOT_RELOAD },
  hammer: { reload: HAMMER_RELOAD, fire: HAMMER_FIRE }
}

const STILL_GUN = { yaw: 0, pitch: 0, roll: 0, drop: 0, side: 0, push: 0 }

export function firePose(t, code) {
  const clip = FP_CLIPS[code]?.fire
  if (!clip || !(t >= 0) || t >= clip.len) return STILL_GUN
  const out = {}
  for (const k of Object.keys(STILL_GUN)) out[k] = clip.gun[k] ? sampleTrack(clip.gun[k], t) : 0
  return out
}

// Receiver movement follows the same contact times as the reload sounds.
// Use seconds for the mechanical impacts so a long reload still clicks shut.
function impulse(age) {
  if (age <= 0 || age >= 0.105) return 0
  return age < 0.03 ? smooth(age / 0.03) : smooth((0.105 - age) / 0.075)
}

const REST = { yaw: 0, pitch: 0, roll: 0, drop: 0, side: 0, push: 0, toMag: 0, grab: ZERO, handOff: ZERO, handTurn: ZERO, handFlat: 0, handTwist: 0 }

export function reloadPose(r, code) {
  const clip = FP_CLIPS[code]?.reload
  if (!clip) return { ...REST, parts: {}, ...sharedReload(r) }
  if (!(r >= 0)) return { ...REST, parts: {} }
  r = clamp01(r)
  const g = clip.gun
  const parts = {}
  for (const [name, p] of Object.entries(clip.parts)) {
    parts[name] = { pos: p.pos ? sampleTrack(p.pos, r) : ZERO, rot: p.rot ? sampleTrack(p.rot, r) : ZERO, show: p.show ? stepTrack(p.show, r) : null }
  }
  const toMag = sampleTrack(clip.hand.toMag, r)
  // The launcher already has a separate latch and two-handed shove.
  const duration = code === 'hammer' ? 0 : WEAPONS[code].reload
  const beat = Object.fromEntries(clip.beats)
  const release = impulse((r - beat.magOut) * duration)
  const seat = impulse((r - beat.magIn) * duration)
  const lock = impulse((r - beat.chamber) * duration)
  const weight = code === 'sidearm' ? 1.2 : code === 'longshot' ? 0.72 : 1
  const off = clip.hand.off ? sampleTrack(clip.hand.off, r) : ZERO
  return {
    yaw: sampleTrack(g.yaw, r),
    pitch: sampleTrack(g.pitch, r) + weight * (0.024 * release - 0.018 * seat + 0.015 * lock),
    roll: sampleTrack(g.roll, r) + weight * (0.035 * release - 0.028 * seat),
    drop: sampleTrack(g.drop, r),
    side: sampleTrack(g.side, r),
    push: sampleTrack(g.push, r) + weight * (0.009 * seat - 0.012 * lock),
    toMag,
    grab: sampleTrack(clip.hand.grab, r),
    // the hand holds the clip: it goes where the clip goes, plus its own moves
    handOff: (parts.clip?.pos ?? ZERO).map((v, i) => v + off[i]),
    handTurn: sampleTrack(clip.hand.turn, r),
    handFlat: clip.hand.flat ? sampleTrack(clip.hand.flat, r) : 0,
    handTwist: clip.hand.twist ? sampleTrack(clip.hand.twist, r) : 0,
    parts
  }
}

export function reloadBeats(code) {
  return FP_CLIPS[code]?.reload.beats ?? RELOAD_BEATS
}

/** The Hammer fires its top rocket first: with one left, only the bottom one shows. */
export function rocketsShown(ammo) {
  return { rocket_top: ammo >= 2, rocket_bot: ammo >= 1 }
}

/** The Anvil's last twelve rounds are the belt you can see: it runs up out of the box four at a time. */
export function beltShown(ammo) {
  return { belt_1: ammo >= 1, belt_2: ammo >= 5, belt_3: ammo >= 9 }
}
