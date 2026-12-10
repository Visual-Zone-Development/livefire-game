// The menus' look (HUD.md → Menus; the Arena direction in the dark, owner's pick 2026-12-06): dark
// glass over the 3D scene, the cover's orange-red as the accent, square plates each with a straight edge bar, uppercase headings. Every screen outside the
// match draws with these, over the kit's menus (menu.js only handles input and layout here).
//
//   shade(ctx, W, H)                          the dark wash on the left that keeps text readable
//   header(ctx, x, y, { eyebrow, title, sub }) a left-aligned heading block; returns its bottom y
//   drawMenu(ctx, menu, { font, desc })        a kit menu, drawn in this style
//   panel(ctx, x, y, w, h)                     a frosted-glass panel with an angled corner

import { font, slant } from './canvas.js'

export { slant }

export const UI = {
  ink: '#f4f6fa',
  quiet: '#b9c4d2',
  dark: '#0b111b',
  accent: '#ff5a3c', // the cover's armour orange-red
  blue: '#3d8bff',
  core: '#b48cff',
  glass: 'rgba(10,15,24,0.62)',
  line: 'rgba(255,255,255,0.16)'
}
const EDGE = 8 // px: the straight bar on the left of every menu plate


/** The wash on the left (where the menus sit) over the bright arena, fading out by mid-screen. */
export function shade(ctx, W, H, { width = 0.62, strength = 0.86 } = {}) {
  const g = ctx.createLinearGradient(0, 0, W * width, 0)
  g.addColorStop(0, `rgba(7,11,19,${strength})`)
  g.addColorStop(0.55, `rgba(7,11,19,${strength * 0.55})`)
  g.addColorStop(1, 'rgba(7,11,19,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // and a soft floor of shade under the prompt bar
  const b = ctx.createLinearGradient(0, H - 140, 0, H)
  b.addColorStop(0, 'rgba(7,11,19,0)')
  b.addColorStop(1, 'rgba(7,11,19,0.7)')
  ctx.fillStyle = b
  ctx.fillRect(0, H - 140, W, 140)
}

/** A frosted-glass panel with its top-right corner cut. */
export function panel(ctx, x, y, w, h, { fill = UI.glass, cut = 22 } = {}) {
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w - cut, y)
  ctx.lineTo(x + w, y + cut)
  ctx.lineTo(x + w, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = UI.line
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}

/** Eyebrow (small accent caps), title (big caps) and an optional line under it. Returns the bottom y. */
export function header(ctx, x, y, { eyebrow = '', title = '', sub = '', size = 96 }) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (eyebrow) {
    ctx.fillStyle = UI.accent
    slant(ctx, x, y - 18, 30, 6, 4)
    ctx.fill()
    ctx.font = font(700, 22)
    ctx.letterSpacing = '4px'
    ctx.fillText(eyebrow.toUpperCase(), x + 44, y - 8)
  }
  ctx.font = font(700, size)
  ctx.letterSpacing = `${Math.round(size * 0.04)}px`
  ctx.fillStyle = UI.ink
  ctx.shadowColor = 'rgba(0,0,0,0.45)'
  ctx.shadowBlur = 18
  const ty = y + size * 0.86
  ctx.fillText(title.toUpperCase(), x - 4, ty)
  ctx.shadowBlur = 0
  let bottom = ty + 10
  if (sub) {
    ctx.font = font(600, 24)
    ctx.letterSpacing = '1px'
    ctx.fillStyle = UI.quiet
    ctx.fillText(sub, x, ty + 40)
    bottom = ty + 52
  }
  ctx.restore()
  return bottom
}

/**
 * A kit menu (menu.js) drawn in this style: each item a square plate of dark glass with a grey bar
 * on its left edge; the selected one is solid white with dark text and an orange bar. desc: { [id]: text } shows a line about the selected item.
 */
export function drawMenu(ctx, menu, { font: f = font(700, 28), desc = null, small = font(600, 22) } = {}) {
  const sel = menu.selected
  ctx.save()
  ctx.textBaseline = 'middle'
  menu.items.forEach((it, i) => {
    const r = menu.rect(i)
    const on = it === sel
    ctx.globalAlpha = it.disabled ? 0.4 : 1
    ctx.fillStyle = on ? 'rgba(244,246,250,0.96)' : 'rgba(10,15,24,0.58)'
    ctx.fillRect(r.x, r.y, r.w, r.h)
    if (on) {
      // a soft orange glow off the selected plate's edge
      const g = ctx.createLinearGradient(r.x - 26, 0, r.x, 0)
      g.addColorStop(0, 'rgba(255,90,60,0)')
      g.addColorStop(1, 'rgba(255,90,60,0.4)')
      ctx.fillStyle = g
      ctx.fillRect(r.x - 26, r.y, 26, r.h)
    } else {
      ctx.fillStyle = UI.line
      ctx.fillRect(r.x, r.y + r.h - 1.5, r.w, 1.5)
    }
    // every plate's straight edge bar: grey, or the accent on the selected one
    ctx.fillStyle = on ? UI.accent : 'rgba(185,196,210,0.55)'
    ctx.fillRect(r.x, r.y, EDGE, r.h)
    const cy = r.y + r.h / 2 + 1
    ctx.font = f
    ctx.letterSpacing = '2px'
    ctx.fillStyle = on ? UI.dark : UI.ink
    ctx.textAlign = 'left'
    ctx.fillText(it.label.toUpperCase(), r.x + 34, cy)
    if (menu.display && ['toggle', 'range', 'choice'].includes(it.type)) {
      const value = menu.display(it)
      ctx.textAlign = 'right'
      ctx.letterSpacing = '1px'
      ctx.fillStyle = on ? UI.dark : UI.quiet
      ctx.fillText(on ? `‹  ${value}  ›` : value, r.x + r.w - 22, cy)
    } else if (on) {
      ctx.textAlign = 'right'
      ctx.fillStyle = UI.accent
      ctx.fillText('›', r.x + r.w - 18, cy)
    }
  })
  ctx.globalAlpha = 1
  const text = desc && sel && desc[sel.id]
  if (text) {
    const last = menu.rect(menu.items.length - 1)
    ctx.font = small
    ctx.letterSpacing = '0px'
    ctx.textAlign = 'left'
    ctx.fillStyle = UI.quiet
    ctx.fillText(text, last.x + 4, last.y + last.h + 34)
  }
  ctx.restore()
}
