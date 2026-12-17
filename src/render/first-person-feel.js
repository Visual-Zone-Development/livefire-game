import { spring } from './spring.js'
import { TUNING } from '../core/tuning.js'

// Cosmetic movement only. Smooth the strength of each stride independently of
// the footfall clock, so a stop, jump or slide never chops a step in half.
export function stepWeight(previous, dt, state, fullAt) {
  const speed = Math.min(1, (state.speed ?? 0) / fullAt)
  const target = speed * (state.sliding ? 0.08 : state.ground ? 1 : 0.25)
  return target + (previous - target) * Math.exp(-dt * 15)
}

export function breathing(t, weight) {
  // A shorter inhale, longer release, with the shoulders trailing the chest.
  const phase = t * 1.58 + 0.19 * Math.sin(t * 0.81)
  const lift = Math.sin(phase) + 0.16 * Math.sin(2 * phase)
  return {
    lift: weight * 0.0034 * lift,
    side: weight * 0.0018 * Math.sin(phase - 1.1),
    roll: weight * 0.005 * Math.sin(phase - 0.55)
  }
}

const spill = {
  red: [0.38, -0.12, -0.17],
  blue: [-0.15, 0.04, 0.39],
  lamp: [0.28, 0.21, 0.12],
  core: [0.17, -0.04, 0.31]
}

// The nearest strip of each colour contributes once, even at a join. Sample
// distance to the actual luminous rectangle rather than its centre.
export function localLight(plan, eye) {
  const strength = { red: 0, blue: 0, lamp: 0, core: 0 }
  for (const l of plan.lights ?? []) {
    if (!spill[l.kind]) continue
    const dx = Math.max(0, eye.x - l.x1, l.x0 - eye.x)
    const dz = Math.max(0, eye.z - l.z1, l.z0 - eye.z)
    const dy = Math.max(0, eye.y - l.y1, l.y0 - eye.y)
    const k = Math.max(0, 1 - (dx * dx + dy * dy + dz * dz) / 12.25)
    strength[l.kind] = Math.max(strength[l.kind], k * k)
  }
  const rgb = [0.84, 0.91, 1]
  for (const kind in strength) {
    for (let i = 0; i < 3; i++) rgb[i] += strength[kind] * spill[kind][i]
  }
  return rgb
}

// Lower on a short outward arc, exchange models out of view, then draw through
// the remaining time. A single clock also handles a frame spanning the exchange.
export const EXCHANGE = 0.43
export function reverseSwap(t) {
  return t < EXCHANGE ? 1 - t * (1 - EXCHANGE) / EXCHANGE : (1 - t) * EXCHANGE / (1 - EXCHANGE)
}

export function swapPose(progress) {
  const exchange = EXCHANGE
  const draw = progress >= exchange
  const t = Math.min(1, Math.max(0, draw ? (1 - progress) / (1 - exchange) : progress / exchange))
  const lower = t * t * (3 - 2 * t)
  const arc = 4 * lower * (1 - lower)
  return { draw, lower, side: arc * 0.028, roll: arc * -0.13 }
}

// The support arm swings with the stride. Slide entry compresses the arms,
// then relaxes into a lower carry. The signed landing spring rebounds once.
export function carryPose(phase, stride, sprint, slide, dip, reduced) {
  const motion = reduced ? 0.25 : 1
  const swing = Math.sin(phase) * stride * sprint * motion
  const rise = Math.sin(2 * phase) * stride * sprint * motion
  const impact = dip * motion
  return {
    side: 0.022 * swing - 0.032 * slide,
    lift: 0.012 * rise - 0.036 * slide + 0.55 * impact,
    push: 0.018 * rise - 0.042 * slide + 0.26 * impact,
    pitch: 0.033 * rise - 0.78 * impact - 0.055 * slide,
    yaw: 0.072 * swing - 0.06 * slide,
    roll: -0.064 * swing + 0.28 * impact
  }
}

// Filter actual body velocity in world space. Turning in place already has
// its own look sway. The spring rates give a short pull on starts and stops.
const unit = x => Math.max(-1, Math.min(1, x))
export class CarryInertia {
  x = 0
  z = 0
  dx = 0
  dz = 0
  air = 0
  airRate = 0
  brace = 0
  braceRate = 0

  step(dt, s, [sprintRate, slideRate], zoom) {
    const { walk, jumpVel } = TUNING.move
    const vx = s.vx ?? 0, vz = s.vz ?? 0
    const scale = Math.max(walk, Math.hypot(vx, vz))
    ;[this.x, this.dx] = spring(this.x, this.dx, vx / scale, 260, dt)
    ;[this.z, this.dz] = spring(this.z, this.dz, vz / scale, 260, dt)
    const climb = s.ground ? 0 : unit((s.vy ?? 0) / jumpVel)
    ;[this.air, this.airRate] = spring(this.air, this.airRate, climb, s.ground ? 900 : 320, dt)

    // The stock settles into the shoulder just after the initial landing dip.
    if (s.landed > 0) this.braceRate += 18 * unit(s.landed / 10)
    ;[this.brace, this.braceRate] = spring(this.brace, this.braceRate, 0, 100, dt)

    const sin = Math.sin(s.yaw ?? 0), cos = Math.cos(s.yaw ?? 0)
    const strafe = this.x * cos - this.z * sin
    const pull = unit((this.dx * cos - this.dz * sin) / 7)
    const surge = unit((this.dx * sin + this.dz * cos) / 7)
    // Pose rates peak near 4/s. Entry braces the stock, exit brings
    // the muzzle back through a shallower arc.
    const run = unit(sprintRate / 4), slide = unit(slideRate / 4)
    const weight = (s.reducedShake ? 0.2 : 1) * (1 - Math.min(1, zoom))
    return {
      side: weight * (-0.024 * pull - 0.012 * strafe + 0.016 * run),
      push: weight * (-0.028 * surge - 0.023 * slide - 0.022 * this.brace),
      lift: weight * (-0.026 * this.air - 0.019 * this.brace - 0.025 * slide - 0.014 * Math.abs(run)),
      pitch: weight * (0.055 * this.air + 0.044 * surge + 0.072 * slide),
      yaw: weight * (-0.043 * pull + 0.055 * run),
      roll: weight * (0.079 * strafe + 0.035 * pull + 0.082 * slide - 0.05 * run)
    }
  }
}
