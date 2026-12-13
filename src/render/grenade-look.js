// How a live grenade looks from moment to moment (pure: no Babylon), for render/grenade-views.js
// and render/grenade-mesh.js: the band's blink and the halo round it as the fuse burns, and how it
// tumbles (by how fast it is really moving, so one lying still lies still), and its streak.
import { clamp } from '../core/math.js'

/** The blink and the halo. rate: blinks a second, from → to over the fuse. last: the share of the fuse that is the final warning. */
export const NADE_LOOK = { rate: [3, 17], halo: [0.22, 0.6], last: 0.22, lastHalo: 0.95, lastSize: 1.5, spin: 2.6, rest: 0.4, trailStep: 0.05, trailMost: 30, near: [1.2, 3.5] }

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

/**
 * How many glowing dots of its streak a grenade leaves along a step from a to b ([x, y, z]): one every
 * trailStep metres, so the dots join up into a line at any speed or frame rate (at most trailMost), and
 * none for one lying still or a jump (a grenade first seen, or one far from where it was).
 */
export function trailDots(a, b, dt) {
  const L = NADE_LOOK
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  if (!(dt > 0) || d / dt < L.rest || d > 4) return 0
  return Math.min(L.trailMost, Math.max(1, Math.round(d / L.trailStep)))
}

/**
 * How much of its halo and glow a grenade shows at a distance from the camera (metres): none within near[0],
 * all of it from near[1]. Just thrown, it is 0.6 m from your eye, where its glow filled the screen with orange.
 */
export function nearFade(dist) {
  const [a, b] = NADE_LOOK.near
  return clamp((dist - a) / (b - a), 0, 1)
}
