// Controller aiming: the stick's response curve, and Halo-style aim assist (friction and a gentle
// magnetism). Pure: game.js feeds it the stick, your aim and the targets, and applies the result.
// None of it applies to a mouse: mouse look stays raw.
//
//   const look = stickLook(state, aimX, aimY, dt)          → { x, y } in -1..1 (curved, accelerated)
//   const a = aimAssist({ mode, eye, yaw, pitch, targets, map, code, moving, enabled })
//   a.friction  multiply your look speed by this (1 = none)
//   a.pull      [dyaw, dpitch] radians per second toward the target
import { TUNING, AIM } from './tuning.js'
import { wrapAngle, clamp01 } from './math.js'
import { hitboxes, assistRange } from './weapons.js'

// Integral of smoothstep, including the full-speed portion after the ramp.
function turnArea(t, A) {
  const elapsed = Math.max(0, t - A.accelDelay)
  const u = Math.min(1, elapsed / A.accelTime)
  return A.accelTime * u ** 3 * (1 - u / 2) + Math.max(0, elapsed - A.accelTime)
}

/** The stick, shaped: radial dead zone, response curve, and acceleration at full turn. */
export function stickLook(state, sx, sy, dt, A = AIM) {
  const mag = Math.hypot(sx, sy)
  if (mag <= A.deadzone) {
    state.full = 0
    return { x: 0, y: 0 }
  }
  const n = Math.min(1, (mag - A.deadzone) / (1 - A.deadzone))
  // A little linear response just outside the dead zone for small corrections.
  const shaped = n ** A.curve + 0.12 * n * (1 - n) ** 3
  const x = (sx / mag) * shaped
  const y = (sy / mag) * shaped
  // A small release margin keeps stick noise from repeatedly restarting a turn.
  // Reversing or letting go immediately hands control back to the base curve.
  const dir = Math.sign(sx)
  const held = state.full > 0 && state.dir === dir
  const turning = held ? n > 0.90 && Math.abs(sx) > 0.74 : n > 0.95 && Math.abs(sx) > 0.8
  state.full = turning ? (held ? state.full : 0) + dt : 0
  state.dir = dir
  const mean = turning && dt > 0
    ? (turnArea(state.full, A) - turnArea(state.full - dt, A)) / dt : 0
  const release = Math.min(clamp01((n - 0.90) / 0.05), clamp01((Math.abs(sx) - 0.74) / 0.06))
  const ramp = mean * release
  return { x: x * (1 + A.accelBoost * ramp), y }
}

/**
 * Aim assist for one frame. targets: [{ x, y, z, crouch }] (enemies, alive). It works toward the
 * nearest point of each target's upright line (stomach to head), so it never moves your aim up or
 * down a body. Only with a
 * controller, only when enabled, only toward targets in range and in clear sight.
 */
