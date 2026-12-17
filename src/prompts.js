// pushplay runtime v53 — replaced by `update-runtime`; don't edit, extend from game.js.
//
// Button prompts drawn for whatever the player is using: controller buttons as coloured circles
// and pills, keyboard keys as keycaps, touch as tap chips. Never hard-code "Press A": the same
// call reads right on a Deck, a laptop and a phone.
//
//   drawPrompts(ctx, input, [['a', 'Jump'], ['menu', 'Pause']])                    // bottom centre
//   drawPrompts(ctx, input, [['b', 'Back']], { x: 1248, y: 760, align: 'right' })
//   drawPrompts(ctx, input, [['a', 'Play']], { ground: ui.theme.ground })          // on a light screen
//
// The chips are made for a dark screen. Give `ground` (the '#rrggbb' colour they are drawn over)
// and they are drawn in dark shades where that colour is light, so they read with no plate under them.

import { input as defaultInput } from './input.js'

const PAD_COLORS = { a: '#3fbf5f', b: '#e3514f', x: '#3f8fe3', y: '#e8c13c' }
const ROUND = new Set(['a', 'b', 'x', 'y', 'ls', 'rs'])
/** The chips' shades and the words' colour on a dark ground (the default) and on a light one. */
const ON_DARK = { ink: '#eef0f5', pad: 'rgba(255,255,255,0.18)', padEdge: 'rgba(255,255,255,0.55)', touch: 'rgba(255,255,255,0.14)', touchEdge: 'rgba(255,255,255,0.45)', key: 'rgba(255,255,255,0.12)', keyEdge: 'rgba(255,255,255,0.5)', keyTop: 'rgba(255,255,255,0.25)' }
const ON_LIGHT = { ink: '#17141a', pad: 'rgba(23,20,26,0.1)', padEdge: 'rgba(23,20,26,0.8)', touch: 'rgba(23,20,26,0.08)', touchEdge: 'rgba(23,20,26,0.8)', key: 'rgba(23,20,26,0.06)', keyEdge: 'rgba(23,20,26,0.8)', keyTop: 'rgba(255,255,255,0.6)' }

/** The relative luminance of '#rrggbb', or null for any other colour string. */
function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? '')
  if (!m) return null
  const n = parseInt(m[1], 16)
  const c = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * c((n >> 16) & 255) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255)
}

/** The shades for a ground: the dark ones where dark ink reads better on it than light ink does. */
function shadesFor(ground) {
  const g = luminance(ground)
  if (g === null) return ON_DARK
  const ratio = (x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
  return ratio(luminance(ON_LIGHT.ink), g) > ratio(luminance(ON_DARK.ink), g) ? ON_LIGHT : ON_DARK
}

/** Width of one chip in px for the current mode and font size. */
function chipWidth(ctx, input, button, size) {
  const text = input.label(button)
  if (input.mode === 'gamepad' && ROUND.has(button)) return size * 1.5
  return Math.max(size * 1.5, ctx.measureText(text).width + size * 0.9)
}

function drawChip(ctx, input, button, x, y, size, color, shades) {
  const text = input.label(button)
  const h = size * 1.5
  const w = chipWidth(ctx, input, button, size)
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = Math.max(1.5, size * 0.08)
  if (input.mode === 'gamepad') {
    ctx.fillStyle = PAD_COLORS[button] ?? shades.pad
    ctx.strokeStyle = shades.padEdge
    ctx.beginPath()
    if (ROUND.has(button)) ctx.arc(x + w / 2, y, h / 2, 0, Math.PI * 2)
    else ctx.roundRect(x, y - h / 2, w, h, h / 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = PAD_COLORS[button] ? '#10140f' : color
    ctx.font = `700 ${Math.round(size * 0.8)}px system-ui, sans-serif`
    ctx.fillText(text, x + w / 2, y + size * 0.04)
  } else if (input.mode === 'touch') {
    ctx.fillStyle = shades.touch
    ctx.strokeStyle = shades.touchEdge
    ctx.beginPath()
    ctx.roundRect(x, y - h / 2, w, h, h / 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = color
    ctx.font = `600 ${Math.round(size * 0.78)}px system-ui, sans-serif`
    ctx.fillText(text, x + w / 2, y + size * 0.04)
  } else {
    // Keycap: a rounded square with a lighter top edge.
    ctx.fillStyle = shades.key
    ctx.strokeStyle = shades.keyEdge
    ctx.beginPath()
    ctx.roundRect(x, y - h / 2, w, h, size * 0.25)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = shades.keyTop
    ctx.fillRect(x + size * 0.3, y - h / 2 + 1, w - size * 0.6, 2)
    ctx.fillStyle = color
    ctx.font = `600 ${Math.round(size * 0.74)}px system-ui, sans-serif`
    ctx.fillText(text, x + w / 2, y + size * 0.04)
  }
  ctx.restore()
  return w
}

/**
 * Draw [button, action] pairs in a row. Options: x, y (centre line), align 'left' | 'center' |
 * 'right', size (chip height basis, px), gap between pairs, color, font for the action text, and
 * ground: the '#rrggbb' colour the prompts are drawn over. On a light ground the chips are drawn in
 * dark shades and color defaults to a dark ink; with no ground they are made for a dark screen.
 */
export function drawPrompts(ctx, input, pairs, { x = 640, y = 760, align = 'center', size = 26, gap = 34, color, font, ground } = {}) {
  if (!pairs?.length) return
  const shades = shadesFor(ground)
  color ??= shades.ink
  if (Array.isArray(input)) {
    // drawPrompts(ctx, pairs) without an input object
    pairs = input
    input = defaultInput
  }
  ctx.save()
  const labelFont = font ?? `500 ${Math.round(size * 0.9)}px system-ui, sans-serif`
  ctx.font = labelFont
  const widths = pairs.map(([button, text]) => chipWidth(ctx, input, button, size) + size * 0.4 + ctx.measureText(text).width)
  const total = widths.reduce((a, b) => a + b, 0) + gap * (pairs.length - 1)
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  pairs.forEach(([button, text], i) => {
    const w = drawChip(ctx, input, button, cx, y, size, color, shades)
    ctx.font = labelFont
    ctx.fillStyle = color
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, cx + w + size * 0.4, y + size * 0.04)
    cx += widths[i] + gap
  })
  ctx.restore()
}
