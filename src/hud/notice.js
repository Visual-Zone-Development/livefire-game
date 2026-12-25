// The popup for a kill of yours: its medal's badge under the shield bar, then the words opening out of
// it on a band that fades at both ends (owner's pick, 2026-12-25). A plain kill or headshot is the
// words alone. Which one shows, and what waits behind it, is Feedback.award (match/feedback.js).
import { MEDALS } from '../core/medals.js'
import { easeOut } from '../core/math.js'
import { NOTICE_TIME } from '../match/feedback.js'
import { CX, HUD, font } from './canvas.js'
import { drawBadge } from './medals.js'
import { warningLabelRadius } from './nade-warn.js'
import { BAR } from './vitals.js'

/** r: the badge's size; title, sub: the type (px); width: the most the words take; wing: how far the band fades out past them; most: the largest text size it follows. */
export const NOTICE = { r: 38, title: 29, sub: 23, width: 300, wing: 90, most: 1.25 }
const TITLES = new Map(MEDALS.map((m) => [m.id, m.name.toUpperCase()]))

export const noticeTitle = ({ chain, medal, head }) =>
  medal === 'multi' ? `${chain}× MULTI KILL` : TITLES.get(medal) ?? (head ? 'HEADSHOT' : 'ELIMINATION')

/**
 * Where the popup is, for a text size: { x0, x1 } the words, { y0, y1 } top to bottom with a badge. It
 * starts under the shield's status words (SHIELD DOWN). aside: moved left, past any grenade warning.
 */
export function noticeBox(ts = 1, aside = false) {
  const k = Math.min(ts, NOTICE.most)
  const y0 = BAR.y + 44 + Math.round(30 * ts) + 2
  const y1 = y0 + NOTICE.r * 2 + 54 * k
  if (!aside) return { x0: CX - NOTICE.width / 2, x1: CX + NOTICE.width / 2, y0, y1 }
  const x1 = CX - warningLabelRadius(ts) - 44 * ts
  return { x0: Math.max(32, x1 - NOTICE.width), x1, y0, y1 }
}

/** Overshoots a little, then settles: the badge landing. */
const land = (t) => {
  const u = Math.min(1, Math.max(0, t)) - 1
  return 1 + 2.7 * u * u * u + 1.7 * u * u
}

export function drawNotice(ctx, d) {
  const n = d.elimination
  if (!n || !d.live) return
  const ts = d.ts ?? 1, k = Math.min(ts, NOTICE.most), r = NOTICE.r
  const box = noticeBox(ts, n.aside)
  const x = (box.x0 + box.x1) / 2, most = box.x1 - box.x0
  const age = d.reduced ? Infinity : NOTICE_TIME - n.t
  const title = noticeTitle(n)
  const sub = [n.head && n.medal ? 'Headshot' : '', n.victim].filter(Boolean).join(' · ')
  const y = n.medal ? box.y0 + r * 2 + 17 * k : box.y0 + 24 * k
  ctx.save()
  ctx.globalAlpha = Math.min(1, n.t / 0.26)
  ctx.font = font(700, NOTICE.title, k)
  const tw = ctx.measureText(title).width
  ctx.font = font(600, NOTICE.sub, k)
  const w = Math.min(most, Math.max(tw, ctx.measureText(sub).width))
  const half = w / 2 + NOTICE.wing
  const open = easeOut((age - (n.medal ? 0.12 : 0)) / 0.22)
  if (open > 0) {
    ctx.save()
    if (open < 1) {
      ctx.beginPath()
      ctx.rect(x - half * open, box.y0, half * 2 * open, box.y1 - box.y0 + 20)
      ctx.clip()
    }
    const band = ctx.createLinearGradient(x - half, 0, x + half, 0)
    band.addColorStop(0, 'rgba(6,11,20,0)')
    band.addColorStop(0.25, 'rgba(6,11,20,0.82)')
    band.addColorStop(0.75, 'rgba(6,11,20,0.82)')
    band.addColorStop(1, 'rgba(6,11,20,0)')
    ctx.fillStyle = band
    ctx.fillRect(x - half, y - 19 * k, half * 2, (sub ? 56 : 38) * k)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = font(700, NOTICE.title, k)
    ctx.fillStyle = n.chain >= 3 ? HUD.gold : HUD.ink
    ctx.fillText(title, x, y, most)
    if (sub) {
      ctx.font = font(600, NOTICE.sub, k)
      ctx.fillStyle = HUD.energy
      ctx.fillText(sub, x, y + 25 * k, most)
    }
    ctx.restore()
  }
  if (n.medal) {
    ctx.translate(x, box.y0 + r)
    const size = land(age / 0.2)
    ctx.scale(size, size)
    drawBadge(ctx, n.medal, r, 0.6 * Math.max(0, 1 - age / 0.2))
  }
  ctx.restore()
}
