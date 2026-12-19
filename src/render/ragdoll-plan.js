// The shapes behind the ragdolls, kept pure (no Babylon) so tests can check them. physics.js turns
// them into Havok bodies.
//
//   RAGDOLL                  the body parts: which bones each capsule spans and drives, and joints
//   rampSlab(ramp, thick)    a tilted box whose top face is the ramp's surface (for colliders)
//   stillUp({ hips, head })  whether a dead body still reads as up (heights above its feet, metres)
//   blastFling(rel, radius)  how a blast that kills throws the body: { dir, power, lift, spin }

/**
 * Capsules between two bones of the Meshy rig. `drive` is the bone the part moves; bones in between
 * (the spine, shoulders, hands, feet) keep their pose relative to it. `extend` lengthens a capsule
 * past its end bone, to cover a hand or foot. Joints: 'ball' turns any way, 'hinge' bends one way.
 */
export const RAGDOLL = [
  { name: 'torso', from: 'Hips', to: 'neck', r: 0.16, mass: 22, drive: 'Hips' },
  { name: 'head', from: 'neck', to: 'head_end', r: 0.11, mass: 5, drive: 'neck', parent: 'torso', joint: 'ball' },
  { name: 'armL', from: 'LeftArm', to: 'LeftForeArm', r: 0.055, mass: 3, drive: 'LeftArm', parent: 'torso', joint: 'ball' },
  { name: 'foreL', from: 'LeftForeArm', to: 'LeftHand', r: 0.05, mass: 2, drive: 'LeftForeArm', parent: 'armL', joint: 'hinge', extend: 0.1 },
  { name: 'armR', from: 'RightArm', to: 'RightForeArm', r: 0.055, mass: 3, drive: 'RightArm', parent: 'torso', joint: 'ball' },
  { name: 'foreR', from: 'RightForeArm', to: 'RightHand', r: 0.05, mass: 2, drive: 'RightForeArm', parent: 'armR', joint: 'hinge', extend: 0.1 },
  { name: 'thighL', from: 'LeftUpLeg', to: 'LeftLeg', r: 0.075, mass: 8, drive: 'LeftUpLeg', parent: 'torso', joint: 'ball' },
  { name: 'shinL', from: 'LeftLeg', to: 'LeftFoot', r: 0.06, mass: 4, drive: 'LeftLeg', parent: 'thighL', joint: 'hinge', extend: 0.06 },
  { name: 'thighR', from: 'RightUpLeg', to: 'RightLeg', r: 0.075, mass: 8, drive: 'RightUpLeg', parent: 'torso', joint: 'ball' },
  { name: 'shinR', from: 'RightLeg', to: 'RightFoot', r: 0.06, mass: 4, drive: 'RightLeg', parent: 'thighR', joint: 'hinge', extend: 0.06 }
]

import { sub, cross, normalize as norm, clamp } from '../core/math.js'

/**
 * A ramp as a tilted box: its top face lies on the ramp's surface. Returns the box centre, its
 * three axes (unit vectors for the box's local x, y and z: a proper rotation, y is the surface
 * normal) and its full size along each.
 */
export function rampSlab(r, thick = 0.3) {
  const alongX = r.rise.endsWith('x')
  const up = r.rise.startsWith('+')
  // The ramp's top edge, low end to high end, along its middle line.
  const mx = (r.x0 + r.x1) / 2
  const mz = (r.z0 + r.z1) / 2
  const low = alongX ? [up ? r.x0 : r.x1, r.y0, mz] : [mx, r.y0, up ? r.z0 : r.z1]
  const high = alongX ? [up ? r.x1 : r.x0, r.y1, mz] : [mx, r.y1, up ? r.z1 : r.z0]
  const slope = norm(sub(high, low))
  const side = alongX ? [0, 0, 1] : [1, 0, 0]
  let normal = norm(cross(side, slope))
  if (normal[1] < 0) normal = normal.map((v) => -v)
  // Box axes: x along the slope, y the normal, z across, made right-handed (det +1).
  const ax = slope
  const ay = normal
  const az = cross(ax, ay)
  const length = Math.hypot(...sub(high, low))
  const width = alongX ? r.z1 - r.z0 : r.x1 - r.x0
  const mid = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2]
  const center = [mid[0] - ay[0] * thick / 2, mid[1] - ay[1] * thick / 2, mid[2] - ay[2] * thick / 2]
  return { center, axes: [ax, ay, az], size: [length, thick, width] }
}

/**
 * How high above its feet a dead body may keep its hips and head and still read as down (metres).
 * Standing: hips about 1, head about 1.5. Crouched: hips 0.6, head about 1.1. Down: both under 0.4.
 * A body slumped sitting against cover keeps its head under the line.
 */
export const UPRIGHT = { hips: 0.7, head: 0.95 }

/**
 * Issue #1: a dead body that still reads as up, standing or crouched (its hips or its head at that
 * height), looks alive. Heights are null when the bone isn't there; then only the other one counts.
 */
export function stillUp({ hips = null, head = null }, up = UPRIGHT) {
  return (hips !== null && hips > up.hips) || (head !== null && head > up.head)
}

/**
 * A body killed by a blast is thrown high and tumbling, Halo-style (owner, 2026-12-13, from a reference
 * clip): right by it, about 3 m up (3.5 m at the very centre); at the edge of its reach, under a metre. Speeds in m/s, spin in rad/s,
 * each from the edge of the blast (first) to its centre (second). Ragdolls fall at objectGravity (22 m/s²).
 */
export const BLAST_FLING = { out: [3.5, 6], up: [4.5, 12.5], spin: [3, 8] }

/**
 * rel: from the blast to the body's feet [x, y, z] (metres); radius: the blast's reach. Returns the push
 * for its ragdoll: dir (a unit vector along the floor, away from the blast), power (m/s along it), lift
 * (m/s up) and spin (rad/s), all stronger the closer it was. Straight under or over it, it goes up alone.
 */
export function blastFling(rel, radius, F = BLAST_FLING) {
  const flat = Math.hypot(rel[0], rel[2])
  const k = 1 - clamp(Math.hypot(...rel) / radius, 0, 1)
  const at = (r) => r[0] + (r[1] - r[0]) * k
  return {
    dir: flat > 1e-3 ? [rel[0] / flat, 0, rel[2] / flat] : [0, 0, 0],
    power: at(F.out),
    lift: at(F.up),
    spin: at(F.spin)
  }
}

// The torso tips along the blow. Keep some yaw variation and let a
// vertical blast tumble about either horizontal axis.
export function fallSpin([x, , z], spin, random = Math.random) {
  const horizontal = Math.hypot(x, z)
  const turn = () => (2 * random() - 1) * spin
  if (horizontal < 0.1) return [turn(), turn(), turn()]
  return [spin * z / horizontal, 0.45 * turn(), -spin * x / horizontal]
}
