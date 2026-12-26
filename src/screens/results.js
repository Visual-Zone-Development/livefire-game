// The results screen after a match, with the medals from medals.js.
import { TEAMS, TEAM_TEXT, teamIndex } from '../core/teams.js'
import { easeOut as ease } from '../core/math.js'
import { HUD, font, W, H } from '../hud/canvas.js'
import { UI, drawMenu, header } from '../hud/ui.js'

import { drawMedal, drawMedalRow } from '../hud/medals.js'

/** The board's layout (design canvas, 'Results'; owner's pick 2026-12-06): px; the right edge follows the screen's. */
export const RESULTS = { left: 96, get right() { return W - 96 }, top: 64, tables: 214, gap: 16, row: 44, bottom: 566, medal: 132 }

/** A team table's columns at a text size: each one's right edge, and the most a name takes (px from the table's left). The gaps grow less than the words, to leave long names room. */
export function resultsColumns(width, ts = 1) {
  const medals = width - 30, deaths = medals - 98 - 56 * (ts - 1), kills = deaths - 64
  return { medals, deaths, kills, name: 32, nameWidth: kills - 76 - 8 * (ts - 1) }
}

/**
 * Where your medals go, in `width` px: in one row with the names under the badges while each has
 * room for its name, else in two rows with the names beside them (a larger text size, many medals).
 */
export function medalSpots(count, width, ts = 1) {
  const slot = Math.min(RESULTS.medal * ts, width / Math.max(1, count))
  if (ts === 1 || slot >= 112 * ts) return { beside: false, slot, at: (i) => [(i + 0.5) * slot, 76] }
  const across = Math.ceil(count / 2), wide = Math.min(220 * ts, width / across)
  return { beside: true, slot: wide, at: (i) => [(i % across) * wide, 60 + Math.floor(i / across) * 64] }
}

/**
 * A player's name in at most `width` px, never cut: "(you)" goes first (your row is marked anyway),
 * then the letters narrow a little, then they shrink, down to the Normal size.
 */
function drawName(ctx, name, x, y, width, mine, ts) {
  const size = (scale) => (ctx.font = font(700, 24, scale))
  size(ts)
  const full = mine ? `${name} (you)` : name
  const words = ts === 1 || ctx.measureText(full).width <= width ? full : name
  const over = ctx.measureText(words).width * 0.85 / width
  if (over > 1) size(Math.max(1, ts / over))
  ctx.fillText(words, x, y, width)
}

/**
 * The results screen: VICTORY or DEFEAT on the left with the score large on the right, both teams'
 * tables side by side, then your medals as badges bottom left and the buttons bottom right. age:
 * seconds since it opened (for the entrance). mode: 'Breakout'; map: the map's name. ts: the Text size
 * setting; the title and the big score are already larger than it makes anything.
 */
