// How a live grenade looks from moment to moment (pure: no Babylon), for render/grenade-views.js
// and render/grenade-mesh.js: the band's blink and the halo round it as the fuse burns, and how it
// tumbles (by how fast it is really moving, so one lying still lies still).
import { clamp } from '../core/math.js'

/** The blink and the halo. rate: blinks a second, from → to over the fuse. last: the share of the fuse that is the final warning. */
export const NADE_LOOK = { rate: [3, 17], halo: [0.22, 0.6], last: 0.22, lastHalo: 0.95, lastSize: 1.5, spin: 2.6, rest: 0.4 }

/**
 * left: the share of the fuse still to burn (1 just thrown, 0 about to go). t: the clock (s).
 * → { on: the band is lit, halo: the halo's strength 0..1, size: the halo's scale }
 * It blinks faster as the fuse burns; in the last moment it stays lit and the halo swells, so
 * "about to go off" reads without counting blinks.
 */
export function fuseBlink(left, t) {
  const L = NADE_LOOK
  const k = 1 - clamp(left, 0, 1)
  if (1 - k <= L.last) return { on: true, halo: L.lastHalo, size: 1 + (L.lastSize - 1) * (1 - (1 - k) / L.last) }
  const on = Math.sin(t * (L.rate[0] + k * (L.rate[1] - L.rate[0])) * Math.PI * 2) > 0
  return { on, halo: on ? L.halo[1] : L.halo[0], size: 1 }
}

/** How fast a grenade tumbles (radians a second) at a speed (m/s): none once it has come to rest. */
export const tumbleRate = (speed) => (speed < NADE_LOOK.rest ? 0 : speed * NADE_LOOK.spin)
