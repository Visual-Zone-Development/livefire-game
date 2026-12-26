import { spring } from './spring.js'

// Seconds, relative width and emissive RGB. Leave a dark interval between automatic shots.
export const muzzleProfiles = {
  smg:        { life: 0.046, width: 0.82, rgb: [1, 0.81, 0.48] },
  sidearm:    { life: 0.054, width: 0.94, rgb: [1, 0.92, 0.71] },
  carbine:    { life: 0.05,  width: 0.72, rgb: [1, 0.96, 0.85] },
  ranger:     { life: 0.06,  width: 0.8,  rgb: [1, 0.95, 0.8] },
  anvil:      { life: 0.05,  width: 1.02, rgb: [1, 0.78, 0.45] },
  scattergun: { life: 0.083, width: 1.24, rgb: [1, 0.65, 0.31] },
  longshot:   { life: 0.07,  width: 0.64, rgb: [0.88, 0.96, 1] },
  hammer:     { life: 0.095, width: 1.12, rgb: [1, 0.72, 0.4] }
}

// A short intact flash before the shell peels away. Keep the first frame
// above zero so the shader selects its break branch even on a zero-dt frame.
export function breakProgress(elapsed) {
  return 0.001 + 0.999 * Math.min(1, Math.max(0, (elapsed - 0.3) / 0.7))
}

// Keep distant impacts readable as the shield rim shrinks to a few pixels.
export function shieldImpact(left, distance, floor) {
  const far = Math.max(0, Math.min(1, (distance - 10) / 18))
  return 1 - left * (1 - floor - 0.26 * far)
}

// Store the strike relative to the target so the wave stays on a moving soldier.
// Recharge has no event on the wire. A rising shield starts a single upward sweep.
export class ShieldWave {
  mode = 0
  phase = 0
  rising = false
  stress = 0

  sync(before, after, alive) {
    if (!alive || after < before) {
      this.rising = false
      if (!alive || this.mode === 2) this.mode = 0
    } else if (after > before && !this.rising) {
      this.rising = true
      this.mode = 2
      this.phase = 0
    }
  }

  hit(point, root, yaw = 0) {
    this.yaw = yaw
    this.mode = point ? 1 : 0
    this.phase = 0
    if (point) this.offset = [point[0] - root.x, point[1] - root.y, point[2] - root.z]
  }

  // Store the break separately. A follow-up armour hit can arrive before
  // the last cells have detached and must not move the fracture origin.
  breakAt(point, root, yaw = 0) {
    this.breakYaw = yaw
    this.breakOffset = point ? [point[0] - root.x, point[1] - root.y, point[2] - root.z] : [0, 1.14, 0]
  }

  writeOrigin(out, root, yaw, breaking) {
    const offset = breaking ? this.breakOffset : this.offset
    const angle = yaw - (breaking ? this.breakYaw : this.yaw)
    const c = Math.cos(angle), s = Math.sin(angle)
    out[0] = root.x + offset[0] * c + offset[2] * s
    out[1] = root.y + offset[1]
    out[2] = root.z + offset[2] * c - offset[0] * s
  }

  advance(dt) {
    if (!this.mode) return
    this.phase += dt / (this.mode === 1 ? 0.23 : 0.72)
    if (this.phase >= 1) this.mode = 0
  }
}

// Delayed bursts run on the same clock as the particles, including hit-stop.
export class BurstTimeline {
  pending = []

  after(seconds, emit) {
    this.pending.push({ seconds, emit })
  }

  advance(dt) {
    if (!this.pending.length || dt <= 0) return
    const events = this.pending
    this.pending = []
    for (const event of events) {
      event.seconds -= dt
      if (event.seconds <= 1e-8) event.emit()
      else this.pending.push(event)
    }
  }

  clear() {
    this.pending.length = 0
  }
}

// A swept point keeps fast fragments from tunnelling through cover between frames.
export function moveFragment(chip, map, dt) {
  const { p, v } = chip
  v[1] -= 15 * dt
  const speed = Math.hypot(...v)
  if (!speed || !dt) return
  const direction = v.map(x => x / speed)
  const hit = {}
  const distance = speed * dt
  const contact = map.ray(p, direction, distance, hit)
  for (let i = 0; i < 3; i++) p[i] += direction[i] * Math.min(distance, contact)
  if (!hit.n) return
  const normalSpeed = v.reduce((sum, x, i) => sum + x * hit.n[i], 0)
  for (let i = 0; i < 3; i++) {
    p[i] += hit.n[i] * 0.018
    v[i] = v[i] * 0.64 - hit.n[i] * normalSpeed
  }
  if (++chip.bounces >= 2) chip.life = Math.min(chip.life, 0.13)
}

export function animatePuff(system, frames = 32) {
  system.isAnimationSheetEnabled = true
  system.spriteCellWidth = system.spriteCellHeight = 128
  system.startSpriteCellID = 0
  system.endSpriteCellID = frames - 1
  system.spriteCellLoop = false
  system.spriteRandomStartCell = false
  system.spriteCellChangeSpeed = 1 // one traversal per lifetime
}

