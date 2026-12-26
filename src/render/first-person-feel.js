import { spring } from './spring.js'
import { FEEL, TUNING } from '../core/tuning.js'

// Come back on target quickly for a shot or zoom. Keep the slower arc
// for ordinary stops. A burst braces the arms until the last round clears.
export function sprintPose(x, v, dt, running, zoom, fireT) {
  const k = FEEL.springs
  const ready = zoom > 0 || (fireT >= 0 && fireT < 0.14)
  return spring(x, v, running && !ready ? 1 : 0, ready ? k.ready : running ? k.pose : k.sprintExit, dt)
}

export function firingBrace(t) {
  if (t < 0 || t >= 0.26) return 0
  const u = Math.max(0, (t - 0.1) / 0.16)
  return 1 - u * u * (3 - 2 * u)
}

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

// Filter actual body velocity in world space. Turning in place already has
// its own look sway. The spring rates give a short pull on starts and stops.
const unit = x => Math.max(-1, Math.min(1, x))
export class CarryInertia {
  x = 0
  z = 0
  dx = 0
  dz = 0
  barrelX = 0
  barrelZ = 0
  barrelDX = 0
  barrelDZ = 0
  air = 0
  airRate = 0
  brace = 0
  braceRate = 0

  step(dt, s, [sprintRate, slideRate], zoom, heft = 1, firing = 0) {
    const { walk, jumpVel } = TUNING.move
    const vx = s.vx ?? 0, vz = s.vz ?? 0
    const scale = Math.max(walk, Math.hypot(vx, vz))
    // Lower natural frequency for a heavier barrel. The slower response
    // also extends the return after braking, without changing movement.
    const stiffness = 260 / heft
    ;[this.x, this.dx] = spring(this.x, this.dx, vx / scale, stiffness, dt)
    ;[this.z, this.dz] = spring(this.z, this.dz, vz / scale, stiffness, dt)
    // The grip leads the barrel when planting a foot. Drive both springs
    // from the same world velocity so a turn in place adds no strafe.
    const barrel = 132 / (heft * heft)
    ;[this.barrelX, this.barrelDX] = spring(this.barrelX, this.barrelDX, vx / scale, barrel, dt)
    ;[this.barrelZ, this.barrelDZ] = spring(this.barrelZ, this.barrelDZ, vz / scale, barrel, dt)
    const climb = s.ground ? 0 : unit((s.vy ?? 0) / jumpVel)
    ;[this.air, this.airRate] = spring(this.air, this.airRate, climb, s.ground ? 900 : 320, dt)

    // The stock settles into the shoulder just after the initial landing dip.
    if (s.landed > 0) this.braceRate += 18 * unit(s.landed / 10)
    ;[this.brace, this.braceRate] = spring(this.brace, this.braceRate, 0, 100, dt)

    const sin = Math.sin(s.yaw ?? 0), cos = Math.cos(s.yaw ?? 0)
    const strafe = this.x * cos - this.z * sin
    const pull = unit(heft * (this.dx * cos - this.dz * sin) / 7)
    const surge = unit(heft * (this.dx * sin + this.dz * cos) / 7)
    // Pose rates peak near 4/s. Entry braces the stock, exit brings
    // the muzzle back through a shallower arc.
    const run = unit(sprintRate / 4), slide = unit(slideRate / 4)
    const trail = (this.x-this.barrelX)*cos - (this.z-this.barrelZ)*sin
    const plant = Math.abs(trail)
    const vault = s.clamber >= 0 ? Math.sin(Math.PI * s.clamber) : 0
    const weight = (s.reducedShake ? 0.2 : 1) * (1 - Math.min(1, zoom))
    const grip = weight * (1 - 0.54 * firing)
    return {
      side: grip * (-0.021 * pull - 0.011 * strafe + 0.016 * run + 0.045 * vault),
      push: grip * (-0.028 * surge - 0.023 * slide - 0.025 * this.brace - 0.026 * plant),
      lift: grip * (-0.033 * this.air - 0.021 * this.brace - 0.025 * slide - 0.014 * Math.abs(run) - 0.023 * plant),
      pitch: grip * (0.07 * this.air - 0.037 * this.brace + 0.044 * surge + 0.072 * slide),
      yaw: grip * (-0.024 * pull - 0.085 * trail + 0.036 * run),
      roll: grip * (0.058 * strafe + 0.032 * pull + 0.076 * trail - 0.16 * vault + 0.082 * slide - 0.05 * run)
    }
  }
}


