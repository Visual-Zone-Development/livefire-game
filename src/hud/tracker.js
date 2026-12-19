import { H, HUD, text } from './canvas.js'

export const RANGE = 18
const R = 76

// Sample remote positions independently of the render rate. Hold a contact
// briefly between snapshots, but never follow a crouching or dead opponent.
export class MotionTracker {
  samples = new Map()
  update(players, self, origin, t) {
    const contacts = []
    const sin = Math.sin(origin.yaw), cos = Math.cos(origin.yaw)
    for (const id of this.samples.keys()) if (!players[id]?.al) this.samples.delete(id)
    for (const id in players) {
      const p = players[id]
      if (id === self || !p.al) continue
      const mate = p.t === players[self]?.t
      const old = this.samples.get(id)
      if (!mate) {
        if (p.cr && !p.sl) {
          this.samples.delete(id)
          continue
        }
        if (!old || t - old.t > 0.5 || t < old.t) {
          this.samples.set(id, { x: p.x, z: p.z, t, until: -1 })
          if (!p.sl && !p.sp) continue
        } else {
          const dt = t - old.t
          if (dt >= 0.08) {
            const distance = Math.hypot(p.x - old.x, p.z - old.z)
            if (distance > dt && distance < 20 * dt + 1) old.until = t + 0.19
            old.x = p.x
            old.z = p.z
            old.t = t
          }
          if (!p.sl && !p.sp && t > old.until) continue
        }
      }
      const x = p.x - origin.x, z = p.z - origin.z
      if (x * x + z * z > RANGE * RANGE) continue
      contacts.push({ x: (x * cos - z * sin) / RANGE, y: -(x * sin + z * cos) / RANGE, mate })
    }
    return contacts
  }
}

export function drawTracker(ctx, d) {
  ctx.save()
  ctx.translate(58 + R, H - 90 - R)
  const circle = (x, y, r) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
  }
  circle(0, 0, R)
  ctx.fillStyle = 'rgba(8,27,45,.68)'
  ctx.fill()
  ctx.lineWidth = 1.6
  ctx.strokeStyle = '#9dcee8'
  ctx.stroke()
  ctx.strokeStyle = 'rgba(151,215,255,.32)'
  for (const r of [R / 3, R * 2 / 3]) {
    circle(0, 0, r)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, R, -2.25, -0.89)
  ctx.fillStyle = 'rgba(146,214,255,.09)'
  ctx.fill()
  ctx.strokeStyle = HUD.halo
  for (const p of d.contacts) {
    circle(p.x * (R - 6), p.y * (R - 6), p.mate ? 5 : 6)
    ctx.fillStyle = p.mate ? '#ffe392' : '#ff5969'
    ctx.fill()
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(0, -10)
  ctx.lineTo(8, 7)
  ctx.lineTo(0, 4)
  ctx.lineTo(-8, 7)
  ctx.closePath()
  ctx.fillStyle = HUD.energy
  ctx.stroke()
  ctx.fill()
  text(ctx, RANGE + 'm', R - 6, R - 8, { size: 22, ts: d.ts, color: HUD.shield })
  ctx.letterSpacing = '2px'
  text(ctx, d.location, 0, R + 26, { align: 'center', size: 22, ts: d.ts, color: HUD.shield })
  ctx.restore()
}
