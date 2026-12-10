// Markers in the world: your team's pings, your killer's position and the like, at their projected
// screen spot (or, for a ping out of view, on the screen's edge toward it).
import { TEAM_TEXT, enemyTeam } from '../core/teams.js'
import { HUD, W, H, CX, CY, diamond, text } from './canvas.js'

const EDGE = 64 // px a marker held on the screen's edge keeps from it

/**
 * Where a ping's marker goes. s: its projected spot ({ x, y, depth }, world.project); bearing: radians
 * to the right of where you face. In view, it sits on its spot; out of view it is held EDGE px inside
 * the screen's edge, toward it: along the line from the centre when it is ahead of you, and along the
 * bottom half when it is behind (straight behind is bottom centre).
 */
export function edgeSpot(s, bearing, { w = W, h = H, margin = EDGE } = {}) {
  const halfW = w / 2 - margin
  const halfH = h / 2 - margin
  let dx, dy
  if (s.depth > 0.1) {
    dx = s.x - CX
    dy = s.y - CY
    if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) return { x: s.x, y: s.y, edge: false }
  } else {
    dx = Math.sin(bearing)
    dy = Math.abs(Math.cos(bearing)) + 0.15
  }
  const k = Math.min(dx ? halfW / Math.abs(dx) : Infinity, dy ? halfH / Math.abs(dy) : Infinity)
  return { x: CX + dx * k, y: CY + dy * k, edge: true }
}

export function drawMarkers(ctx, d) {
  for (const m of d.markers ?? []) {
    if (!m.visible) continue
    if (m.kind === 'ping') {
      ctx.save()
      ctx.strokeStyle = HUD.danger
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(m.x, m.y, 18, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
      text(ctx, m.label, m.x + 26, m.y - 26, { color: HUD.danger, ts: d.ts })
    } else if (m.kind === 'spot' || m.kind === 'enemy') {
      drawPing(ctx, m, d)
    } else if (m.kind === 'pad') {
      diamond(ctx, m.x, m.y, 8, null, HUD.gold, 2)
    }
  }
}

/**
 * A team ping: a diamond with how far it is. A spot is an open diamond in your team's
 * colour; an enemy is a filled one in the enemy's colour with a mark in it, so the kind never rests
 * on colour alone. Smaller while it is held on the screen's edge.
 */
function drawPing(ctx, m, d) {
  const enemy = m.kind === 'enemy'
  const color = TEAM_TEXT[enemy ? enemyTeam(d.myTeam) : d.myTeam]
  const size = m.edge ? 10 : 13
  ctx.save()
  ctx.globalAlpha = m.alpha ?? 1
  diamond(ctx, m.x, m.y, size + 3, null, HUD.halo, 5)
  diamond(ctx, m.x, m.y, size, enemy ? color : null, color, 3)
  if (enemy) text(ctx, '!', m.x, m.y + 1, { size: 18, weight: 700, color: HUD.ink, align: 'center', ts: 1 })
  text(ctx, m.label, m.x, m.y + size + 16, { size: 18, color, align: 'center', ts: d.ts })
  ctx.restore()
}
