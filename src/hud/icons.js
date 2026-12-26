
// Weapon silhouettes rendered from the real models (tools/blender/icons.py), white on clear;
// drawn tinted. A frag kill gets a small drawn grenade instead.
export const ICON_CODES = ['smg', 'sidearm', 'carbine', 'ranger', 'anvil', 'scattergun', 'longshot', 'hammer']
export const ICONS = {}
if (typeof Image !== 'undefined') {
  for (const c of ICON_CODES) {
    const img = new Image()
    img.src = new URL(`../../assets/hud/icon_${c}.png`, import.meta.url).href
    ICONS[c] = img
  }
}
const tinted = new Map() // `${code}|${colour}` → a canvas of the icon in that colour
/** Draw a weapon icon h px tall, its right edge at x (align 'right') or its left edge at x. */
export function icon(ctx, code, x, y, h, colour, align = 'right') {
  const img = ICONS[code]
  if (!img?.complete || !img.naturalWidth) return 0
  const key = `${code}|${colour}`
  let c = tinted.get(key)
  if (!c) {
    c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    g.globalCompositeOperation = 'source-in'
    g.fillStyle = colour
    g.fillRect(0, 0, c.width, c.height)
    tinted.set(key, c)
  }
  const w = (c.width / c.height) * h
  ctx.drawImage(c, align === 'right' ? x - w : x, y - h / 2, w, h)
  return w
}
