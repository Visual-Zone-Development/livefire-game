// Medal badges: a struck metal crest with the medal's own mark on it (owner's pick, 2026-12-25). The
// popup in a match (notice.js) and the results screen (screens/results.js) draw the same ones.
//
//   drawBadge(ctx, 'triple', 38)                    the badge alone, centred on 0, 0
//   drawMedal(ctx, { id, name, count }, x, y, r, a, captionWidth)   on the results screen, with its name
import { HUD, font, glowOff, glowOn } from './canvas.js'

/** The metals: hi, mid and lo light the crest from above. The metal says how hard the medal was. */
const METAL = {
  bronze: { hi: '#ffd2a1', mid: '#c97a3d', lo: '#5a2d14' },
  silver: { hi: '#ffffff', mid: '#9db4c8', lo: '#3a4c5e' },
  gold: { hi: '#fff3c0', mid: '#f0aa22', lo: '#6d4306' },
  red: { hi: '#ffc9b8', mid: '#e8442a', lo: '#5d120a' },
  violet: { hi: '#f0e0ff', mid: '#9c62ff', lo: '#351a6e' }
}
/** Each medal's metal and mark. rounds: that many rounds side by side, one a kill. A new medal needs a line here. */
const STYLE = {
  'first-blood': { metal: 'red', mark: drop },
  double: { metal: 'silver', rounds: 2 },
  triple: { metal: 'gold', rounds: 3 },
  multi: { metal: 'violet', rounds: 4 },
  headhunter: { metal: 'silver', mark: sighted },
  grenadier: { metal: 'bronze', mark: grenade },
  beatdown: { metal: 'bronze', mark: fist },
  untouchable: { metal: 'gold', mark: shield },
  top: { metal: 'violet', mark: crown }
}

function outline(ctx, points) {
  ctx.beginPath()
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}
const crest = (r) => [[-0.86, -0.72], [-0.3, -0.72], [0, -1], [0.3, -0.72], [0.86, -0.72], [0.86, 0.2], [0.5, 0.72], [0, 1], [-0.5, 0.72], [-0.86, 0.2]].map(([x, y]) => [x * r, y * r])

