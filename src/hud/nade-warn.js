// The live grenade warning (design canvas, 'A live grenade near you'; owner's pick 2026-12-06): while
// a live grenade is inside its blast radius of you, an accent arc on a ring round the reticle points
// at it, with a grenade chip and the distance in metres beyond it. Whose grenade it is doesn't matter: your
// own hurts you too.
import { CX, CY, HUD, text } from './canvas.js'

const DEG = Math.PI / 180
/** ring: the arc's radius round the reticle (px); half: half its sweep; chip: the grenade chip's radius, out px beyond the ring, the distance label px beyond that; most: how many show at once. */
export const WARN = { ring: 150, half: 24 * DEG, chip: 26, out: 40, label: 28, most: 2 }

/**
 * The grenades to warn about, nearest first: [{ angle, dist }]. angle is from straight ahead,
 * clockwise (as the damage arcs); dist in metres from your middle. me: { x, y, z } at your feet.
 */
export function nadeWarnings(me, yaw, grenades, radius, height = 0.9) {
  const out = []
  for (const g of Object.values(grenades ?? {})) {
    const dist = Math.hypot(g.x - me.x, g.y - (me.y + height), g.z - me.z)
    if (dist <= radius) out.push({ angle: Math.atan2(g.x - me.x, g.z - me.z) - yaw, dist })
  }
  return out.sort((a, b) => a.dist - b.dist).slice(0, WARN.most)
}

export function warningLabelRadius(ts = 1) {
  return WARN.ring + WARN.out + WARN.chip + WARN.label * ts
}

/** Whether any of a warning (its arc, chip or distance) lands in a box { x0, x1, y0, y1 } of the screen. */
export function warningCrosses(w, box, ts = 1) {
  const a = w.angle - Math.PI / 2
  const hits = (r, angle, hw, hh) => {
    const x = CX + Math.cos(angle) * r, y = CY + Math.sin(angle) * r
    return x + hw > box.x0 && x - hw < box.x1 && y + hh > box.y0 && y - hh < box.y1
  }
  return hits(warningLabelRadius(ts), a, 30 * ts, 15 * ts) || hits(WARN.ring + WARN.out, a, WARN.chip, WARN.chip) ||
    [-1, -0.5, 0, 0.5, 1].some((k) => hits(WARN.ring, a + k * WARN.half, 7, 7))
}

export function drawNadeWarnings(ctx, d) {
  for (const w of d.nades ?? []) {
    const a = w.angle - Math.PI / 2 // canvas angles start at 3 o'clock
    const pulse = 0.75 + 0.25 * Math.abs(Math.sin((d.t ?? 0) * 9))
    ctx.save()
    ctx.lineCap = 'butt'
    ctx.strokeStyle = HUD.halo
    ctx.lineWidth = 13
    ctx.beginPath()
    ctx.arc(CX, CY, WARN.ring, a - WARN.half, a + WARN.half)
    ctx.stroke()
    ctx.globalAlpha = pulse
    ctx.strokeStyle = HUD.accent
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.arc(CX, CY, WARN.ring, a - WARN.half, a + WARN.half)
    ctx.stroke()
    ctx.globalAlpha = 1
    // the chip: a grenade's shape in a dark disc, just outside the ring, and the distance under it
    const gx = CX + Math.cos(a) * (WARN.ring + WARN.out), gy = CY + Math.sin(a) * (WARN.ring + WARN.out)
    ctx.beginPath()
    ctx.arc(gx, gy, WARN.chip, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(8,14,24,0.78)'
    ctx.fill()
    ctx.strokeStyle = HUD.accent
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = HUD.ink
    ctx.beginPath()
    ctx.arc(gx, gy + 4, 11, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(gx - 4.5, gy - 14, 9, 8)
    ctx.restore()
    // the distance sits beyond the chip, away from the reticle, so it never lands on the arc
    const tr = warningLabelRadius(d.ts)
    text(ctx, `${Math.max(1, Math.round(w.dist))} M`, CX + Math.cos(a) * tr, CY + Math.sin(a) * tr, { size: 26, weight: 700, color: HUD.accent, align: 'center', ts: d.ts })
  }
}
