import { TEAMS, TEAM_TEXT } from '../core/teams.js'
import { CX, HUD, fmt, font, text } from './canvas.js'

// The score, top centre under the compass (layout A, owner's pick 2026-12-06), at the sizes and
// colours of the design canvas (owner, 2026-12-07: "need to make it match the sizing, color, etc"):
// the clock in the middle, Red's rounds won and helmets to its left, Blue's to its right, and the
// round in small spaced capitals under the clock. No plate behind it: every mark carries its own
// fine dark halo. A helmet per player, an ✕ once they're down. Red is always on the left, so a side
// means a team; your own team has a thin line under its helmets.
//
// What the middle shows is the mode's score (rounds won today). A mode that scores differently
// (kills to a limit, a bomb timer) draws its own numbers in the same three places: in Team
// Deathmatch the squares hold each team's kills and the line under the clock reads "FIRST TO 40"
// all match long, since that is what you play toward (m.md, m.lim: wire.js).
/**
 * y: the row's middle; clock, label, num: text sizes; sq: the score squares' side; gap: the clock's
 * middle to a square; helm: px from one helmet to the next; labelY: the round's line; under: the
 * line under your team (px below the row's middle).
 */
export const SCORE = { y: 93, clock: 36, label: 20, num: 28, sq: 34, gap: 94, helm: 26, helmW: 20, labelY: 124, under: 23 }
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
  // The Shooting Range has no score or clock: its name sits where they would.
  if (m.range) {
    ctx.letterSpacing = '3px'
    text(ctx, 'SHOOTING RANGE', CX + 1, S.y + 4, { size: 24, weight: 700, color: HUD.ink, align: 'center', ts })
    ctx.restore()
    return
  }
  const size = d.teamSize ?? 4
  const alive = d.alive ?? [0, 0]
  const clock = m.ph === 'pre' ? `${Math.ceil(m.t)}` : fmt(m.t)
  const timeColor = m.ph === 'live' && m.t <= 10 ? HUD.danger : m.ph === 'live' && m.t <= 30 ? HUD.health : HUD.ink
  text(ctx, clock, CX, S.y, { size: S.clock, weight: 700, color: timeColor, align: 'center', ts })
  // the round; before it starts, what the match is played to
  ctx.letterSpacing = '3px'
  text(ctx, m.ph === 'pre' || m.md === 'tdm' ? `FIRST TO ${m.lim}` : `ROUND ${m.rn ?? 1}`, CX + 1, S.labelY, { size: S.label, weight: 600, color: 'rgba(244,246,250,0.72)', align: 'center', ts })
  ctx.letterSpacing = '0px'
  for (const [k, t] of scoreLayout(size).entries()) {
    const colour = TEAM_TEXT[t.team]
    const y = S.y - S.sq / 2
    // rounds won, in a solid square of the team's colour
    ctx.fillStyle = colour
    ctx.fillRect(t.sx, y, S.sq, S.sq)
    ctx.strokeStyle = HUD.halo
    ctx.lineWidth = 1
    ctx.strokeRect(t.sx - 0.5, y - 0.5, S.sq + 1, S.sq + 1)
    ctx.font = font(700, S.num, ts)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#0d141d'
    ctx.fillText(`${m.sc[k]}`, t.sx + S.sq / 2, S.y + 2)
    // a helmet per player, counted from the clock outward: the ✕s gather at the outside
    t.helmets.forEach((x, i) => helmet(ctx, x, S.y - S.helmW / 2, colour, i < alive[k]))
    // your team: a thin line under its helmets
    if (t.team === d.myTeam) {
      const a = t.helmets[0] + (t.side < 0 ? S.helmW : 0), b = t.helmets[size - 1] + (t.side < 0 ? 0 : S.helmW)
      ctx.fillStyle = colour
      ctx.globalAlpha = 0.9
      ctx.fillRect(Math.min(a, b), S.y + S.under, Math.abs(b - a), 2)
      ctx.globalAlpha = 1
    }
  }
  ctx.restore()
}