// ---- the marks: each is centred on 0, 0 in the current fill and stroke; u is a tenth of its half size --------
function rounds(ctx, u, n) {
  const gap = n > 3 ? 4.3 : 5
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * gap
    outline(ctx, [[x - 1.6, 6], [x - 1.6, -2], [x, -6.5], [x + 1.6, -2], [x + 1.6, 6]].map(([a, b]) => [a * u, b * u]))
    ctx.fill()
  }
}
function drop(ctx, u) {
  ctx.beginPath()
  ctx.moveTo(0, -7 * u)
  ctx.bezierCurveTo(2 * u, -3 * u, 5 * u, -u, 5 * u, 2.4 * u)
  ctx.arc(0, 2.4 * u, 5 * u, 0, Math.PI)
  ctx.bezierCurveTo(-5 * u, -u, -2 * u, -3 * u, 0, -7 * u)
  ctx.fill()
}
/** A helmet between the four posts of a sight. */
function sighted(ctx, u) {
  ctx.beginPath()
  ctx.arc(0, 0, 4 * u, Math.PI, 0)
  for (const [x, y] of [[4, 3], [2, 4.6], [-2, 4.6], [-4, 3]]) ctx.lineTo(x * u, y * u)
  ctx.closePath()
  ctx.fill()
  ctx.fillRect(-0.8 * u, -8 * u, 1.6 * u, 2.6 * u)
  ctx.fillRect(-0.8 * u, 5.4 * u, 1.6 * u, 2.6 * u)
  ctx.fillRect(-8 * u, -0.8 * u, 2.6 * u, 1.6 * u)
  ctx.fillRect(5.4 * u, -0.8 * u, 2.6 * u, 1.6 * u)
}
export function grenade(ctx, u) {
  ctx.beginPath()
  ctx.arc(-0.6 * u, 1.6 * u, 4.7 * u, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(-2.4 * u, -5.4 * u, 3.6 * u, 3 * u)
  ctx.lineWidth = 1.9 * u
  ctx.beginPath()
  ctx.moveTo(u, -5.4 * u)
  ctx.lineTo(5 * u, -3.6 * u)
  ctx.lineTo(5.6 * u, 0.6 * u)
  ctx.stroke()
}
export function fist(ctx, u) {
  for (let i = 0; i < 4; i++) ctx.fillRect((-4.8 + i * 2.5) * u, -5 * u, 2 * u, 4 * u)
  ctx.fillRect(-4.8 * u, -0.4 * u, 9.5 * u, 5.2 * u)
  ctx.fillRect(-6.8 * u, 0, 2.4 * u, 3 * u)
}
function shield(ctx, u) {
  const face = [[0, -6.6], [5.6, -4.2], [4.6, 2.4], [0, 6.8], [-4.6, 2.4], [-5.6, -4.2]]
  ctx.lineWidth = 1.9 * u
  outline(ctx, face.map(([x, y]) => [x * u, y * u]))
  ctx.stroke()
  outline(ctx, face.map(([x, y]) => [x * u * 0.5, y * u * 0.52]))
  ctx.fill()
}
function crown(ctx, u) {
  outline(ctx, [[-6, 4.6], [-6.6, -3.4], [-3, 0], [0, -6], [3, 0], [6.6, -3.4], [6, 4.6]].map(([x, y]) => [x * u, y * u]))
  ctx.fill()
}

/** A medal's badge, r from its middle to its tips, centred on 0, 0. flash: 0..1, how white it is as it lands. */
export function drawBadge(ctx, id, r, flash = 0) {
  const s = STYLE[id] ?? STYLE.top, m = METAL[s.metal]
  const mark = () => (s.rounds ? rounds(ctx, r * 0.066, s.rounds) : s.mark(ctx, r * 0.066))
  ctx.save()
  ctx.lineJoin = 'miter'
  ctx.lineCap = 'butt'
  const rim = ctx.createLinearGradient(0, -r, 0, r)
  rim.addColorStop(0, m.hi)
  rim.addColorStop(0.45, m.mid)
  rim.addColorStop(1, m.lo)
  outline(ctx, crest(r))
  ctx.fillStyle = rim
  glowOn(ctx, 'rgba(0,0,0,0.7)', r * 0.3)
  ctx.fill()
  glowOff(ctx)
  // the struck face inside the rim: light from the top left, a hard line across it
  const face = ctx.createLinearGradient(-r, -r, r, r)
  face.addColorStop(0, m.mid)
  face.addColorStop(0.5, m.lo)
  face.addColorStop(1, m.mid)
  outline(ctx, crest(r * 0.83))
  ctx.fillStyle = face
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'
  ctx.lineWidth = r * 0.05
  ctx.stroke()
  // the mark: its shadow, then itself lit from above
  ctx.fillStyle = ctx.strokeStyle = 'rgba(0,0,0,0.55)'
  ctx.translate(0, r * 0.06)
  mark()
  ctx.translate(0, -r * 0.06)
  const lit = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.6)
  lit.addColorStop(0, '#ffffff')
  lit.addColorStop(1, m.hi)
  ctx.fillStyle = ctx.strokeStyle = lit
  mark()
  if (flash > 0) {
    outline(ctx, crest(r))
    ctx.fillStyle = `rgba(255,255,255,${flash})`
    ctx.fill()
  }
  ctx.restore()
}

/** A badge at x, y, growing in as a goes from 0 to 1. */
function growIn(ctx, id, x, y, r, a) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(0.6 + 0.4 * a, 0.6 + 0.4 * a)
  drawBadge(ctx, id, r)
  ctx.restore()
}

/** A medal on the results screen: its badge at x, y and its name (and how many) under it. ts: the text size. */
export function drawMedal(ctx, m, x, y, r, a, captionWidth, ts = 1) {
  ctx.save()
  ctx.globalAlpha *= a
  growIn(ctx, m.id, x, y, r, a)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 20, ts)
  ctx.fillStyle = HUD.ink
  ctx.fillText(m.count > 1 ? `${m.name} ×${m.count}` : m.name, x, y + r + 22, captionWidth)
  ctx.restore()
}

/** The same medal with its name beside the badge, a word to a line and how many on the last. x: its left edge; width: badge and name. */
export function drawMedalRow(ctx, m, x, y, r, a, width, ts = 1) {
  ctx.save()
  ctx.globalAlpha *= a
  growIn(ctx, m.id, x + r, y, r, a)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 20, ts)
  ctx.fillStyle = HUD.ink
  const lines = m.name.split(' ')
  if (m.count > 1) lines.length > 1 ? (lines[lines.length - 1] += ` ×${m.count}`) : lines.push(`×${m.count}`)
  const left = x + r * 2 + 6, step = 20 * ts * 0.9
  lines.forEach((line, i) => ctx.fillText(line, left, y + 1 + (i - (lines.length - 1) / 2) * step, width - r * 2 - 6))
  ctx.restore()
}
