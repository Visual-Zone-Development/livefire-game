// Where a soldier's feet go on ramps and steps (pure: no Babylon). The movement clips were made on
// flat ground, and the rules stand a body at the highest floor under its footprint, so on a ramp or at
// a step's edge the feet float or sink. After the clip, each foot is moved up or down by how far the
// floor under it is from the flat ground the clip assumed, and the pelvis drops just far enough for
// the lower leg to reach. soldier-rig.js does the bending (two-bone IK) from these numbers.
//
//   footPlan({ bodyY, legs: [{ hip, knee, foot, sole }, …], floorAt }) → { pelvis, feet: [{ offset, normal }] }
//     hip, knee, foot: where the clip left those joints; sole: the point the floor is read under
//     floorAt(x, z, maxY): the highest floor at a point, no higher than maxY (-Infinity for none)
//   followFloor(prev, bodyY, offset, dt) → the floor height that foot follows, eased across edges
//
// Points and vectors are [x, y, z], y up, metres.

export const FEET = {
  maxDrop: 0.45, // a floor further below the body than this is a drop-off: that foot isn't reached down
  maxRise: 0.3, // …or further above than this is a wall or the next step: not stepped onto
  maxPelvis: 0.35, // the most the pelvis drops
  reach: 0.98, // the share of its full length a leg straightens to
  probe: 0.12, // metres either side of the foot the slope is read from
  maxTilt: 0.62, // radians a foot tilts to the slope at most (a 1:2 ramp is 0.46)
  ease: 14, // per second: how fast a foot follows a change in the floor under it (no pop at an edge)
  fade: 0.15 // seconds to blend in and out (jumping, sliding, dying)
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const unit = (a) => {
  const l = len(a)
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : null
}

/**
 * How far a foot moves up (+) or down (−) from where the clip put it: the floor under it, measured
 * from the flat ground the clip assumed (the body's own height). 0 where the floor is out of range
 * (over a drop-off, against a wall) or there's none.
 */
export function footOffset(floorY, bodyY) {
  const o = floorY - bodyY
  if (!Number.isFinite(o) || o < -FEET.maxDrop || o > FEET.maxRise) return 0
  return o
}

/**
 * The floor's upward normal under a point, read from the heights either side of it. Flat where a
 * neighbouring height is out of range (the foot is at an edge: it stays level rather than tipping
 * over the step), and never steeper than FEET.maxTilt.
 */
export function slopeNormal(floorAt, x, z, bodyY) {
  const e = FEET.probe
  const maxY = bodyY + FEET.maxRise
  const h = [floorAt(x - e, z, maxY), floorAt(x + e, z, maxY), floorAt(x, z - e, maxY), floorAt(x, z + e, maxY)]
  const steepest = Math.tan(FEET.maxTilt) * 2 * e
  if (h.some((v) => !Number.isFinite(v)) || Math.abs(h[1] - h[0]) > steepest || Math.abs(h[3] - h[2]) > steepest) return [0, 1, 0]
  return unit([(h[0] - h[1]) / (2 * e), 1, (h[2] - h[3]) / (2 * e)])
}

/**
 * How far the pelvis drops (≤ 0) so no leg has to stretch past its reach to get its foot to its
 * target. Never further than the lower foot's own offset (the body sinks no more than the floor
 * does), nor than FEET.maxPelvis.
 */
export function pelvisDrop(legs, offsets) {
  let drop = 0
  for (let i = 0; i < legs.length; i++) {
    const { hip, knee, foot } = legs[i]
    const reach = (len(sub(knee, hip)) + len(sub(foot, knee))) * FEET.reach
    const flat = Math.hypot(foot[0] - hip[0], foot[2] - hip[2])
    // the highest the hip can be above the foot's target and still reach it
    const up = Math.sqrt(Math.max(0, reach * reach - flat * flat))
    const targetY = foot[1] + offsets[i]
    // a leg the clip already has straighter than that asks for no more than its own offset
    const allowed = Math.max(hip[1] - foot[1], up)
    drop = Math.min(drop, targetY + allowed - hip[1])
  }
  const lowest = Math.min(0, ...offsets)
  return Math.max(drop, lowest, -FEET.maxPelvis) + 0 // + 0: never -0
}

/** The whole plan for one frame: each foot's offset and floor normal, and the pelvis drop. */
export function footPlan({ bodyY, legs, floorAt }) {
  const feet = legs.map(({ sole }) => {
    const offset = footOffset(floorAt(sole[0], sole[2], bodyY + FEET.maxRise), bodyY)
    return { offset, normal: slopeNormal(floorAt, sole[0], sole[2], bodyY) }
  })
  return { pelvis: pelvisDrop(legs, feet.map((f) => f.offset)), feet }
}

/**
 * Which way the knee bends for a leg reaching from `hip` to `target`: the way the clip had it bent
 * (hip → knee), leaning forward (the way the legs face), at right angles to the leg's line. A
 * straight leg in the clip has no bend of its own, so forward decides.
 */
export function kneePole(hip, knee, target, forward) {
  const u = unit(sub(target, hip))
  if (!u) return forward
  const bend = sub(knee, hip)
  const want = [bend[0] + forward[0] * 0.25, bend[1] + forward[1] * 0.25, bend[2] + forward[2] * 0.25]
  const perp = (v) => {
    const k = dot(v, u)
    return unit([v[0] - u[0] * k, v[1] - u[1] * k, v[2] - u[2] * k])
  }
  return perp(want) ?? perp(forward) ?? perp([0, 0, 1]) ?? [1, 0, 0]
}

/**
 * The floor height a foot is following (world y), eased so the foot doesn't pop when it crosses an
 * edge. It is the floor's own height that is eased, not the foot's offset from the body: under a
 * planted foot the floor stays put while the body climbs, so that foot never lags behind the ramp.
 * prev null (the first frame) starts on the floor.
 */
export function followFloor(prev, bodyY, offset, dt) {
  const floor = bodyY + offset
  if (prev === null || prev === undefined) return floor
  const next = easeToward(prev, floor, FEET.ease, dt)
  return Math.max(bodyY - FEET.maxDrop, Math.min(bodyY + FEET.maxRise, next))
}

/** Ease a value toward a target at `rate` per second (frame-rate independent). */
export function easeToward(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-rate * dt))
}
