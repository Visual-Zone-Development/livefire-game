import { FEEL, WEAPONS } from '../core/tuning.js'
import { CX, CY, H, HUD, W, glowOff, glowOn, text } from './canvas.js'
import { drawHitMarker, drawReticle, reticleLook } from './reticles.js'

/** The Longshot's cross: post px where the heavy posts end, gap px left clear at the centre, ticks every step px, rest: how solid off a target, bracket px half-size, name: px below the rim's top for the gun's name (clear of the score on the brow). */
export const FINE = { post: 150, gap: 14, ticks: 5, step: 24, rest: 0.8, bracket: 20, name: 112 }

/**
 * Zoomed in, Halo-style: a clear circle in the middle and everything outside it dimmed, so it feels
 * like looking down the optic (FEEL.scope per gun). The 2× guns dim to about 60% and keep their own
 * reticle; the Longshot is nearly black outside, with a fine cross (red over an enemy), range ticks, its name and the range in metres to what you're aiming at (d.range, null past its reach). The dim
 * eases in with the zoom (d.ads 0..1). The player's reticle size (d.look) thickens the Longshot's cross
 * and scales the other guns' reticle; a strong outline goes under both.
 */
export function drawScope(ctx, d) {
  const look = d.look ?? reticleLook()
  const s = FEEL.scope[d.code] ?? FEEL.scope.carbine
  const R = s.r
  const k = Math.min(1, Math.max(0, d.ads ?? 1))
  const dim = s.dim * k
  ctx.save()
  // soft inner edge, then the dimmed surround
  const g = ctx.createRadialGradient(CX, CY, R * 0.8, CX, CY, R)
  g.addColorStop(0, 'rgba(4,8,14,0)')
  g.addColorStop(1, `rgba(4,8,14,${dim * 0.85})`)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(CX, CY, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = `rgba(4,8,14,${dim})`
  ctx.beginPath()
  ctx.rect(0, 0, W, H)
  ctx.arc(CX, CY, R, 0, Math.PI * 2, true)
  ctx.fill('evenodd')
  const c = d.onEnemy ? HUD.danger : HUD.reticle
  ctx.strokeStyle = c
  ctx.fillStyle = c
  // the scope's rim
  ctx.globalAlpha = k
  ctx.beginPath()
  ctx.arc(CX, CY, R, 0, Math.PI * 2)
  ctx.lineWidth = 2
  ctx.strokeStyle = s.fine ? c : 'rgba(244,246,250,0.55)'
  ctx.stroke()
  ctx.strokeStyle = c
  if (s.fine) {
    // the Longshot's glass (design canvas, 'Longshot scope'): heavy pale posts from the rim, then a
    // fine cross with ticks to the middle. On an enemy the cross turns red and brackets close round
    // the centre, so the signal isn't the colour alone.
    const F = FINE
    const post = HUD.reticle
    /** Stroke the path: the player's strong outline first, if it's on, then the line. */
    const line = (width) => {
      const colour = ctx.strokeStyle
      if (look.strong) {
        ctx.strokeStyle = look.haloColour
        ctx.lineWidth = (width + look.halo) * look.size
        ctx.stroke()
        ctx.strokeStyle = colour
      }
      ctx.lineWidth = width * look.size
      ctx.stroke()
    }
    ctx.globalAlpha = k * 0.3
    ctx.lineWidth = 1
    ctx.strokeStyle = HUD.line2
    ctx.beginPath()
    ctx.arc(CX, CY, R - 10, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = k
    ctx.strokeStyle = post
    ctx.beginPath()
    ctx.moveTo(CX - R, CY); ctx.lineTo(CX - F.post, CY)
    ctx.moveTo(CX + F.post, CY); ctx.lineTo(CX + R, CY)
    ctx.moveTo(CX, CY + F.post); ctx.lineTo(CX, CY + R)
    line(3)
    // pale like every reticle; red only over an enemy (owner, 2026-12-06: "should not always be red")
    ctx.strokeStyle = c
    ctx.fillStyle = c
    ctx.globalAlpha = k * (d.onEnemy ? 1 : F.rest)
    ctx.beginPath()
    ctx.moveTo(CX - F.post, CY); ctx.lineTo(CX - F.gap, CY)
    ctx.moveTo(CX + F.gap, CY); ctx.lineTo(CX + F.post, CY)
    ctx.moveTo(CX, CY - F.post); ctx.lineTo(CX, CY - F.gap)
    ctx.moveTo(CX, CY + F.gap); ctx.lineTo(CX, CY + F.post)
    for (let i = 1; i <= F.ticks; i++) {
      ctx.moveTo(CX - F.step * i, CY - 6); ctx.lineTo(CX - F.step * i, CY + 6)
      ctx.moveTo(CX + F.step * i, CY - 6); ctx.lineTo(CX + F.step * i, CY + 6)
    }
    for (let i = 1; i <= 4; i++) {
      const y = CY + F.gap + i * 26
      ctx.moveTo(CX - 12 + i * 2, y); ctx.lineTo(CX + 12 - i * 2, y)
    }
    line(1.4)
    if (look.strong) {
      ctx.fillStyle = look.haloColour
      ctx.beginPath()
      ctx.arc(CX, CY, 2.2 * look.size + look.halo, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = c
    }
    ctx.beginPath()
    ctx.arc(CX, CY, 2.2 * look.size, 0, Math.PI * 2)
    ctx.fill()
    if (d.onEnemy) {
      const b = F.bracket, c2 = 8
      ctx.beginPath()
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(CX + sx * b, CY + sy * (b - c2)); ctx.lineTo(CX + sx * b, CY + sy * b); ctx.lineTo(CX + sx * (b - c2), CY + sy * b)
      }
      line(1.8)
    }
    // the readouts inside the glass: the gun's name at the top, the range to what you're on bottom left
    ctx.globalAlpha = k
    ctx.save()
    ctx.letterSpacing = '4px'
    text(ctx, (WEAPONS[d.code]?.name ?? '').toUpperCase(), CX, CY - R + F.name, { size: 20, weight: 700, color: HUD.dim, align: 'center', ts: d.ts })
    ctx.restore()
    text(ctx, d.range != null ? `${d.range} M` : '– M', CX - R * 0.62, CY + R * 0.74, { size: 28, weight: 600, color: HUD.ink, ts: d.ts })
  } else {
    // the gun's own reticle, as at the hip
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    glowOn(ctx)
    drawReticle(ctx, d.code, d.bloom ?? 0, true, look)
    glowOff(ctx)
  }
  ctx.globalAlpha = 1
  text(ctx, `${d.zoom}×`, CX + R * 0.62, CY + R * 0.74, { size: s.fine ? 34 : 28, weight: 700, color: s.fine ? HUD.ink : c, align: 'right', ts: d.ts })
  ctx.restore()
  drawHitMarker(ctx, d)
}
