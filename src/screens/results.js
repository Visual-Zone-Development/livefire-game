// The results screen after a match, with the medals from medals.js.
import { TEAMS, TEAM_TEXT, teamIndex } from '../core/teams.js'
import { easeOut as ease } from '../core/math.js'
import { HUD, font, W, H } from '../hud/canvas.js'
import { UI, drawMenu, header } from '../hud/ui.js'

/** A medal badge: a hexagon in the medal's colour with a simple glyph, its name under it. */
const MEDAL_STYLE = {
  'first-blood': ['#ff5a3c', 'drop'], triple: ['#ffc845', '3'], double: ['#7fe9ff', '2'], headhunter: ['#ffffff', 'reticle'],
  grenadier: ['#ffb347', 'frag'], untouchable: ['#9dffb0', 'shield'], top: ['#ffc845', 'star']
}
function drawMedal(ctx, m, x, y, r, a) {
  const [colour, glyph] = MEDAL_STYLE[m.id] ?? ['#ffffff', 'star']
  ctx.save()
  ctx.globalAlpha = a
  ctx.translate(x, y)
  ctx.scale(0.6 + 0.4 * a, 0.6 + 0.4 * a)
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2 + Math.PI / 6
    ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r)
  }
  ctx.closePath()
  ctx.fillStyle = 'rgba(12,18,28,0.9)'
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = colour
  ctx.shadowColor = colour
  ctx.shadowBlur = 14
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.fillStyle = colour
  ctx.strokeStyle = colour
  ctx.lineWidth = 3
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (glyph === '2' || glyph === '3') {
    ctx.font = font(700, r)
    ctx.fillText(`×${glyph}`, 0, 2)
  } else if (glyph === 'reticle') {
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2)
    ctx.moveTo(-r * 0.6, 0); ctx.lineTo(r * 0.6, 0)
    ctx.moveTo(0, -r * 0.6); ctx.lineTo(0, r * 0.6)
    ctx.stroke()
  } else if (glyph === 'drop') {
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.5)
    ctx.quadraticCurveTo(r * 0.45, 0, 0, r * 0.45)
    ctx.quadraticCurveTo(-r * 0.45, 0, 0, -r * 0.5)
    ctx.fill()
  } else if (glyph === 'frag') {
    ctx.beginPath()
    ctx.arc(0, r * 0.08, r * 0.34, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(-r * 0.12, -r * 0.48, r * 0.24, r * 0.2)
  } else if (glyph === 'shield') {
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.5)
    ctx.lineTo(r * 0.4, -r * 0.3)
    ctx.lineTo(r * 0.3, r * 0.2)
    ctx.lineTo(0, r * 0.5)
    ctx.lineTo(-r * 0.3, r * 0.2)
    ctx.lineTo(-r * 0.4, -r * 0.3)
    ctx.closePath()
    ctx.stroke()
  } else {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const t = (i / 10) * Math.PI * 2 - Math.PI / 2
      const rr = i % 2 ? r * 0.22 : r * 0.5
      ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr)
    }
    ctx.fill()
  }
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = a
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 20)
  ctx.fillStyle = HUD.ink
  ctx.fillText(m.count > 1 ? `${m.name} ×${m.count}` : m.name, x, y + r + 22)
  ctx.restore()
}

/** The board's layout (design canvas, 'Results'; owner's pick 2026-12-06): px; the right edge follows the screen's. */
export const RESULTS = { left: 96, get right() { return W - 96 }, top: 64, tables: 214, gap: 16, row: 44, bottom: 566, medal: 132 }

/**
 * The results screen: VICTORY or DEFEAT on the left with the score large on the right, both teams'
 * tables side by side, then your medals as badges bottom left and the buttons bottom right. age:
 * seconds since it opened (for the entrance). mode: 'Breakout'; map: the map's name.
 */
export function drawResults(ctx, { view: v, myId, tally, menu, age, mode = 'Breakout', map = '' }) {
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
  header(ctx, R.left, R.top, { eyebrow: ['Match complete', mode, map].filter(Boolean).join(' · '), title: drawn ? 'Draw' : won ? 'Victory' : 'Defeat', size: 104 })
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
    ctx.font = font(700, 30)
    ctx.letterSpacing = '4px'
    ctx.fillText(team.toUpperCase(), x0 + 16, y0 + 36)
    ctx.letterSpacing = '0px'
    ctx.textAlign = 'right'
    ctx.font = font(700, 44)
    ctx.fillStyle = HUD.ink
    ctx.fillText(String(m.sc[ti]), x0 + tw - 16, y0 + 36)
    ctx.font = font(700, 20)
    ctx.letterSpacing = '2px'
    ctx.fillStyle = UI.quiet
    ctx.textAlign = 'left'
    ctx.fillText('PLAYER', x0 + 32, y0 + 78)
    ctx.textAlign = 'right'
    ctx.fillText('K', x0 + tw - 192, y0 + 78)
    ctx.fillText('D', x0 + tw - 128, y0 + 78)
    ctx.fillText('MEDALS', x0 + tw - 30, y0 + 78)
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
      ctx.font = font(700, 24)
      ctx.textAlign = 'left'
      ctx.fillStyle = me ? HUD.ink : TEAM_TEXT[team]
      ctx.fillText(me ? `${p.n} (you)` : p.n, x0 + 32, cy)
      ctx.font = font(600, 24)
      ctx.textAlign = 'right'
      ctx.fillStyle = HUD.ink
      ctx.fillText(String(p.k), x0 + tw - 192, cy)
      ctx.fillStyle = UI.quiet
      ctx.fillText(String(p.d), x0 + tw - 128, cy)
      const n = tally.medals(id).reduce((s2, md) => s2 + md.count, 0)
      ctx.fillStyle = n ? HUD.gold : HUD.dim
      ctx.fillText(n ? String(n) : '–', x0 + tw - 30, cy)
    })
    ctx.restore()
  })
  // Your medals as badges, bottom left, popping in one after another.
  const medals = tally.medals(myId)
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 20)
  ctx.letterSpacing = '4px'
  ctx.fillStyle = HUD.line2
  ctx.globalAlpha = ease((age - 0.5) / 0.3)
  ctx.fillText(medals.length ? 'YOUR MEDALS' : 'NO MEDALS THIS TIME', R.left, R.bottom + 10)
  ctx.restore()
  medals.slice(0, 5).forEach((md, i) => drawMedal(ctx, md, R.left + R.medal / 2 + i * R.medal, R.bottom + 76, 32, ease((age - 0.65 - i * 0.12) / 0.25)))
  ctx.save()
  ctx.globalAlpha = ease((age - 0.8) / 0.3)
  drawMenu(ctx, menu)
  ctx.restore()
}
