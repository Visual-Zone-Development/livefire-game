// The kill feed, top right, under the pause button and clear of the score on the brow.
import { FEED_TIME } from '../match/feedback.js'
import { TEAM_TEXT } from '../core/teams.js'
import { easeOut as ease } from '../core/math.js'
import { HUD, CX, CY, W, font, slant, text } from './canvas.js'
import { warningLabelRadius } from './nade-warn.js'
import { ICONS, icon } from './icons.js'

import { MEDALS } from '../core/medals.js'
import { drawMedal } from './medals.js'

const awardTitles = new Map(MEDALS.map(m => [m.id, m.name.toUpperCase()]))
const FEED_LINE = 'rgba(255,255,255,0.22)' // a plate's outline

/** Kill feed: an outlined plate a line with the killer, the weapon's silhouette and the victim; each line slides in from the right. */
export function drawFeed(ctx, d) {
  const ts = d.ts ?? 1
  const notice = d.elimination
  if (notice && d.live) {
    const { chain, head, t, medal, victim } = notice
    const title = chain >= 4 ? chain + '× MULTI KILL' : awardTitles.get(medal) ?? (chain === 3 ? 'TRIPLE KILL' :
      chain === 2 ? 'DOUBLE KILL' : head ? 'HEADSHOT' : 'ELIMINATION')
    const detail = [head && medal ? 'HEADSHOT' : '', victim].filter(Boolean).join(' · ')
    // Reserve space for the grenade's distance label even as it turns past the notice.
    const clearance = warningLabelRadius(ts) + 44 * ts
    const x = CX - clearance - (d.reduced ? 0 : Math.max(0, t - 1.2) * 100)
    const y = CY + 56
    const badge = medal ? 62 * ts : 0
    ctx.save()
    ctx.globalAlpha = Math.min(1, t / 0.26)
    ctx.font = font(600, 22, ts)
    const subWidth = Math.min(240 * ts, ctx.measureText(detail).width)
    ctx.font = font(700, 28, ts)
    const width = Math.min(x - 32, Math.max(ctx.measureText(title).width, subWidth) + 36 + badge)
    const h = (detail || medal ? 64 : 40) * ts
    slant(ctx, x - width, y - h / 2, width, h)
    ctx.fillStyle = 'rgba(6,14,23,0.8)'
    ctx.fill()
    if (medal) drawMedal(ctx, { id: medal, chain }, x - 36 * ts, y, 26 * ts, 1)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    const right = x - 18 - badge, max = width - 36 - badge
    if (detail) {
      ctx.font = font(600, 22, ts)
      ctx.fillStyle = HUD.energy
      ctx.fillText(detail, right, y + 14 * ts, max)
    }
    ctx.font = font(700, 28, ts)
    ctx.fillStyle = chain >= 3 ? HUD.gold : HUD.ink
    ctx.fillText(title, right, y - (detail ? 10 * ts : 0), max)
    ctx.restore()
  }
  ;(d.feed ?? []).slice(-4).forEach((f, i) => {
    const y = 112 + i * 42
    const age = FEED_TIME - f.t // feed entries count down from FEED_TIME
    const k = ease(age / 0.2)
    const x = W - 64 + (1 - k) * 60
    ctx.save()
    ctx.globalAlpha = Math.min(1, f.t) * k
    ctx.font = font(700, 26, ts)
    const toS = f.to
    const toW = ctx.measureText(toS).width
    const iconH = 22
    const iconW = f.code && ICONS[f.code]?.naturalWidth ? (ICONS[f.code].naturalWidth / ICONS[f.code].naturalHeight) * iconH : f.code === 'frag' || f.code === 'melee' ? 22 : 0
    const headW = f.head ? 28 : 0
    const byW = ctx.measureText(f.by).width
    const total = byW + 14 + iconW + headW + 14 + toW
    // an outlined plate, as on the design canvas: darker than the other plates (names are coloured
    // text, and need the contrast); a line of yours is outlined in the accent
    slant(ctx, x - total - 16, y - 19, total + 26, 38, 8)
    ctx.fillStyle = 'rgba(10,15,24,0.74)'
    ctx.fill()
    ctx.strokeStyle = f.mine ? HUD.accent : FEED_LINE
    ctx.lineWidth = f.mine ? 1.6 : 1.2
    ctx.stroke()
    text(ctx, toS, x, y, { size: 26, weight: 700, color: TEAM_TEXT[f.toTeam], align: 'right', ts })
    let cx = x - toW - 14
    if (f.head) {
      ctx.strokeStyle = HUD.ink
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx - 10, y, 8, 0, Math.PI * 2)
      ctx.moveTo(cx - 10, y - 12); ctx.lineTo(cx - 10, y + 12)
      ctx.moveTo(cx - 22, y); ctx.lineTo(cx + 2, y)
      ctx.stroke()
      cx -= headW
    }
    if (f.code === 'melee') {
      // a fist: four knuckles over a palm
      ctx.fillStyle = HUD.ink
      for (let k = 0; k < 4; k++) ctx.fillRect(cx - 20 + k * 5, y - 9, 4, 6)
      ctx.fillRect(cx - 20, y - 2, 19, 10)
      ctx.fillRect(cx - 24, y - 1, 5, 6)
    } else if (f.code === 'frag') {
      ctx.fillStyle = HUD.ink
      ctx.beginPath()
      ctx.arc(cx - 9, y + 1, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillRect(cx - 12, y - 11, 6, 5)
    } else if (iconW) icon(ctx, f.code, cx, y, iconH, HUD.ink)
    cx -= iconW + 14
    text(ctx, f.by, cx, y, { size: 26, weight: 700, color: f.mine ? HUD.ink : (TEAM_TEXT[f.byTeam] ?? HUD.ink), align: 'right', ts })
    ctx.restore()
  })
}
