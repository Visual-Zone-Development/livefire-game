// A Team Deathmatch milestone (match/milestones.js): one line just above the score, on a band that
// fades at both ends, and a box round the number it is about (owner's pick, 2026-12-26: option B).
import { easeOut } from '../core/math.js'
import { MILESTONE } from '../match/milestones.js'
import { TEAMS, TEAM_TEXT } from '../core/teams.js'
import { CX, H, HUD, font, text } from './canvas.js'
import { SCORE } from './scoreboard.js'
import { spectatingTop } from './splash.js'

/** size: the type (px); high: the band; half: how far it reaches each way; gap: from its foot to the score's middle; box: the score box's height. */
export const LINE = { size: 29, high: 44, half: 330, gap: 60, box: 42 }

/** "ENEMY TEAM · 5 TO WIN": the count follows the score while the line shows. */
export function milestoneTitle(n, m, myTeam) {
  if (n.id === 'time') return 'ONE MINUTE LEFT'
  return `${TEAMS[n.team] === myTeam ? 'YOUR TEAM' : 'ENEMY TEAM'} · ${Math.max(0, m.lim - m.sc[n.team])} TO WIN`
}

/** Where the line's band is: over the score, or over the respawn wait while you're down. → { y0, y1 } */
export function milestoneBand(ts = 1, spectating = null) {
  const y1 = spectating ? spectatingTop(spectating) - 10 : SCORE.y - LINE.gap
  return { y0: y1 - LINE.high * ts, y1 }
}

/** The box round what the line is about: the clock, or that team's bar and kills. → { x0, x1, y0, y1 } */
export function milestoneBox(n, ts = 1) {
  const half = (LINE.box * ts) / 2
  const y = { y0: SCORE.y - half, y1: SCORE.y + half }
  const clock = Math.min(46 * ts, SCORE.gap - 118) // stops short of the bars at the largest text
  if (n.id === 'time') return { x0: CX - clock, x1: CX + clock, ...y }
  const near = SCORE.gap - 120, far = SCORE.gap + SCORE.sq / 2 + 26 * ts
  return n.team === 0 ? { x0: CX - far, x1: CX - near, ...y } : { x0: CX + near, x1: CX + far, ...y }
}

export function drawMilestone(ctx, d) {
  const n = d.milestone
  if (!n || !d.live) return
  const ts = d.ts ?? 1
  const { y0, y1 } = milestoneBand(ts, d.spectating)
  const colour = n.id === 'time' ? HUD.health : TEAM_TEXT[TEAMS[n.team]]
  const open = d.reduced ? 1 : easeOut((MILESTONE.show - n.t) / 0.22)
  const title = milestoneTitle(n, d.m, d.myTeam)
  ctx.save()
  ctx.globalAlpha = Math.min(1, n.t / 0.3) * open
  const band = ctx.createLinearGradient(CX - LINE.half, 0, CX + LINE.half, 0)
  band.addColorStop(0, 'rgba(6,11,20,0)')
  band.addColorStop(0.25, 'rgba(6,11,20,0.84)')
  band.addColorStop(0.75, 'rgba(6,11,20,0.84)')
  band.addColorStop(1, 'rgba(6,11,20,0)')
  ctx.fillStyle = band
  ctx.fillRect(CX - LINE.half, y0, LINE.half * 2, y1 - y0)
  ctx.font = font(700, LINE.size, ts)
  const rule = (ctx.measureText(title).width / 2) * open // opens out from the middle
  ctx.fillStyle = colour
  ctx.fillRect(CX - rule, y1 - 3, rule * 2, 3)
  text(ctx, title, CX, (y0 + y1) / 2, { size: LINE.size, weight: 700, color: HUD.ink, align: 'center', ts })
  const box = milestoneBox(n, ts)
  for (const [style, width] of [[HUD.halo, 5], [colour, 2.5]]) {
    ctx.strokeStyle = style
    ctx.lineWidth = width
    ctx.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0)
  }
  ctx.restore()
}
