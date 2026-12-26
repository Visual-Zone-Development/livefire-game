// The Reticle page's right side (design canvas 'Livefire: reticle, presets and drills options', Reticle
// B; owner's pick 2026-12-26): every gun's reticles at the size and outline chosen, each on a bright
// wall and in a dark corner of the game's own maps. The picture is one small file (its left half
// bright, its right half dark), cut from art/screenshots.
//
//   drawReticlePreview(ctx, { look: reticleLook(settings.data), ...previewBox(W, H, safeBottom) })
import { WEAPONS } from '../core/tuning.js'
import { CX, CY, HUD, font } from '../hud/canvas.js'
import { SIZES, drawReticle, reticleReach } from '../hud/reticles.js'
import { UI } from '../hud/ui.js'

/** Where the preview starts (px from the top); the menu beside it lines up with it. */
export const PREVIEW_TOP = 158
const BOX = { left: 540, right: 80, bottom: 104, max: 860 } // px from the edges, and the widest it gets
const CAPTION = 40 // px: the strip at the top that names each half
const LABEL = { w: 124, h: 32 }
const GUNS = ['smg', 'sidearm', 'carbine', 'ranger', 'anvil', 'scattergun', 'longshot', 'hammer']

let picture = null
function backdrop() {
  if (!picture) {
    picture = new Image()
    picture.src = new URL('../../assets/textures/reticle-preview.webp', import.meta.url).href
  }
  return picture
}

/** The preview's box, right of the menu and above the button hints. */
export function previewBox(W, H, safeBottom = 0) {
  const w = Math.min(BOX.max, W - BOX.left - BOX.right)
  return { x: W - BOX.right - w, y: PREVIEW_TOP, w, h: H - safeBottom - BOX.bottom - PREVIEW_TOP }
}

/**
 * Each gun's row: [{ code, y, side }], y its reticle's centre and side (-1 or 1) which way it steps off the
 * middle of its half (previewStep): row by row they go left, right, left, so eight fit where a plain column
 * holds six. The rows are spaced for the largest size, so nothing touches at Extra large and nothing moves
 * as the size changes.
 */
export function previewRows(y, h) {
  const reach = GUNS.map((code) => {
    const r = reticleReach(code)
    return { up: Math.max(r.up * SIZES.xl, LABEL.h / 2), down: Math.max(r.down * SIZES.xl, LABEL.h / 2) }
  })
  // as tight as they go: clear of the row before last (the same side), and a label's height below the last
  const at = []
  for (const [i, r] of reach.entries()) {
    at.push(Math.max(i > 1 ? at[i - 2] + reach[i - 2].down + r.up : r.up, i ? at[i - 1] + LABEL.h + 4 : 0))
  }
  const end = Math.max(...at.map((c, i) => c + reach[i].down))
  const gap = (h - CAPTION - end) / GUNS.length // then the room that's left, shared out
  return GUNS.map((code, i) => ({ code, y: y + CAPTION + at[i] + gap * (i + 0.5), side: i % 2 ? 1 : -1 }))
}

/** How far a row's reticle steps off the middle of the space beside the labels, in a preview w wide. */
export const previewStep = (w) => (w / 2 - LABEL.w / 2) * 0.235

export function drawReticlePreview(ctx, { look, x, y, w, h }) {
  const half = w / 2
  const img = backdrop()
  ctx.save()
  // each half filled by its half of the picture, the overflow cut off
  for (const [i, colour] of ['#c9ccd4', '#0b111b'].entries()) {
    ctx.fillStyle = colour // until the picture has loaded
    ctx.fillRect(x + i * half, y, half, h)
    if (!img.naturalWidth) continue
    const iw = img.naturalWidth / 2, ih = img.naturalHeight
    const s = Math.max(half / iw, h / ih)
    const sw = half / s, sh = h / s
    ctx.drawImage(img, i * iw + (iw - sw) / 2, (ih - sh) / 2, sw, sh, x + i * half, y, half, h)
  }
  ctx.strokeStyle = 'rgba(193,212,243,0.35)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5)
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = '0px'
  ctx.font = font(700, 20)
  ctx.textAlign = 'left'
  ctx.fillStyle = UI.dark
  ctx.fillText('Bright wall', x + 16, y + CAPTION / 2 + 3)
  ctx.textAlign = 'right'
  ctx.fillStyle = UI.ink
  ctx.fillText('Dark corner', x + w - 16, y + CAPTION / 2 + 3)
  for (const row of previewRows(y, h)) {
    for (const mid of [x + half / 2 - LABEL.w / 4, x + half * 1.5 + LABEL.w / 4]) {
      ctx.save()
      ctx.translate(mid + row.side * previewStep(w) - CX, row.y - CY)
      ctx.strokeStyle = ctx.fillStyle = HUD.reticle
      drawReticle(ctx, row.code, 0, false, look)
      ctx.restore()
    }
    ctx.fillStyle = 'rgba(6,10,18,0.9)'
    ctx.fillRect(x + half - LABEL.w / 2, row.y - LABEL.h / 2, LABEL.w, LABEL.h)
    ctx.textAlign = 'center'
    ctx.fillStyle = UI.ink
    ctx.fillText(WEAPONS[row.code].name, x + half, row.y + 1)
  }
  ctx.restore()
}