export function drawResults(ctx, { view: v, myId, tally, menu, age, mode = 'Breakout', map = '', ts = 1 }) {
  const m = v?.m
  const R = RESULTS
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, 'rgba(6,10,18,0.92)')
  g.addColorStop(1, 'rgba(6,10,18,0.8)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  if (!m) return
  const mine = v.p?.[myId]
  const myIdx = teamIndex(mine?.t)
  const won = mine && m.sc[myIdx] > m.sc[1 - myIdx]
  const drawn = m.sc[0] === m.sc[1] // Team Deathmatch can end level on time
  // Title (left) and score (right) drop in.
  const k0 = ease(age / 0.35)
  ctx.save()
  ctx.globalAlpha = k0
  ctx.translate(0, -(1 - k0) * 24)
  header(ctx, R.left, R.top, { eyebrow: ['Match complete', mode, map].filter(Boolean).join(' · '), title: drawn ? 'Draw' : won ? 'Victory' : 'Defeat', size: 104, ts })
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(700, 88)
  ctx.textAlign = 'right'
  const by = R.top + 104 * 0.86
  const blueW = ctx.measureText(String(m.sc[1])).width
  ctx.fillStyle = TEAM_TEXT.blue
  ctx.fillText(String(m.sc[1]), R.right, by)
  ctx.fillStyle = HUD.dim
  ctx.fillText(':', R.right - blueW - 14, by - 6)
  ctx.fillStyle = TEAM_TEXT.red
  ctx.fillText(String(m.sc[0]), R.right - blueW - 14 - ctx.measureText(':').width - 14, by)
  ctx.restore()
  // Both teams side by side: a top edge in the team's colour, its name and score, then name, kills, deaths, medals.
  const tw = (R.right - R.left - R.gap) / 2
  const col = resultsColumns(tw, ts)
  TEAMS.forEach((team, ti) => {
    const rows = Object.entries(v.p).filter(([, p]) => p.t === team).sort((a, b) => b[1].k - a[1].k)
    const x0 = R.left + ti * (tw + R.gap), y0 = R.tables
    const th = 96 + rows.length * (R.row + 6) + 10
    const k = ease((age - 0.2 - ti * 0.08) / 0.35)
    ctx.save()
    ctx.globalAlpha = k
    ctx.translate((1 - k) * (ti === 0 ? -40 : 40), 0)
    ctx.fillStyle = 'rgba(8,14,24,0.7)'
    ctx.fillRect(x0, y0, tw, th)
    ctx.strokeStyle = 'rgba(168,236,255,0.35)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(x0 + 0.75, y0 + 0.75, tw - 1.5, th - 1.5)
    ctx.fillStyle = TEAM_TEXT[team]
    ctx.fillRect(x0, y0, tw, 6)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = font(700, 30, ts)
    ctx.letterSpacing = '4px'
    ctx.fillText(team.toUpperCase(), x0 + 16, y0 + 36)
    ctx.letterSpacing = '0px'
    ctx.textAlign = 'right'
    ctx.font = font(700, 44, ts)
    ctx.fillStyle = HUD.ink
    ctx.fillText(String(m.sc[ti]), x0 + tw - 16, y0 + 36)
    ctx.font = font(700, 20, ts)
    ctx.letterSpacing = '2px'
    ctx.fillStyle = UI.quiet
    ctx.textAlign = 'left'
    ctx.fillText('PLAYER', x0 + col.name, y0 + 78)
    ctx.textAlign = 'right'
    ctx.fillText('K', x0 + col.kills, y0 + 78)
    ctx.fillText('D', x0 + col.deaths, y0 + 78)
    ctx.fillText('MEDALS', x0 + col.medals, y0 + 78)
    ctx.letterSpacing = '0px'
    rows.forEach(([id, p], i) => {
      const ry = y0 + 96 + i * (R.row + 6)
      const me = id === myId
      ctx.fillStyle = me ? 'rgba(255,90,60,0.22)' : 'rgba(244,246,250,0.05)'
      ctx.fillRect(x0 + 16, ry, tw - 32, R.row)
      if (me) {
        ctx.fillStyle = UI.accent
        ctx.fillRect(x0 + 16, ry, 6, R.row)
      }
      const cy = ry + R.row / 2 + 1
      ctx.textAlign = 'left'
      ctx.fillStyle = me ? HUD.ink : TEAM_TEXT[team]
      drawName(ctx, p.n, x0 + col.name, cy, col.nameWidth, me, ts)
      ctx.font = font(600, 24, ts)
      ctx.textAlign = 'right'
      ctx.fillStyle = HUD.ink
      ctx.fillText(String(p.k), x0 + col.kills, cy)
      ctx.fillStyle = UI.quiet
      ctx.fillText(String(p.d), x0 + col.deaths, cy)
      const n = tally.medals(id).reduce((s2, md) => s2 + md.count, 0)
      ctx.fillStyle = n ? HUD.gold : HUD.dim
      ctx.fillText(n ? String(n) : '–', x0 + col.medals, cy)
    })
    ctx.restore()
  })
  // Your medals as badges, bottom left, popping in one after another.
  const medals = tally.medals(myId)
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 20, ts)
  ctx.letterSpacing = '4px'
  ctx.fillStyle = HUD.line2
  ctx.globalAlpha = ease((age - 0.5) / 0.3)
  const label = medals.length ? 'YOUR MEDALS' : 'NO MEDALS THIS TIME'
  ctx.fillText(label, R.left, R.bottom + 10)
  const labelEnd = R.left + ctx.measureText(label).width + 16
  const { heads, best } = tally.stats(myId)
  const edge = menu.rect(0).x - 24
  const stats = `${heads} HEADSHOTS   /   BEST STREAK ${best}`
  ctx.letterSpacing = '1px'
  ctx.fillStyle = HUD.ink
  // Beside the label while it fits; with no medals the row below is free for it.
  if (medals.length || labelEnd + ctx.measureText(stats).width <= edge) {
    ctx.textAlign = 'right'
    ctx.fillText(stats, edge, R.bottom + 10, edge - labelEnd)
  } else ctx.fillText(stats, R.left, R.bottom + 10 + 32 * ts)
  ctx.restore()
  const spots = medalSpots(medals.length, edge - R.left, ts)
  medals.forEach((md, i) => {
    const [x, y] = spots.at(i), a = ease((age - 0.65 - i * 0.12) / 0.25)
    if (spots.beside) drawMedalRow(ctx, md, R.left + x, R.bottom + y, 22, a, spots.slot - 10, ts)
    else drawMedal(ctx, md, R.left + x, R.bottom + y, 32, a, spots.slot - 6, ts)
  })
  ctx.save()
  ctx.globalAlpha = ease((age - 0.8) / 0.3)
  drawMenu(ctx, menu)
  ctx.restore()
}
