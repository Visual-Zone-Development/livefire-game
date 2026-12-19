import { TUNING } from '../core/tuning.js'
import { CX, W, HUD, font, glowOff, glowOn, slant, text } from './canvas.js'

export const BAR = { y: 58, get width() { return Math.min(560, W * 0.32) }, height: 19 }
export const BREAK = { n: 24, rise: [28, 105], drift: 70, sink: 20, size: [3, 9], warn: { w: 16, h: 16, gap: 6, off: 12 } }

// A shallow bow and short bevels keep both ends distinct on bright sky.
function shieldPath(ctx, x, y, w, h) {
  ctx.beginPath()
  ctx.moveTo(x, y + h / 2)
  ctx.lineTo(x + 12, y)
  ctx.quadraticCurveTo(CX, y + 6, x + w - 12, y)
  ctx.lineTo(x + w, y + h / 2)
  ctx.lineTo(x + w - 12, y + h)
  ctx.quadraticCurveTo(CX, y + h + 6, x + 12, y + h)
  ctx.closePath()
}

export function breakShards(k) {
  const B = BREAK
  let s = 7 * 9301 + 49297
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  const p = Math.max(0, Math.min(1, k))
  const out = 1 - (1 - p) ** 3
  return Array.from({ length: B.n }, () => {
    const x0 = CX + (rnd() - 0.5) * (BAR.width - 24)
    const y0 = BAR.y + BAR.height / 2
    const rise = B.rise[0] + rnd() * (B.rise[1] - B.rise[0])
    const drift = (rnd() * 2 - 1) * B.drift
    const spin = (rnd() * 2 - 1) * 5
    const size = B.size[0] + rnd() * (B.size[1] - B.size[0])
    const solid = 0.35 + rnd() * 0.5
    return { x: x0 + drift * out, y: y0 + rise * out + B.sink * p * p, rot: spin * p + rnd() * 6, size, alpha: solid * (1 - p * p) }
  })
}

function drawShards(ctx, k) {
  ctx.save()
  glowOn(ctx, 'rgba(168,236,255,0.8)', 8)
  for (const sh of breakShards(k)) {
    if (sh.alpha <= 0.01) continue
    const z = sh.size
    ctx.save()
    ctx.translate(sh.x, sh.y)
    ctx.rotate(sh.rot)
    ctx.beginPath()
    ctx.moveTo(-z, -z * 0.5); ctx.lineTo(z * 0.7, -z * 0.8); ctx.lineTo(z, z * 0.6); ctx.lineTo(-z * 0.5, z * 0.8)
    ctx.closePath()
    ctx.globalAlpha = sh.alpha
    ctx.fillStyle = HUD.shield
    ctx.fill()
    ctx.globalAlpha = Math.min(1, sh.alpha * 1.6)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

export function drawVitals(ctx, d) {
  const sh = d.me.sh, hp = d.me.hp
  const fb = d.fb ?? {}
  const k = Math.max(0, Math.min(1, sh / TUNING.vitals.shield))
  const held = d.regen === 'held'
  const low = sh > 0 && sh <= 21
  const down = sh <= 0
  const blink = fb.broke > 0 && Math.floor(fb.broke * 8) % 2 === 0 // the break: the bar blinks twice
  ctx.save()

  const { width, height, y } = BAR
  const x = CX - width / 2
  shieldPath(ctx, x, y, width, height)
  ctx.strokeStyle = HUD.halo
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.fillStyle = down ? 'rgba(151,18,36,.65)' : 'rgba(7,28,46,.74)'
  ctx.fill()
  ctx.save()
  ctx.clip()
  const fill = ctx.createLinearGradient(0, y, 0, y + height + 3)
  fill.addColorStop(0, '#f3feff')
  fill.addColorStop(0.55, low ? HUD.health : '#80bde4')
  fill.addColorStop(1, low ? '#ffd490' : '#caefff')
  ctx.fillStyle = fill
  ctx.globalAlpha = held ? 0.5 : 0.94
  ctx.fillRect(x, y, k * width, height + 4)
  if (d.regen === 'waiting' && !d.reduced) {
    const pos = x + width * (1 - d.t % 0.9 / 0.9)
    const light = ctx.createLinearGradient(pos - 42, 0, pos + 42, 0)
    light.addColorStop(0, 'rgba(210,245,255,0)')
    light.addColorStop(0.5, '#d6faff')
    light.addColorStop(1, 'rgba(210,245,255,0)')
    ctx.fillStyle = light
    ctx.fillRect(pos - 42, y, 84, height + 4)
  }
  if (d.hitFlash > 0 || d.regen === 'charging') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(x + k * width - 4, y, 5, height + 4)
  }
  ctx.restore()
  ctx.strokeStyle = blink ? '#fff' : down ? HUD.danger : low ? HUD.health : '#d2f4ff'
  ctx.lineWidth = 1.8
  if (!d.compact) glowOn(ctx, ctx.strokeStyle, 6)
  ctx.stroke()
  glowOff(ctx)
  const healthWidth = width * 0.66
  const healthX = CX - healthWidth / 2
  const critical = hp <= TUNING.vitals.health / 3
  ctx.fillStyle = HUD.halo
  ctx.fillRect(healthX - 1, y + 29, healthWidth + 2, 6)
  ctx.fillStyle = critical ? HUD.danger : HUD.shield
  ctx.fillRect(healthX, y + 30, healthWidth * Math.max(0, Math.min(1, hp / TUNING.vitals.health)), 4)

  const status = critical ? ['HEALTH LOW', HUD.danger] : down ? ['SHIELD DOWN', HUD.danger] : held ? ['RECHARGE HELD', HUD.visor] : low ? ['SHIELD LOW', HUD.health] : null
  if (status) {
    ctx.letterSpacing = '2px'
    ctx.font = font(700, 24, d.ts)
    const sw = ctx.measureText(status[0]).width + 40
    const sh2 = Math.round(30 * (d.ts ?? 1))
    const y = BAR.y + 44
    slant(ctx, CX - sw / 2 - 4, y, sw, sh2, 8)
    ctx.fillStyle = 'rgba(8,14,24,0.72)'
    ctx.fill()
    ctx.strokeStyle = status[1]
    ctx.lineWidth = 1.4
    ctx.stroke()
    text(ctx, status[0], CX + 1, y + sh2 / 2 + 1, { color: HUD.ink, weight: 700, ts: d.ts, size: 24, align: 'center' })
    if (down && !critical) {
      // warning triangles either side of SHIELD DOWN: a shape as well as the red, so it isn't colour alone
      const T = BREAK.warn
      for (const side of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const tx = CX + side * (sw / 2 + T.off + T.w / 2 + i * (T.w + T.gap))
          ctx.beginPath()
          ctx.moveTo(tx, y + (sh2 - T.h) / 2); ctx.lineTo(tx + T.w / 2, y + (sh2 + T.h) / 2); ctx.lineTo(tx - T.w / 2, y + (sh2 + T.h) / 2)
          ctx.closePath()
          ctx.fillStyle = HUD.health
          ctx.fill()
          ctx.strokeStyle = HUD.halo
          ctx.lineWidth = 1
          ctx.stroke()
        }
      }
    }
  }
  if (!d.reduced && fb.shards > 0) drawShards(ctx, 1 - fb.shards)
  ctx.restore()
}
