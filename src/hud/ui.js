// Livefire's menu canvas. The kit owns input and the row rectangles.
import { sliderRect } from '../screens/menu-layout.js'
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
export function shade(ctx, W, H, title) {
  const wash = ctx.createLinearGradient(0, 0, W, 0)
  wash.addColorStop(0, '#050c16fb')
  wash.addColorStop(0.22, '#060e1bea')
  wash.addColorStop(0.43, title ? '#091324ac' : '#081224df')
  wash.addColorStop(0.74, title ? '#08102000' : '#081222aa')
  wash.addColorStop(1, title ? '#050d1722' : '#081221a6')
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, W, H)
  const floor = ctx.createLinearGradient(0, 0, 0, H)
  floor.addColorStop(0, '#02081455')
  floor.addColorStop(0.31, '#02081400')
  floor.addColorStop(0.68, '#02081400')
  floor.addColorStop(1, '#050b16f2')
  ctx.fillStyle = floor
  ctx.fillRect(0, 0, W, H)
}

/** A strip of tabs [{ id, label, x, y, w, h }]: the current one white over a straight accent edge. */
export function drawTabs(ctx, tabs, current) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = '0px'
  ctx.font = font(700, 23)
  for (const t of tabs) {
    const on = t.id === current
    ctx.fillStyle = on ? UI.ink : 'rgba(8,14,24,0.8)'
    ctx.fillRect(t.x, t.y, t.w, t.h)
    if (on) {
      ctx.fillStyle = UI.accent
      ctx.fillRect(t.x, t.y + t.h - 4, t.w, 4)
    } else {
      ctx.strokeStyle = UI.line
      ctx.lineWidth = 1.5
      ctx.strokeRect(t.x + 0.75, t.y + 0.75, t.w - 1.5, t.h - 1.5)
    }
    ctx.fillStyle = on ? UI.dark : UI.ink
    ctx.fillText(t.label, t.x + t.w / 2, t.y + t.h / 2, t.w - 20)
  }
  ctx.restore()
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

// Unit paths, shared by the title, pause, results and room menus.
const paths = {
  play: 'M2 12h20 M12 2C5 8 5 16 12 22C19 16 19 8 12 2 M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0',
  practice: 'M4 7h16v13H4z M12 7V3 M10 3h4 M8 12v2 M16 12v2 M1 11v5 M23 11v5',
  range: 'M12 1v6 M12 17v6 M1 12h6 M17 12h6 M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M12 11v2',
  howto: 'M12 6Q8 3 2 4V19Q8 18 12 21Q16 18 22 19V4Q12 3 12 6V21',
  restartAudio: 'M3 9h4l6-5v16l-6-5H3z M16 8q4 4 0 8 M19 5q6 7 0 14',
  settings: 'M3 6h4m4 0h10 M3 12h11m4 0h3M3 18h3m4 0h11M7 4h4v4H7z M14 10h4v4h-4z M6 16h4v4H6z',
  arrow: 'M4 12h16 M13 5l7 7-7 7',
  back: 'M20 12H4 M11 5l-7 7 7 7',
  start: 'M6 3l14 9-14 9z',
  title: 'M2 11L12 3l10 8 M5 9v12h14V9 M10 21v-7h4v7',
  host: 'M3 3h18v18H3z M7 12h10 M12 7v10',
  join: 'M13 4h8v16h-8 M2 12h14 M10 6l6 6-6 6',
  rematch: 'M5 7a9 9 0 1 1-1 9M4 2v6h6'
}
const aliases = {
  controls: 'settings',
  rules: 'settings',
  setup: 'settings',
  resume: 'start',
  quick: 'play',
  leave: 'back',
  'quit-to-library': 'back',
  retry: 'rematch'
}
const icons = new Map()
function glyph(ctx, name, x, y) {
  if (!icons.has(name)) icons.set(name, new Path2D(paths[name]))
  ctx.save()
  ctx.translate(x, y - 12)
  ctx.lineWidth = 1.8
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.strokeStyle = ctx.fillStyle
  ctx.stroke(icons.get(name))
  ctx.restore()
}

export function brand(ctx, x, y, label, home = false, ts = 1) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = UI.accent
  for (const [dx, w, h] of [
    [0, 15, 29],
    [20, 11, 24],
    [36, 8, 20]
  ]) {
    slant(ctx, x + dx, y - 14, w, h, 9)
    ctx.fill()
  }
  if (!home) {
    ctx.fillStyle = UI.ink
    ctx.font = 'italic 900 23px Arial, sans-serif'
    ctx.fillText('LIVEFIRE', x + 61, y + 1)
    ctx.fillStyle = UI.line
    ctx.fillRect(x + 190, y - 11, 2, 22)
  }
  ctx.fillStyle = '#d1deed'
  ctx.font = font(700, 17, ts)
  ctx.letterSpacing = '2.5px'
  ctx.fillText(label.toUpperCase(), x + (home ? 62 : 214), y + 1)
  ctx.restore()
}

