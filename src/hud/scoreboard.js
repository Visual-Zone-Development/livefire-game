import { TEAMS, TEAM_TEXT } from '../core/teams.js'
import { CX, H, HUD, fmt, text } from './canvas.js'

// Keep team order stable. Elimination adds the surviving helmets outside each score.
export const SCORE = { get y() { return H - 62 }, clock: 32, label: 20, num: 31, sq: 58, gap: 180, helm: 25, helmW: 20 }
let HELMET = null, VISOR = null
function helmet(ctx, x, y, colour, alive) {
  HELMET ??= new Path2D('M1.5 12V8C1.5 3.8 4.8 1 9 1s7.5 2.8 7.5 7v4l-2.6 5.5H4.1z')
  VISOR ??= new Path2D('M3.6 7.2h10.8l-1.3 4.6l-2.6 1.6H7.5l-2.6-1.6z')
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(SCORE.helmW / 18, SCORE.helmW / 18)
  ctx.lineJoin = 'round'
  if (alive) {
    ctx.strokeStyle = HUD.halo
    ctx.lineWidth = 2
    ctx.stroke(HELMET)
    ctx.fillStyle = colour
    ctx.fill(HELMET)
    ctx.fillStyle = '#0d141d'
    ctx.fill(VISOR)
  } else {
    ctx.lineCap = 'round'
    for (const [c, w] of [[HUD.halo, 4.6], [colour, 2.4]]) {
      ctx.strokeStyle = c
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(4, 5); ctx.lineTo(14, 15); ctx.moveTo(14, 5); ctx.lineTo(4, 15)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/**
 * Where each team's pieces sit: Red left of the clock, Blue right. → per team { sx: the square's
 * left edge, helmets: [x of each helmet's left edge], side: -1 | 1 }
 */
export function scoreLayout(size) {
  const S = SCORE
  return TEAMS.map((team, k) => {
    const side = k === 0 ? -1 : 1
    const sx = side < 0 ? CX - S.gap - S.sq : CX + S.gap
    const from = side < 0 ? sx - 12 - S.helmW : sx + S.sq + 12
    return { team, side, sx, helmets: Array.from({ length: size }, (_, i) => from + side * i * S.helm) }
  })
}

export function drawScoreboard(ctx, d) {
  const m = d.m
  if (!m) return
  const ts = d.ts
  const S = SCORE
  ctx.save()
  if (m.range) {
    ctx.restore()
    return
  }
  const size = m.md === 'tdm' ? 0 : d.teamSize ?? 4
  const alive = d.alive ?? [0, 0]
  const clock = m.ph === 'pre' ? String(Math.ceil(m.t)) : fmt(m.t)
  const urgent = m.ph === 'live' && m.t <= 30
  text(ctx, clock, CX, S.y, { size: S.clock, color: urgent ? (m.t <= 10 ? HUD.danger : HUD.health) : HUD.ink, align: 'center', ts })
  if (!d.spectating && (m.ph === 'pre' || size)) {
    const label = m.ph === 'pre' ? 'FIRST TO ' + m.lim : 'ROUND ' + (m.rn ?? 1)
    text(ctx, label, CX, S.y - 38, { size: S.label, align: 'center', ts })
  }
  for (const [k, t] of scoreLayout(size).entries()) {
    const colour = TEAM_TEXT[t.team]
    const start = t.side < 0 ? t.sx + S.sq : t.sx
    const progress = Math.min(1, m.sc[k] / Math.max(1, m.lim))
    ctx.fillStyle = HUD.halo
    ctx.fillRect(start, S.y - 6, -t.side * 112, 12)
    ctx.fillStyle = colour
    ctx.globalAlpha = 0.25
    ctx.fillRect(start, S.y - 5, -t.side * 112, 10)
    ctx.globalAlpha = 1
    ctx.fillRect(start, S.y - 5, -t.side * 112 * progress, 10)
    if (t.team === d.myTeam) ctx.fillRect(start, S.y + 10, -t.side * 24, 2)
    text(ctx, String(m.sc[k]), t.sx + S.sq / 2, S.y, { size: S.num, align: 'center', ts })
    t.helmets.forEach((x, i) => helmet(ctx, x, S.y - S.helmW / 2, colour, i < alive[k]))
  }
  ctx.restore()
}
