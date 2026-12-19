// Getting hit: the arcs pointing at who hit you, and the visor reacting to your shield.
import { CX, CY, H, HUD, W, glowOn } from './canvas.js'
import { drawDownEdge, drawShieldDown, shieldDown } from './shield-down.js'

let tint

export function drawDamage(ctx, d) {
  const hits = d.damage
  if (!hits?.length) return
  // Keep a single broad arc for repeated rounds from the same direction.
  // Cosine accounts for bearings that straddle the ±π boundary.
  const crossfire = hits.length > 1 && hits.some(a => Math.cos(a.angle - hits[0].angle) < 0.98)
  const half = crossfire ? 0.16 : 0.42
  for (const a of hits) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, a.t)
    const health = a.kind === 'health'
    ctx.lineCap = 'round'
    // Keep the last impact direction as you turn, without tracking the shooter after the shot.
    const center = a.angle - (d.yaw ?? 0) - Math.PI / 2
    const from = center - half, to = center + half
    const R = 122
    ctx.strokeStyle = HUD.halo
    ctx.lineWidth = health ? 14 : 10
    ctx.beginPath()
    ctx.arc(CX, CY, R, from, to)
    ctx.stroke()
    ctx.strokeStyle = HUD.danger
    ctx.lineWidth = health ? 9 : 6
    ctx.beginPath()
    ctx.arc(CX, CY, R, from, to)
    ctx.stroke()
    if (health) {
      ctx.strokeStyle = HUD.health
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(CX, CY, R - 12, from, to)
      ctx.stroke()
    }
    ctx.restore()
  }
}

/**
 * The visor reacting to your shield (Halo's language): a cyan crackle on the side a shield hit came
 * from; an amber edge that breathes while the shield is low; on the break a white flash and
 * electric cracks round the edge; red edges on a health hit; a cyan pulse when the shield is full.
 * d.fb: { shield: { t, angle } | null, broke, shards, health, full } with each t counting down from 1.
 */
export function drawVisorFx(ctx, d) {
  const fb = d.fb ?? {}
  // Blend the broad gradients at low resolution, retaining sharp lines on the HUD.
  if (d.compact) {
    if (fb.health > 0 || fb.shield?.t > 0 || fb.broke > 0 || (d.live && d.me.sh <= 21)) {
      const w = Math.ceil(W / 6), h = Math.ceil(H / 6)
      if (!tint || tint.canvas.width !== w || tint.canvas.height !== h) {
        const layer = document.createElement('canvas')
        layer.width = w
        layer.height = h
        tint = layer.getContext('2d')
      }
      tint.setTransform(w / W, 0, 0, h / H, 0, 0)
      tint.clearRect(0, 0, W, H)
      drawTints(tint, d, fb)
      drawDownEdge(tint, d)
      ctx.drawImage(tint.canvas, 0, 0, W, H)
    }
  } else drawTints(ctx, d, fb)
  ctx.save()
  if (fb.shield?.t > 0) {
    const a = fb.shield.angle
    const sx = CX + Math.sin(a) * W * 0.62, sy = CY - Math.cos(a) * H * 0.62
    crackle(ctx, sx, sy, 3, 150, fb.shield.seed ?? 1, `rgba(214,236,255,${0.9 * fb.shield.t})`)
  }
  if (fb.broke > 0) {
    const k = fb.broke
    const c = `rgba(255,255,255,${0.95 * k})`
    crackle(ctx, 0, H * 0.3, 4, 210, 11, c)
    crackle(ctx, W, H * 0.28, 4, 210, 23, c)
    crackle(ctx, 0, H * 0.82, 3, 180, 37, c)
    crackle(ctx, W, H * 0.8, 3, 180, 41, c)
  }
  // Shield full again: one cyan pulse round the visor.
  if (fb.full > 0) {
    ctx.strokeStyle = `rgba(127,233,255,${0.35 * fb.full})`
    ctx.lineWidth = 14
    ctx.strokeRect(7, 7, W - 14, H - 14)
  }
  ctx.restore()
  drawShieldDown(ctx, d)
}

function drawTints(ctx, d, fb) {
  const sh = d.me.sh
  const edge = (colour, alpha, inner = 0.42) => {
    if (alpha <= 0.002) return
    const g = ctx.createRadialGradient(CX, CY, H * inner, CX, CY, H * 0.92)
    g.addColorStop(0, `rgba(${colour},0)`)
    g.addColorStop(1, `rgba(${colour},${alpha})`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  ctx.save()
  // Low shield: a breathing amber edge. No shield is shield-down.js's red edge and cracks.
  if (sh > 0 && sh <= 21 && d.live) edge('255,170,60', 0.12 + 0.07 * Math.sin(d.t * 8))
  // Health hit: red edges that close in.
  if (fb.health > 0) {
    edge('255,30,46', 0.6 * fb.health, 0.3)
    ctx.fillStyle = `rgba(0,0,0,${0.12 * fb.health})`
    ctx.fillRect(0, 0, W, H)
  }
  // Shield hit: a cyan glow and a crackle on the side the shot came from.
  if (fb.shield?.t > 0) {
    const a = fb.shield.angle
    const sx = CX + Math.sin(a) * W * 0.62, sy = CY - Math.cos(a) * H * 0.62
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 520)
    g.addColorStop(0, `rgba(127,233,255,${0.45 * fb.shield.t})`)
    g.addColorStop(1, 'rgba(127,233,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  // Shield break: a white flash, then a cyan edge with cracks all round.
  if (fb.broke > 0) {
    const k = fb.broke
    ctx.fillStyle = `rgba(255,255,255,${(d.reduced ? 0.12 : 0.28) * Math.max(0, (k - 0.6) / 0.4)})`
    ctx.fillRect(0, 0, W, H)
    edge('127,233,255', 0.65 * k, 0.38)
  }
  ctx.restore()
}

/** Jagged electric lines reaching in from (x, y): n forks of about len px, the same for one seed. */
function crackle(ctx, x, y, n, len, seed, colour) {
  let s = seed * 9301 + 49297
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  const dir = Math.atan2(CY - y, CX - x)
  ctx.save()
  ctx.strokeStyle = colour
  ctx.lineWidth = 1.8
  glowOn(ctx, 'rgba(127,233,255,0.9)', 8)
  for (let f = 0; f < n; f++) {
    let px = x, py = y
    let a = dir + (rnd() - 0.5) * 1.6
    ctx.beginPath()
    ctx.moveTo(px, py)
    const steps = 6
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 1.1
      px += Math.cos(a) * (len / steps)
      py += Math.sin(a) * (len / steps)
      ctx.lineTo(px, py)
    }
    ctx.stroke()
  }
  ctx.restore()
}
