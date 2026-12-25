// The kill feed, top right, under the pause button.
import { FEED_TIME } from '../match/feedback.js'
import { TEAM_TEXT } from '../core/teams.js'
import { easeOut as ease } from '../core/math.js'
import { HUD, W, font } from './canvas.js'
import { fist, grenade } from './medals.js'
import { noticeBox } from './notice.js'
import { ICONS, icon } from './icons.js'

/** right: from the screen's edge; top: the first line's top edge; line, gap: each line's height (it grows for the largest text) and the space under it; lean: how far a plate leans; fill: the killer's half, in their team's colour (deep enough for white type). */
export const FEED = { right: 48, top: 93, line: 38, gap: 4, lean: 8, most: 4, icon: 22, plate: 'rgba(8,13,22,0.84)', fill: { red: '#d93a20', blue: '#2f5fe0' } }
const MARKS = { frag: grenade, melee: fist } // what isn't a gun has its medal's mark

const iconWidth = (code) => (MARKS[code] ? FEED.icon * 1.15 : ICONS[code]?.naturalWidth ? (ICONS[code].naturalWidth / ICONS[code].naturalHeight) * FEED.icon : 0)

/**
 * A leaning plate a line in two halves (owner's pick, 2026-12-25): the killer's filled in their team's
 * colour, then on the dark the weapon, a sight if it was a headshot, and the victim. No killer (your
 * own grenade): the dark half alone. Yours is outlined in the accent. Each slides in from the right.
 */
export function drawFeed(ctx, d) {
  const ts = d.ts ?? 1, F = FEED
  const right = W - F.right
  const line = Math.round(F.line * Math.max(1, ts * 0.82))
  const room = right - F.lean / 2 - noticeBox(ts).x1 // the names squeeze before a line reaches the popup
  ;(d.feed ?? []).slice(-F.most).forEach((f, i) => {
    const y = F.top + line / 2 + i * (line + F.gap)
    const age = FEED_TIME - f.t // feed entries count down from FEED_TIME
    const k = d.reduced ? 1 : ease(age / 0.2)
    ctx.save()
    ctx.globalAlpha = Math.min(1, f.t) * k
    ctx.font = font(700, 26, ts)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const iw = iconWidth(f.code), hw = f.head ? 28 : 0
    let bw = f.by ? ctx.measureText(f.by).width : 0
    let tw = ctx.measureText(f.to).width
    const rest = 16 + (bw ? 14 : 0) + iw + hw + (iw || hw ? 14 : 0) + 16
    const squeeze = Math.min(1, (room - rest) / (bw + tw))
    bw *= squeeze
    tw *= squeeze
    const x1 = right + (1 - k) * 60, x0 = x1 - rest - bw - tw
    const plate = (a, b) => {
      const l = F.lean / 2, top = y - line / 2
      ctx.beginPath()
      ctx.moveTo(a + l, top)
      ctx.lineTo(b + l, top)
      ctx.lineTo(b - l, top + line)
      ctx.lineTo(a - l, top + line)
      ctx.closePath()
    }
    plate(x0, x1)
    ctx.fillStyle = F.plate
    ctx.fill()
    let x = x0 + 16
    if (bw) {
      plate(x0, x + bw + 8)
      ctx.fillStyle = F.fill[f.byTeam] ?? 'rgba(255,255,255,0.16)'
      ctx.fill()
      ctx.fillStyle = HUD.ink
      ctx.fillText(f.by, x, y + 1, bw)
      x += bw + 14
    }
    if (f.mine) {
      plate(x0, x1)
      ctx.strokeStyle = HUD.accent
      ctx.lineWidth = 1.8
      ctx.stroke()
    }
    ctx.fillStyle = ctx.strokeStyle = HUD.ink
    if (MARKS[f.code]) {
      ctx.save()
      ctx.translate(x + iw / 2, y)
      MARKS[f.code](ctx, F.icon * 0.076)
      ctx.restore()
    } else if (iw) icon(ctx, f.code, x, y, F.icon, HUD.ink, 'left')
    x += iw
    if (hw) {
      // a sight: a headshot
      const c = x + hw / 2 + 1
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(c, y, 8, 0, Math.PI * 2)
      ctx.moveTo(c, y - 12); ctx.lineTo(c, y + 12)
      ctx.moveTo(c - 12, y); ctx.lineTo(c + 12, y)
      ctx.stroke()
      x += hw
    }
    ctx.fillStyle = f.to === 'You' ? HUD.ink : TEAM_TEXT[f.toTeam] ?? HUD.ink
    ctx.fillText(f.to, x + (iw || hw ? 14 : 0), y + 1, tw)
    ctx.restore()
  })
}
