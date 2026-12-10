// The visor's frame (HUD.md, layout A), as on the design canvas: a thin curved line in each corner
// of your view with two short ticks beside it, as if you were looking out through the helmet in the
// concept art. Decoration only: nothing you act on is drawn here, so it may sit outside the safe margin.
import { H, HUD, W, glowOn } from './canvas.js'

/** One corner (the top left; the others mirror it): the curve's start, control and end, and the two ticks [x, y, length]. rim: the lower rim's ends and its middle, px from the bottom edge. */
export const FRAME = { from: [34, 210], bend: [36, 44], to: [240, 36], ticks: [[34, 236, 40], [46, 240, 22]], line: 1.6, rim: [-28, 12] }

export function drawFrame(ctx) {
  const F = FRAME
  ctx.save()
  // the helmet's lower rim: a dark sliver along the bottom edge, curving down in the middle
  ctx.beginPath()
  ctx.moveTo(0, H + F.rim[0])
  ctx.quadraticCurveTo(W / 2, H + F.rim[1], W, H + F.rim[0])
  ctx.lineTo(W, H)
  ctx.lineTo(0, H)
  ctx.closePath()
  ctx.fillStyle = 'rgba(5,8,14,0.9)'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(0, H + F.rim[0])
  ctx.quadraticCurveTo(W / 2, H + F.rim[1], W, H + F.rim[0])
  ctx.strokeStyle = 'rgba(168,236,255,0.55)'
  ctx.lineWidth = 1.4
  ctx.stroke()
  ctx.lineCap = 'round'
  glowOn(ctx, 'rgba(168,236,255,0.5)', 5)
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      ctx.save()
      ctx.translate(sx < 0 ? W : 0, sy < 0 ? H : 0)
      ctx.scale(sx, sy)
      ctx.strokeStyle = HUD.frame
      ctx.lineWidth = F.line
      ctx.beginPath()
      ctx.moveTo(...F.from)
      ctx.quadraticCurveTo(...F.bend, ...F.to)
      ctx.stroke()
      ctx.globalAlpha = 0.55
      ctx.lineWidth = 1.2
      ctx.beginPath()
      for (const [x, y, len] of F.ticks) (ctx.moveTo(x, y), ctx.lineTo(x, y + len))
      ctx.stroke()
      ctx.restore()
    }
  }
  ctx.restore()
}