export function header(ctx, x, y, { eyebrow = '', title = '', sub = '', size = 66, ts = 1 }) {
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (eyebrow) brand(ctx, x, Math.max(32, y - 49), eyebrow, false, ts)
  ctx.font = font(700, size)
  ctx.letterSpacing = '1px'
  ctx.fillStyle = UI.ink
  const ty = y + size * 0.86
  ctx.fillText(title.toUpperCase(), x - 2, ty)
  if (sub) {
    ctx.font = font(600, 23)
    ctx.letterSpacing = '0px'
    ctx.fillStyle = UI.quiet
    ctx.fillText(sub, x, ty + 37)
  }
  ctx.restore()
}

export function section(ctx, x, y, width, title) {
  ctx.save()
  ctx.font = font(700, 17)
  ctx.letterSpacing = '2px'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ff7957'
  ctx.fillText(title.toUpperCase(), x, y)
  const offset = ctx.measureText(title.toUpperCase()).width + 16
  ctx.fillStyle = UI.line
  ctx.fillRect(x + offset, y, width - offset, 1)
  ctx.restore()
}

const focus = new WeakMap()
export function drawMenu(ctx, menu, { font: f = font(700, 27), desc, small = font(600, 21), groups = {}, sliders = false } = {}) {
  const sel = menu.selected
  const now = performance.now()
  if (focus.get(menu)?.item !== sel) focus.set(menu, { item: sel, start: now })
  const pulse = Math.max(0, 1 - (now - (focus.get(menu)?.start ?? 0)) / 150) ** 2
  ctx.save()
  ctx.textBaseline = 'middle'
  const alpha = ctx.globalAlpha
  menu.items.forEach((it, i) => {
    const r = menu.rect(i)
    const on = it === sel
    const value = ['range', 'toggle', 'choice'].includes(it.type)
    const slider = sliders && it.type === 'range'
    const icon = aliases[it.id] ?? it.id
    const hasIcon = !value && Object.hasOwn(paths, icon)
    const y = r.y + r.h / 2 + 1
    ctx.globalAlpha = alpha
    if (groups[it.id]) section(ctx, r.x, r.y - 19, r.w, groups[it.id])
    if (it.disabled) ctx.globalAlpha *= 0.4
    if (on) {
      ctx.fillStyle = UI.ink
      ctx.beginPath()
      ctx.moveTo(r.x, r.y)
      ctx.lineTo(r.x + r.w, r.y)
      ctx.lineTo(r.x + r.w, r.y + r.h - 12)
      ctx.lineTo(r.x + r.w - 12, r.y + r.h)
      ctx.lineTo(r.x, r.y + r.h)
      ctx.fill()
      ctx.fillStyle = UI.accent
      ctx.fillRect(r.x, r.y, 6 + 6 * pulse, r.h)
    } else {
      ctx.fillStyle = UI.line
      ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1)
    }
    const x = r.x + 21 + (on ? 7 * pulse : 0)
    ctx.fillStyle = on ? UI.dark : UI.ink
    if (hasIcon) glyph(ctx, icon, x, y)
    ctx.font = f
    ctx.textAlign = 'left'
    ctx.letterSpacing = value ? '0px' : '1.3px'
    const label = it.id === 'start' ? 'Start match' : it.label
    const start = x + (hasIcon ? 44 : 0)
    const bar = slider && sliderRect(r)
    const limit = slider ? bar.x - 12 : r.x + r.w - (value ? 210 : 60)
    ctx.fillText(value ? label : label.toUpperCase(), start, y, limit - start)
    if (value) {
      if (slider) {
        const amount = (it.value - it.min) / (it.max - it.min)
        ctx.fillStyle = '#96abca66'
        ctx.fillRect(bar.x, y - 3, bar.w, 6)
        ctx.fillStyle = on ? '#e64c2a' : '#c8d9ee'
        ctx.fillRect(bar.x, y - 3, amount * bar.w, 6)
        if (on) ctx.fillRect(bar.x + bar.w * amount - 3, y - 8, 6, 16)
      }
      const text = menu.display(it)
      ctx.fillStyle = on ? UI.dark : UI.ink
      ctx.textAlign = 'right'
      ctx.fillText(on && !slider ? '‹   ' + text + '   ›' : text, r.x + r.w - 20, y, slider ? 68 : r.w * 0.55)
    } else if (on && it.id !== 'back') glyph(ctx, 'arrow', r.x + r.w - 47, y)
  })
  ctx.globalAlpha = alpha
  if (desc?.[sel?.id]) {
    const last = menu.rect(menu.items.length - 1)
    ctx.font = small
    ctx.letterSpacing = '0px'
    ctx.textAlign = 'left'
    ctx.fillStyle = '#cfdbeb'
    ctx.fillText(desc[sel.id], last.x, last.y + last.h + 33)
  }
  ctx.restore()
}