// Heavier barrels trail the footfall longer, with less lateral swing and a
// longer wrist recovery. How each is carried in a sprint is FEEL.sprint.
const handling = {
  smg:        { delay: 0.38, swing: 1,    brace: 0.075, recovery: 0.18 },
  sidearm:    { delay: 0.23, swing: 1.12, brace: 0.065, recovery: 0.14 },
  carbine:    { delay: 0.48, swing: 0.88, brace: 0.058, recovery: 0.19 },
  ranger:     { delay: 0.56, swing: 0.8,  brace: 0.075, recovery: 0.26 },
  anvil:      { delay: 0.8,  swing: 0.58, brace: 0.05,  recovery: 0.32 },
  scattergun: { delay: 0.61, swing: 0.79, brace: 0.12,  recovery: 0.31 },
  longshot:   { delay: 0.74, swing: 0.67, brace: 0.095, recovery: 0.36 },
  hammer:     { delay: 0.85, swing: 0.52, brace: 0.08,  recovery: 0.44 }
}

export function wristBrace(code, age, toMag, toHand) {
  const { brace, recovery } = handling[code] ?? handling.smg
  if (age <= 0 || age >= recovery) return 0
  return brace * Math.sin(Math.PI * age / recovery) * (1 - toMag) * (1 - toHand)
}

export function weaponCarry(code, phase, stride, sprint, slide, dip, reduced, breath, sprintRate, zoom = 0) {
  const h = handling[code] ?? handling.smg
  const run = FEEL.sprint.guns[code] ?? FEEL.sprint.guns.smg
  const add = FEEL.sprint.swing
  const impact = dip * (reduced ? 0.25 : 1)
  const weight = (reduced ? 0.25 : 1) * (1 - zoom * 0.85)
  const step = stride * weight * h.swing
  const pace = stride * weight * run.stride * sprint // the sprint's own share of the swing
  const swing = Math.sin(phase - h.delay)
  // Fast compression under the leading foot, slower recovery. Keep the
  // second harmonic small so a sprint still reads at phone frame rates.
  const contact = phase * 2 - h.delay - 0.17
  const rise = 0.82 * Math.cos(contact) + 0.18 * Math.cos(2 * contact)
  const transition = unit(sprintRate / 4) * weight
  // Coming out of a sprint, pull the stock inward as the muzzle rises.
  // Fade the tuck before the weapon reaches its firing pose.
  const tuck = Math.max(0, -transition) * Math.min(1, sprint * 3)
  // Dip on the way down and up, never once it's in the shoulder.
  const gather = FEEL.sprint.gather * Math.abs(transition) * Math.min(1, sprint * 3)
  return {
    side: swing * (step * 0.012 + pace * add.side) - sprint * 0.046 - 0.032 * slide - 0.016 * tuck,
    lift: -(step + rise * step) * 0.007 - pace * add.lift * rise - sprint * run.lower - gather - 0.036 * slide + 0.55 * impact,
    push: rise * (0.012 * step - pace * add.push) + breath.lift * 0.9 - sprint * run.tuck - 0.024 * Math.max(0, transition) - 0.018 * tuck - 0.042 * slide + 0.26 * impact,
    pitch: rise * (0.018 * step + pace * add.pitch) - breath.lift * 1.55 + sprint * run.pitch + 0.048 * transition - 0.78 * impact - 0.055 * slide,
    yaw: swing * (0.022 * step + pace * add.yaw) - sprint * run.yaw - 0.06 * slide,
    roll: Math.cos(phase) * (0.027 * step + pace * add.roll) + sprint * run.roll + 0.28 * impact + 0.066 * tuck
  }
}

// Your view at a run, on the same step clock as the arms and the footsteps
// (phase grows by pi a step): down just after each boot lands, and over toward
// the foot that's taking the weight. Position and lean only, never aim.
export function strideView(phase, weight) {
  const { drop, sway, lean } = FEEL.sprint.view
  const over = Math.sin(phase + 0.35) * weight
  return {
    lift: -drop * weight * (0.5 + 0.5 * Math.cos(2 * phase - 0.7)),
    side: sway * over,
    roll: -lean * over
  }
}

// Reuse the visor timers. Impacts travel from glove to wrist, recharge returns
// in the opposite direction. No duplicate meshes or extra render passes.
export function armEnergy(fx, wrist) {
  if (!fx) return 0
  const wave = (remaining, delay) => {
    const u = (1 - remaining - delay) / 0.72
    return u > 0 && u < 1 ? 4 * u * (1 - u) : 0
  }
  const delay = wrist ? 0.19 : 0
  if (fx.broke > 0.5) return wave(fx.broke * 2 - 1, delay)
  const hit = Math.min(fx.shield?.t ?? 0, 1 - (fx.shield?.rise ?? 0))
  return Math.max(0.64 * wave(hit, delay), 0.48 * wave(fx.full ?? 0, wrist ? 0 : 0.19))
}
