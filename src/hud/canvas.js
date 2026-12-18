// What every HUD piece draws with: the drawing space, the palette, the font and small shapes.

// The drawing space in game units. It is at least MIN_W × MIN_H (1280 × 800, what everything is
// designed at) and grows to the window's shape, so the game fills the screen with no bars: a 16:9
// window is 1422 × 800, a 4:3 one 1280 × 960. game.js calls setSpace when the window changes. These
// are live: read W, H, CX and CY when you draw, never at module load, and place things from the
// edge or the centre they belong to (W - 48, CX, H - 48), not at fixed numbers.
export const MIN_W = 1280
export const MIN_H = 800
export let W = MIN_W
export let H = MIN_H
export let CX = W / 2
export let CY = H / 2
/** The window changed shape: the space is now w × h (never under the minimum). */
export function setSpace(w, h) {
  W = Math.max(MIN_W, w)
  H = Math.max(MIN_H, h)
  CX = W / 2
  CY = H / 2
}
// The cover-art look (as the menus, ui.js): white type and marks, the cover's orange-red as the accent,
// frosted-glass plates with angled edges. visor is the HUD's main mark colour (white now; it was cyan).
export const HUD = {
  visor: '#f4f6fa', dim: 'rgba(244,246,250,0.5)', faint: 'rgba(244,246,250,0.14)', shield: '#dbe9ff', health: '#ffb347',
  danger: '#ff4d5e', friend: '#7fe08a', reticle: '#d9f6ff', frame: 'rgba(168,236,255,0.7)', line2: '#a8ecff', energy: '#9fe4ff', ink: '#f4f6fa', gold: '#ffc845', core: '#f6f3ea', halo: 'rgba(5,10,18,0.85)',
  accent: '#ff5a3c', glass: 'rgba(10,15,24,0.55)', line: 'rgba(255,255,255,0.16)'
}
const FONT = "'Rajdhani', 'Arial Narrow', system-ui, sans-serif"
export const font = (weight, px, ts = 1) => `${weight} ${Math.round(px * ts)}px ${FONT}`

export function text(ctx, s, x, y, { size = 24, weight = 600, color = HUD.visor, align = 'left', ts = 1, base = 'middle' } = {}) {
  ctx.font = font(weight, size, ts)
  ctx.textAlign = align
  ctx.textBaseline = base
  ctx.lineWidth = 4
  ctx.strokeStyle = HUD.halo
  ctx.lineJoin = 'round'
  ctx.strokeText(s, x, y)
  ctx.fillStyle = color
  ctx.fillText(s, x, y)
}
export function diamond(ctx, x, y, s, fill, stroke = fill, lw = 2) {
  ctx.beginPath()
  ctx.moveTo(x, y - s)
  ctx.lineTo(x + s, y)
  ctx.lineTo(x, y + s)
  ctx.lineTo(x - s, y)
  ctx.closePath()
  if (fill) (ctx.fillStyle = fill), ctx.fill()
  if (stroke) (ctx.strokeStyle = stroke), (ctx.lineWidth = lw), ctx.stroke()
}
// Separate from the 3D glow layer. Each tick and shield cell otherwise
// triggers a separate canvas blur even when the world is on Performance.
let hudGlow = true
export function setHudGlow(on) {
  hudGlow = on
}
export function glowOn(ctx, c = 'rgba(0,0,0,0.45)', b = 6) {
  if (!hudGlow) return
  ctx.shadowColor = c
  ctx.shadowBlur = b
}
/** A parallelogram leaning right by skew over its height (the menus' angled edge). */
export function slant(ctx, x, y, w, h, skew = 6) {
  ctx.beginPath()
  ctx.moveTo(x + skew, y)
  ctx.lineTo(x + w + skew, y)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
}
/** A frosted-glass plate with one corner cut (cut: 'tr' top right, 'tl' top left). */
export function plate(ctx, x, y, w, h, { cut = 'tr', c = 16, fill = HUD.glass, stroke = HUD.line } = {}) {
  ctx.save()
  ctx.beginPath()
  if (cut === 'tl') {
    ctx.moveTo(x + c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + c)
  } else {
    ctx.moveTo(x, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h)
  }
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}
export const glowOff = (ctx) => { if (hudGlow) ctx.shadowBlur = 0 }
export const fmt = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`
