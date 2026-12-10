// The compass on the visor's brow (HUD.md, layout A): a shallow arc of heading ticks with N, E, S
// and W, a cyan diamond for each teammate still up and a red one for your killer's last position. It
// shows which way you face and where your team is, not where enemies are (no motion tracker:
// owner's call, 2026-11-17).
import { wrapAngle } from '../core/math.js'
import { CX, HUD, diamond, glowOn, text } from './canvas.js'

/**
 * The arc is a slice of a big circle centred far below the brow, as on the design canvas (cy, r: so
 * its top is 44 px down). arc: the angle of that circle from the middle to an end; span: the heading
 * (radians) that reaches an end; minor / major: degrees of heading between ticks.
 */
export const COMPASS = { cy: 1250, r: 1206, arc: (15 * Math.PI) / 180, span: Math.PI / 3, minor: 6, major: 30, tick: [6, 12], mate: 12, letter: 20 }
const LETTERS = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }
const GLOW = 'rgba(168,236,255,0.55)'

/** The point on the arc's circle at k (0 the middle, ±1 the ends), out px beyond the arc (negative: under it). */
function onArc(k, out = 0) {
  const a = k * COMPASS.arc
  return [CX + (COMPASS.r + out) * Math.sin(a), COMPASS.cy - (COMPASS.r + out) * Math.cos(a)]
}

/**
 * Where a bearing sits on the arc for a heading (both radians, 0 = north, clockwise).
 * → { x, y, k } with k 0 at the centre and ±1 at the ends, or null when it is behind you and
 * clamp is off; with clamp, something behind you rests at the nearer end.
 */
export function compassPoint(bearing, yaw, clamp = false) {
  let k = wrapAngle(bearing - yaw) / COMPASS.span
  if (Math.abs(k) > 1) {
    if (!clamp) return null
    k = Math.sign(k)
  }
  const [x, y] = onArc(k)
  return { x, y, k }
}

/** d.compass: { yaw, marks: [{ bearing, kind: 'mate' | 'ping' }] } */
export function drawCompass(ctx, d) {
  const c = d.compass
  if (!c) return
  const C = COMPASS
  ctx.save()
  ctx.lineCap = 'round'
  glowOn(ctx, GLOW, 5)
  // the arc itself: a hairline
  ctx.strokeStyle = HUD.line2
  ctx.globalAlpha = 0.45
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(CX, C.cy, C.r, -Math.PI / 2 - C.arc, -Math.PI / 2 + C.arc)
  ctx.stroke()
  // ticks standing on it, taller every 30°, and the four letters above
  for (let deg = 0; deg < 360; deg += C.minor) {
    const p = compassPoint((deg * Math.PI) / 180, c.yaw)
    if (!p) continue
    const big = deg % C.major === 0
    const [x1, y1] = onArc(p.k, C.tick[big ? 1 : 0])
    ctx.globalAlpha = big ? 0.8 : 0.4
    ctx.lineWidth = big ? 1.6 : 1
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(x1, y1)
    ctx.stroke()
    if (LETTERS[deg]) {
      const [lx, ly] = onArc(p.k, C.tick[1] + 12)
      ctx.globalAlpha = 1
      text(ctx, LETTERS[deg], lx, ly, { size: C.letter, weight: 700, color: HUD.line2, align: 'center', ts: d.ts })
    }
  }
  ctx.globalAlpha = 1
  // teammates still up: cyan diamonds hanging under the arc; your killer: a larger red one
  for (const m of c.marks ?? []) {
    const p = compassPoint(m.bearing, c.yaw, true)
    const [x, y] = onArc(p.k, -C.mate)
    if (m.kind === 'ping') diamond(ctx, x, y, 8, HUD.danger, HUD.halo, 1.5)
    else diamond(ctx, x, y, 6, HUD.line2, HUD.halo, 1)
  }
  ctx.restore()
}
