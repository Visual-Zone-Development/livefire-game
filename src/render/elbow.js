// Which way an elbow bends when a soldier's arm is bent onto the gun (soldier-rig.js #holdGun). Pure:
// plain [x, y, z] arrays, no Babylon. The movement clips were made for empty hands, so an elbow left
// to bend the way its clip had it folds the forearm across the chest; a rifle is held with both elbows
// below the gun and a little outside it. And how far the support arm's shoulder goes forward when
// the fore-grip is a long reach (shoulderShare).

/** How far each elbow goes down, out to its own side and back, relative to the way the soldier aims. */
export const ELBOW = {
  left: { down: 1, out: 0.55, back: 0.2 }, // the support arm: under the fore-grip, clear of the chest
  right: { down: 1, out: 0.75, back: 0.3 } // the trigger arm: chicken-winged a little, behind the grip
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/**
 * The unit direction an elbow bends toward, at right angles to `u` (the unit direction from the
 * shoulder to where the wrist is going). `yaw` is the way the soldier aims (0 = +z, a quarter turn = +x).
 */
export function elbowPole(side, u, yaw, table = ELBOW) {
  const k = table[side]
  const sign = side === 'left' ? -1 : 1
  const fwd = [Math.sin(yaw), 0, Math.cos(yaw)]
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)]
  const want = [0, 1, 2].map((i) => (i === 1 ? -k.down : 0) + right[i] * sign * k.out - fwd[i] * k.back)
  const along = dot(want, u)
  let pole = want.map((v, i) => v - u[i] * along)
  let len = Math.hypot(...pole)
  if (len < 1e-4) {
    // reaching straight along the wanted bend (straight down and out): bend out to the side instead
    const side2 = dot(right, u)
    pole = right.map((v, i) => (v - u[i] * side2) * sign)
    len = Math.hypot(...pole) || 1
  }
  return pole.map((v) => v / len)
}

/**
 * The support arm's shoulder (the collarbone, `LeftShoulder`) rolls forward toward the fore-grip
 * when the reach is long, as a rifleman's does, so the hand stays on the fore-grip instead of
 * sliding back along the gun. from..full: the reach (the wrist's distance from the shoulder joint,
 * as a share of the arm's length) over which it comes in; max: the most it turns (radians).
 */
export const SHOULDER = { from: 0.75, full: 1, max: 0.3 }

/**
 * How much of the turn from where the collarbone points to where the fore-grip is it takes (0..1).
 * `reach`: the wrist's distance from the shoulder joint over the arm's length; `angle`: the angle
 * (radians) between the collarbone and the line to the wrist.
 */
export function shoulderShare(reach, angle, k = SHOULDER) {
  if (!(reach > k.from) || !(angle > 1e-6)) return 0
  const t = Math.min(1, (reach - k.from) / (k.full - k.from))
  const eased = t * t * (3 - 2 * t)
  return Math.min(1, (eased * k.max) / angle)
}
