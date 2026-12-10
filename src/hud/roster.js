// The full scoreboard, held on Tab / Select: every player, by team then kills.
import { H, HUD, MIN_H, MIN_W, W, fmt, font, plate } from './canvas.js'
import { TEAM_TEXT, teamIndex } from '../core/teams.js'

/** m: the match (round, clock, score), shown in the header: the corner scoreboard gives way while this is held. */
export function drawRoster(ctx, players, ts = 1, m = null) {
  ctx.save()
  ctx.translate((W - MIN_W) / 2, (H - MIN_H) / 2) // laid out in the middle 1280 × 800 of the screen
  // nearly opaque: the kill feed and the fight showed through it and tangled with the names
  plate(ctx, 240, 190, 800, 500, { cut: 'tr', c: 22, fill: 'rgba(8,12,20,0.94)' })
  ctx.fillStyle = HUD.accent
  ctx.fillRect(240, 190, 6, 500)
  const rows = Object.values(players).sort((a, b) => (a.t === b.t ? b.k - a.k : teamIndex(a.t) - teamIndex(b.t)))
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 28, ts)
  ctx.fillStyle = HUD.ink
  ctx.textAlign = 'left'
  ctx.fillText('PLAYER', 280, 230)
  ctx.textAlign = 'right'
  ctx.fillText('KILLS', 850, 230)
  ctx.fillText('DEATHS', 1000, 230)
  rows.forEach((p, i) => {
    const y = 278 + i * 44
    ctx.font = font(600, 28, ts)
    ctx.textAlign = 'left'
    ctx.fillStyle = TEAM_TEXT[p.t]
    ctx.fillText(`${p.al ? '' : '✕ '}${p.n}${p.b ? '' : ' ●'}`, 280, y)
    ctx.textAlign = 'right'
    ctx.fillStyle = HUD.ink
    ctx.fillText(String(p.k), 850, y)
    ctx.fillText(String(p.d), 1000, y)
  })
  if (m && !m.range) {
    // the round, the score (your eyes left the corner board to read this) and the time left
    const y = 656
    ctx.font = font(700, 28, ts)
    ctx.textAlign = 'left'
    ctx.fillStyle = HUD.ink
    ctx.fillText(m.md === 'tdm' ? `TO ${m.lim}` : `ROUND ${m.rn ?? 1}`, 280, y)
    ctx.textAlign = 'right'
    ctx.fillText(m.ph === 'pre' ? `${Math.ceil(m.t)}` : fmt(m.t), 1000, y)
    ctx.textAlign = 'center'
    ctx.fillStyle = TEAM_TEXT.red
    ctx.fillText(`RED ${m.sc[0]}`, 560, y)
    ctx.fillStyle = TEAM_TEXT.blue
    ctx.fillText(`BLUE ${m.sc[1]}`, 720, y)
  }
  ctx.restore()
}