// Radians of upper-body recoil. A strike on the right shoulder pushes
// left. A hit without a contact point gets only the central response.
const impulse = { shield: 0.95, pop: 3.6, health: 2.3, head: 3.1 }
export class ImpactLean {
  back = 0
  side = 0
  turn = 0
  turnRate = 0
  helmet = 0
  helmetRate = 0
  backRate = 0
  sideRate = 0

  hit(kind, point, root, yaw, dir) {
    // A low strike moves the torso less. Only an exposed helmet hit
    // kicks the head back independently of the shoulders.
    const height = point && Number.isFinite(root.y) ? point[1] - root.y : 1.4
    const force = (impulse[kind] ?? 0) * Math.max(0.35, Math.min(1, height / 1.2))
    if (kind === 'head') this.helmetRate = Math.min(5, this.helmetRate + 4.5)
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    const lateral = point ? (point[0] - root.x) * cos - (point[2] - root.z) * sin : 0
    const offset = Math.max(-1, Math.min(1, lateral / 0.23))
    // Project the round's travel onto the legs' axes. Keep a small
    // shoulder deflection for off-centre hits, even from straight ahead.
    const back = dir ? -(dir[0] * sin + dir[2] * cos) : 1
    const side = dir ? 0.8 * (dir[0] * cos - dir[2] * sin) - 0.32 * offset : -offset
    // A glancing shot rolls one shoulder back. Use the horizontal
    // moment about the spine so a straight centre hit has no twist.
    if (point) {
      const dx = point[0] - root.x, dz = point[2] - root.z
      const moment = dir ? (dz * dir[0] - dx * dir[2]) / 0.23 : offset
      this.turnRate = Math.max(-4, Math.min(4, this.turnRate + force * Math.max(-1, Math.min(1, moment))))
    }
    this.backRate = Math.max(-4, Math.min(4, this.backRate + force * back))
    this.sideRate = Math.max(-3, Math.min(3, this.sideRate + force * side))
  }

  step(dt) {
    if (this.turn || this.turnRate) {
      ;[this.turn, this.turnRate] = spring(this.turn, this.turnRate, 0, 256, dt)
      this.turn = Math.max(-0.095, Math.min(0.095, this.turn))
      if (Math.abs(this.turn) + Math.abs(this.turnRate) < 0.0001) this.turn = this.turnRate = 0
    }
    if (this.helmet || this.helmetRate) {
      ;[this.helmet, this.helmetRate] = spring(this.helmet, this.helmetRate, 0, 484, dt)
      this.helmet = Math.min(0.11, this.helmet)
      if (this.helmet + Math.abs(this.helmetRate) < 0.0001) this.helmet = this.helmetRate = 0
    }
    if (!(this.back || this.side || this.backRate || this.sideRate)) return
    ;[this.back, this.backRate] = spring(this.back, this.backRate, 0, 324, dt)
    ;[this.side, this.sideRate] = spring(this.side, this.sideRate, 0, 324, dt)
    this.back = Math.max(-0.11, Math.min(0.11, this.back))
    this.side = Math.max(-0.08, Math.min(0.08, this.side))
    if (Math.abs(this.sideRate) + Math.abs(this.backRate) + Math.abs(this.back) + Math.abs(this.side) < 0.0001) {
      this.back = this.side = this.backRate = this.sideRate = 0
    }
  }
}

// Visual dimensions in metres. The rocket launcher has its own exhaust.
export const discharge = {
  smg:        { back: 0.34, length: 0.023, diameter: 0.010, smoke: 0.11, opacity: 0.18 },
  sidearm:    { back: 0.15, length: 0.027, diameter: 0.012, smoke: 0.14, opacity: 0.25 },
  carbine:    { back: 0.53, length: 0.041, diameter: 0.011, smoke: 0.14, opacity: 0.19 },
  ranger:     { back: 0.56, length: 0.048, diameter: 0.012, smoke: 0.17, opacity: 0.26 },
  anvil:      { back: 0.62, length: 0.046, diameter: 0.012, smoke: 0.15, opacity: 0.2 },
  scattergun: { back: 0.47, length: 0.056, diameter: 0.019, smoke: 0.23, opacity: 0.38 },
  longshot:   { back: 0.86, length: 0.059, diameter: 0.014, smoke: 0.21, opacity: 0.34 }
}

// Estimate the shield's outward normal from the contact on the torso.
// Compress the vertical axis so a shoulder hit still throws sparks sideways.
export function shieldDirection(point, chest) {
  if (!point || !chest) return null
  const x = point[0] - chest[0], y = (point[1] - chest[1]) * 0.32, z = point[2] - chest[2]
  const length = Math.hypot(x, y, z)
  return length > 0.01 ? [x / length, y / length, z / length] : null
}

// Bias sparks along the surface at grazing angles, away from it at normal incidence.
export function sparkDirection(normal, incoming) {
  const dot = incoming.reduce((sum, v, i) => sum + v * normal[i], 0)
  const dir = normal.map((v, i) => incoming[i] + (0.55 - dot) * v)
  const length = Math.hypot(...dir)
  return dir.map(v => v / length)
}

// Match the map kit. Bulkheads, ramps and barricades are metal, while
// the arena slab and structural walls shed a short cloud of pale debris.
const masonry = new Set(['floor', 'trench', 'wall', 'roof', 'tower'])
export function impactMaterial(kind) {
  return masonry.has(kind) ? 'masonry' : 'metal'
}
