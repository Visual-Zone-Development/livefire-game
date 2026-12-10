// Full-screen moments: the pre-round count, round over, and spectating a teammate.
import { TEAM_COLORS } from '../core/teams.js'
import { TEAM_TEXT } from '../core/teams.js'
import { TUNING } from '../core/tuning.js'
import { CX, H, HUD, MIN_H, W, diamond, font, text } from './canvas.js'

// The round splashes share the menus' look (ui.js): a dark band across the middle, a small accent
// eyebrow, big letter-spaced caps.
function band(ctx, y, h, a = 0.72) {
  const g = ctx.createLinearGradient(0, 0, W, 0)
  g.addColorStop(0, 'rgba(7,11,19,0)')
  g.addColorStop(0.2, `rgba(7,11,19,${a})`)
  g.addColorStop(0.8, `rgba(7,11,19,${a})`)
  g.addColorStop(1, 'rgba(7,11,19,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, y, W, h)
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.fillRect(W * 0.2, y, W * 0.6, 1.5)
  ctx.fillRect(W * 0.2, y + h - 1.5, W * 0.6, 1.5)
}
function eyebrow(ctx, s, y, ts, color = HUD.accent) {
  ctx.save()
  ctx.font = font(700, 24, ts)
  ctx.letterSpacing = '5px'
  const w = ctx.measureText(s).width
  ctx.fillStyle = color
  ctx.fillRect(CX - w / 2 - 46, y - 3, 30, 5)
  ctx.fillRect(CX + w / 2 + 16, y - 3, 30, 5)
  ctx.restore()
  spaced(ctx, s, CX, y, { size: 24, color, ts, spacing: 5 })
}
function spaced(ctx, s, x, y, { size, weight = 700, color = HUD.ink, ts = 1, spacing = Math.round(size * 0.05) }) {
  ctx.save()
  ctx.letterSpacing = `${spacing}px`
  text(ctx, s, x, y, { size, weight, color, align: 'center', ts })
  ctx.restore()
}

export function drawSplash(ctx, d) {
  const s = d.splash, ts = d.ts
  ctx.save()
  ctx.translate(0, (H - MIN_H) / 2) // the bands keep their place round the middle on a taller screen
  if (s.kind === 'pre') {
    band(ctx, 128, 370)
    eyebrow(ctx, s.map.toUpperCase(), 170, ts)
    spaced(ctx, s.title, CX, 240, { size: s.title.length > 10 ? 80 : 100, ts })
    if (s.goal) text(ctx, s.goal, CX, 318, { size: 36, weight: 700, color: HUD.ink, align: 'center', ts })
    else {
      // the score in team colours
      text(ctx, `${s.sc[0]}`, CX - 46, 318, { size: 44, weight: 700, color: TEAM_TEXT.red, align: 'center', ts })
      text(ctx, '–', CX, 318, { size: 36, weight: 700, color: HUD.ink, align: 'center', ts })
      text(ctx, `${s.sc[1]}`, CX + 46, 318, { size: 44, weight: 700, color: TEAM_TEXT.blue, align: 'center', ts })
    }
    // the count in an angled frame, with the second running out under it
    const n = Math.ceil(s.t)
    const fx = CX - 52, fy = 372, fw = 104, fh = 88, sk = 12
    ctx.beginPath()
    ctx.moveTo(fx + sk, fy)
    ctx.lineTo(fx + fw + sk, fy)
    ctx.lineTo(fx + fw, fy + fh)
    ctx.lineTo(fx, fy + fh)
    ctx.closePath()
    ctx.fillStyle = 'rgba(244,246,250,0.95)'
    ctx.fill()
    ctx.fillStyle = HUD.accent
    ctx.fillRect(fx + 6, fy + fh + 8, fw * (s.t % 1 || 1), 5)
    ctx.font = font(700, 70, ts)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#0b111b'
    ctx.fillText(`${n}`, CX + sk / 2, fy + fh / 2 + 3)
    if (s.matchPoint) eyebrow(ctx, s.matchPoint, 540, ts, HUD.gold)
    if (s.hint) text(ctx, s.hint, CX, 620, { color: HUD.ink, align: 'center', ts })
  } else if (s.kind === 'engage') {
    ctx.globalAlpha = Math.min(1, s.t * 2)
    band(ctx, 200, 100, 0.55)
    spaced(ctx, 'ENGAGE', CX, 250, { size: 76, ts, spacing: 10 })
  } else if (s.kind === 'banner') {
    ctx.globalAlpha = Math.min(1, s.t * 2)
    spaced(ctx, s.text, CX, 290, { size: 44, color: s.color ?? HUD.ink, ts })
  } else if (s.kind === 'over') {
    band(ctx, 170, 360, 0.78)
    eyebrow(ctx, s.eyebrow, 206, ts)
    spaced(ctx, s.title, CX, 270, { size: 92, color: s.color, ts })
    text(ctx, s.why, CX, 340, { size: 30, weight: 600, color: HUD.ink, align: 'center', ts })
    for (let i = 0; i < s.pips; i++) {
      diamond(ctx, CX - 60 - i * 40, 420, 13, i < s.sc[0] ? TEAM_TEXT.red : null, TEAM_TEXT.red, 3)
      diamond(ctx, CX + 60 + i * 40, 420, 13, i < s.sc[1] ? TEAM_COLORS.blue : null, TEAM_TEXT.blue, 3)
    }
    text(ctx, `${s.sc[0]} – ${s.sc[1]}`, CX, 478, { size: 40, weight: 700, color: HUD.ink, align: 'center', ts })
    if (s.recap) text(ctx, s.recap, CX, 590, { size: 26, color: HUD.ink, align: 'center', ts })
  }
  ctx.restore()
}

/**
 * The banner while you're down: who you're watching; or, during the death cam with teammates still
 * up, who got you; or, with nobody left to watch, that your team is out.
 */
export function spectatingTitle({ watching, matesAlive, killer = null }) {
  if (watching) return `SPECTATING · ${watching}`
  if (!matesAlive) return 'YOUR TEAM IS DOWN'
  return killer ? `KILLED BY ${killer}` : "YOU'RE DOWN"
}

export function drawSpectating(ctx, d) {
  const s = d.spectating
  ctx.save()
  const g = ctx.createLinearGradient(0, 0, W, 0)
  g.addColorStop(0, 'rgba(5,10,18,0)')
  g.addColorStop(0.25, 'rgba(5,10,18,0.6)')
  g.addColorStop(0.75, 'rgba(5,10,18,0.6)')
  g.addColorStop(1, 'rgba(5,10,18,0)')
  ctx.fillStyle = g
  // low on the screen: clear of the body you are watching
  ctx.translate(0, H - MIN_H)
  ctx.fillRect(0, 640, W, 104)
  text(ctx, spectatingTitle(s), CX, 674, { size: 36, weight: 700, color: HUD.ink, align: 'center', ts: d.ts })
  if (s.hint) text(ctx, s.hint, CX, 718, { color: HUD.visor, align: 'center', ts: d.ts })
  ctx.restore()
}