export function aimAssist({ mode, enabled = true, eye, yaw, pitch, targets, map, code = 'smg', moving = false, zoomed = false }, base = AIM) {
  const none = { friction: 1, pull: [0, 0], target: null }
  if (mode !== 'gamepad' || !enabled) return none
  const range = assistRange(code, zoomed) // the Longshot unscoped and the Hammer: none at all
  if (!(range > 0)) return none
  const A = zoomed && base.scoped?.[code] ? { ...base, ...base.scoped[code] } : base // a gun's own numbers while zoomed
  let best = null
  for (const t of targets) {
    // The assist works toward the body's upright line, from the stomach to the middle of the head,
    // not toward one point: wherever on it you aim (the head, say) is yours to keep, and only what
    // lies off the line is slowed or pulled. Aiming at one chest point dragged a headshot back down.
    const chest = t.y + (t.crouch || t.slide ? TUNING.body.crouchChest : TUNING.body.chest)
    const dx = t.x - eye[0], dz = t.z - eye[2]
    const flat = Math.hypot(dx, dz)
    const lowPitch = Math.atan2(chest - A.spanBelow - eye[1], flat)
    const highPitch = Math.atan2(hitboxes(t).head[1] - eye[1], flat)
    const wantPitch = Math.max(lowPitch, Math.min(highPitch, pitch)) // the nearest height on the line to where you aim
    const point = [t.x, eye[1] + Math.tan(wantPitch) * flat, t.z]
    const dy = point[1] - eye[1]
    const dist = Math.hypot(flat, dy)
    if (dist > range || dist < 0.5) continue
    const wantYaw = Math.atan2(dx, dz)
    const ey = wrapAngle(wantYaw - yaw)
    const ep = wantPitch - pitch
    const err = Math.hypot(ey, ep)
    const size = Math.atan(A.targetRadius / dist) // the target's angular radius
    if (err > size * A.frictionScale + A.magnetCone) continue
    if (map && !map.clear(eye, point)) continue
    if (!best || err < best.err) best = { err, ey, ep, size, dist }
  }
  if (!best) return none
  // Blend out inside the existing assist boundary so crossing a silhouette
  // while strafing doesn't switch the stick speed in a single frame.
  const edge = best.size * A.frictionScale
  const u = clamp01((best.err / edge - 0.65) / 0.35)
  const friction = A.friction + (1 - A.friction) * u * u * (3 - 2 * u)
  const res = { friction, pull: [0, 0], target: best }
  // Magnetism only while something is moving: it helps you track, it never aims for you.
  if (moving && best.err > best.size * 0.25) {
    const fade = clamp01((edge + A.magnetCone - best.err) / Math.max(A.magnetCone, 1e-6))
    const k = fade * Math.min(1, A.magnetRate / Math.max(best.err * 8, 1e-6))
    res.pull = [best.ey * 8 * k, best.ep * 8 * k]
  }
  return res
}

export { AIM } // it lives in tuning.js with the other numbers

/**
 * How much stick (and arrow-key) look slows at a zoom level: zoom^-power, the gun's own power if it
 * has one while zoomed (the Longshot's scope slows more than a 2× sight does).
 */
export const zoomLookScale = (code, zoom, A = AIM) => (zoom > 1 ? zoom ** -(A.scoped?.[code]?.lookPower ?? A.zoomPower) : 1)

/** The Controller page's settings and their defaults (game.js fills them in, menus.js shows them). */
export const PAD_DEFAULTS = { padLook: 5, padLookY: 5, padZoomLook: 5, padAccel: 'normal', deadzone: Math.round(AIM.deadzone * 100) }

/**
 * How fast the stick turns you at full deflection, in radians a second (before aim assist and turn
 * acceleration), from the Controller settings in data: horizontal and vertical look speed (1..10;
 * 5 = TUNING.look.lookSpeed across, pitchShare of it up and down), and while zoomed, the scope's
 * slow-down (zoomLookScale) times the zoomed look speed (5 = as it is).
 */
export function padLookRates(data, code, zoom, A = AIM) {
  const setting = (key) => (data[key] ?? PAD_DEFAULTS[key]) / 5
  const base = TUNING.look.lookSpeed * (zoom > 1 ? zoomLookScale(code, zoom, A) * setting('padZoomLook') : 1)
  return { yaw: base * setting('padLook'), pitch: base * TUNING.look.pitchShare * setting('padLookY') }
}

/**
 * Up and down against across for the mouse and the arrow keys, from the Controls page's "Up and down
 * speed" (1..10, data.lookY): 5 keeps today's feel (the mouse 1:1, the keys at pitchShare), 10 is
 * twice that, 1 a fifth.
 */
export const lookYScale = (data) => (data?.lookY ?? 5) / 5

/** The stick's shaping (stickLook's A) with your dead zone and look acceleration, written into out. */
export function stickShape(data, out = { ...AIM }, A = AIM) {
  out.deadzone = (data.deadzone ?? PAD_DEFAULTS.deadzone) / 100
  out.accelBoost = A.accelBoost * (A.accelLevels[data.padAccel] ?? 1)
  return out
}
