import { WEAPONS } from '../core/tuning.js'
import { reloadBeats } from './fp-clips.js'

// Screen centre in millimetres, width, yaw and pitch. The Hammer already
// has a left-facing bezel. Other displays sit behind the action, below the sight.
export const INSTRUMENTS = {
  smg:        { at: [0, 98, -167], width: 33, yaw: 0, pitch: 0, recessed: true, slide: 0.043, cycle: 0.063 },
  sidearm:    { at: [0, 39, -151], width: 29, yaw: 0, pitch: 0, recessed: true, slide: 0.039, cycle: 0.115 },
  carbine:    { at: [0, 110, -256], width: 32, yaw: 0, pitch: 0, recessed: true, slide: 0.042, cycle: 0.058 },
  ranger:     { at: [0, 103, -159], width: 32, yaw: 0, pitch: 0, recessed: true, slide: 0.036, cycle: 0.13 },
  anvil:      { at: [0, 112, -159], width: 32, yaw: 0, pitch: 0, recessed: true, slide: 0.034, cycle: 0.08 },
  scattergun: { at: [0, 87, -276], width: 29, yaw: 0, pitch: 0, recessed: true, slide: 0.064, cycle: 0.19 },
  longshot:   { at: [0, 82, -427], width: 34, yaw: 0, pitch: 0, recessed: true, slide: 0.062, cycle: 0.32 },
  hammer:     { at: [-105, 8, -300], width: 48, yaw: Math.PI / 2, pitch: 0, cycle: 0 }
}

export function counterState(code, ammo) {
  const capacity = WEAPONS[code].mag
  const count = Number.isFinite(ammo) ? Math.max(0, Math.min(capacity, Math.floor(ammo))) : capacity
  return { digits: String(count).padStart(2, '0'), low: count <= capacity * 0.2, bars: Math.ceil(count * 8 / capacity) }
}

// Short rearward stroke, then a slower return. Longshot opens on the
// chamber sound. An empty action stays open until the reload's chamber beat.
export function actionTravel(code, age, ammo, reload, dt = 0) {
  const duration = INSTRUMENTS[code].cycle
  if (!duration) return 0
  if (reload >= 0) {
    const close = reloadBeats(code).find(([name]) => name === 'chamber')[1]
    const pull = ammo === 0 ? 1 : Math.max(0, Math.min(1, (reload - close + 0.13) / 0.08))
    return pull * Math.max(0, Math.min(1, (close - reload) / 0.05))
  }
  const t = (age - (code === 'longshot' ? 0.19 : 0)) / duration
  // A phone frame can span the entire rearward stroke. Show its peak once
  // when crossed, then resume the normal return on the next frame.
  if (t >= 0.28 && t - dt / duration < 0.28) return 1
  if (age < 0 || t >= 1) return ammo === 0 ? 1 : 0
  if (t <= 0) return 0
  if (t < 0.28) return Math.sin(t / 0.28 * Math.PI / 2)
  return ammo === 0 ? 1 : 0.5 + 0.5 * Math.cos((t - 0.28) / 0.72 * Math.PI)
}
