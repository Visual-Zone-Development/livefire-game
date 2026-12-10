// Small maths shared by the rules, the bots and the drawing code (pure). Vectors are [x, y, z] arrays;
// yaw 0 faces +z and turns toward +x (facing = [sin yaw, cos yaw] in x, z), pitch is up from level.

/** An angle brought into -π..π. */
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
export const clamp01 = (t) => clamp(t, 0, 1)
export const lerp = (a, b, t) => a + (b - a) * t
/** Ease out (cubic): fast at the start, settling at the end. t is clamped to 0..1. */
export const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3

/** Distance across the floor (ignoring height) between two points with x and z. */
export const flatDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/** Yaw and pitch that look from one point to another. */
export function anglesTo(from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2]
  return [Math.atan2(dx, dz), Math.atan2(dy, Math.hypot(dx, dz))]
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export function normalize(a) {
  const l = Math.hypot(a[0], a[1], a[2])
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** A random number in -1..1 from a 0..1 source. */
export const rndSigned = (rnd = Math.random) => rnd() * 2 - 1
