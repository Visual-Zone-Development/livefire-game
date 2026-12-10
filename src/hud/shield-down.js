// Your shield is gone: cracks across your visor from each corner, and a red edge that pulses with the
// alarm, from the break until the recharge starts (owner's pick 2026-12-09, option A toned down:
// "it still doesn't seem very clear when your shield is done").
import { CX, CY, H, W } from './canvas.js'
import { ALARM } from '../sound/alarm.js'

/**
 * edge: the red edge's alpha, base + pulse × each heartbeat (pulse halved with Reduced flash); inner: where
 * it starts, a share of the height from the centre. cracks: forks per corner, each len[0]..len[1] px
 * long, a pale line over a dark shadow at these alphas.
 */
export const DOWN_LOOK = {
  edge: { base: 0.2, pulse: 0.14, inner: 0.38, colour: '255,40,40' },
  cracks: { forks: 3, len: [210, 340], width: 1.9, shadow: 4, line: 0.75, dark: 0.4 },
}

/** Your shield is gone and not yet charging, in a live round: the window the alarm plays through. */
export const shieldDown = (d) => !!d.live && !!d.me && d.me.sh <= 0 && d.regen !== 'charging'

/** 1 on each heartbeat of the alarm, falling to 0 before the next. */
export const beat = (t) => (1 - (t % ALARM.goneEvery) / ALARM.goneEvery) ** 2

export function drawShieldDown(ctx, d) {
  if (!shieldDown(d)) return
  const L = DOWN_LOOK
  ctx.save()
  const a = L.edge.base + L.edge.pulse * (d.reduced ? 0.5 : 1) * beat(d.t)
  const g = ctx.createRadialGradient(CX, CY, H * L.edge.inner, CX, CY, H * 0.95)
  g.addColorStop(0, `rgba(${L.edge.colour},0)`)
  g.addColorStop(1, `rgba(${L.edge.colour},${a})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  cracks(ctx, 0, 0, 3), cracks(ctx, W, 0, 5), cracks(ctx, 0, H, 7), cracks(ctx, W, H, 9)
  ctx.restore()
}

/** Cracks in the visor glass from a corner: a pale line over a dark shadow, forking, the same every time. */
function cracks(ctx, x, y, seed) {
  const C = DOWN_LOOK.cracks
  let s = seed * 9301 + 49297
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  const dir = Math.atan2(CY - y, CX - x)
  const run = (px, py, a, len, depth) => {
    const pts = [[px, py]]
    for (let i = 0; i < 7; i++) {
      a += (rnd() - 0.5) * 0.7
      px += (Math.cos(a) * len) / 7
      py += (Math.sin(a) * len) / 7
      pts.push([px, py])
      if (depth < 2 && rnd() < 0.2) run(px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5), len * 0.5, depth + 1)
    }
    for (const [w, c, o] of [[C.shadow, `rgba(0,0,0,${C.dark})`, 1.2], [C.width, `rgba(235,248,255,${C.line})`, 0]]) {
      ctx.lineWidth = w * (depth ? 0.7 : 1)
      ctx.strokeStyle = c
      ctx.beginPath()
      pts.forEach(([qx, qy], i) => (i ? ctx.lineTo(qx + o, qy + o) : ctx.moveTo(qx + o, qy + o)))
      ctx.stroke()
    }
  }
  for (let f = 0; f < C.forks; f++) run(x, y, dir + (rnd() - 0.5) * 1.3, C.len[0] + rnd() * (C.len[1] - C.len[0]), 0)
}
