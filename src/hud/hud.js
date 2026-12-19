// The visor HUD (HUD.md, layout A), drawn on the 2D canvas over the 3D world at 1280×800: the
// compass and the score on the brow, the shield arch low in the middle, ammo bottom right, the kill
// feed top right. Thin glowing visor lines; every label ≥ 26 px (scaled by Settings text size).
// Each piece is its own file in src/hud/; this one draws them in order.
//
//   drawHud(ctx, d)   d is assembled by game.js each frame (see the fields each piece reads)
import { drawAmmo } from './ammo.js'
import { drawCompass } from './compass.js'
import { drawFrame } from './frame.js'
import { CX, H, HUD, font, slant, text } from './canvas.js'
import { drawFeed } from './feed.js'
import { drawMarkers } from './markers.js'
import { drawNadeWarnings } from './nade-warn.js'
import { drawCrosshair } from './reticles.js'
import { drawScoreboard } from './scoreboard.js'
import { drawSpectating, drawSplash } from './splash.js'
import { drawDamage, drawVisorFx } from './visor.js'
import { drawVitals } from './vitals.js'

export function drawHud(ctx, d) {
  const ts = d.ts ?? 1
  ctx.save()
  // Only the visor moves. Keep sights and world-space indicators on the aim axis.
  if (!d.reduced) {
    const [x, y] = d.sway ?? [0, 0]
    const impact = (d.hitFlash ?? 0) / 0.08
    ctx.translate(x, y + 3 * impact * impact)
  }

  drawFrame(ctx)
  if (!d.roster) drawCompass(ctx, d)
  if (d.me?.al) {
    drawVitals(ctx, d)
    if (!d.roster) drawAmmo(ctx, d)
  }
  ctx.restore()
  ctx.save()
  if (d.me?.al) {
    drawCrosshair(ctx, d)
    drawDamage(ctx, d)
    drawNadeWarnings(ctx, d)
  }
  // the Tab scoreboard takes the middle of the screen: what it would cut across gives way
  if (!d.roster) drawScoreboard(ctx, d)
  if (!d.roster) drawFeed(ctx, d)
  drawMarkers(ctx, d)
  if (d.prompt) {
    // a glass chip with an accent edge, like a selected menu item turned dark
    ctx.font = font(700, 26, ts)
    const pw = ctx.measureText(d.prompt).width + 48
    ctx.fillStyle = HUD.glass
    slant(ctx, CX - pw / 2, H - 250, pw, 40, 8)
    ctx.fill()
    ctx.fillStyle = HUD.accent
    slant(ctx, CX - pw / 2, H - 250, 6, 40, 8)
    ctx.fill()
    text(ctx, d.prompt, CX + 4, H - 230, { size: 26, color: HUD.ink, weight: 700, align: 'center', ts })
  }
  ctx.restore()

  // Full-screen moments (not swayed).
  if (d.me?.al) drawVisorFx(ctx, d)
  if (d.splash) drawSplash(ctx, d)
  if (d.spectating) drawSpectating(ctx, d)
}
