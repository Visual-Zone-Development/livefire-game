import { HUD, font } from './canvas.js'

/** A medal badge: a hexagon in the medal's colour with a simple glyph, its name under it. */
const MEDAL_STYLE = {
  'first-blood': ['#ff5a3c', 'drop'], triple: ['#ffc845', '3'], double: ['#7fe9ff', '2'], headhunter: ['#ffffff', 'reticle'],
  multi: ['#ffc845', 'multi'], beatdown: ['#ffb347', 'strike'],
  grenadier: ['#ffb347', 'frag'], untouchable: ['#9dffb0', 'shield'], top: ['#ffc845', 'star']
}
export function drawMedal(ctx, m, x, y, r, a, captionWidth = 0) {
  const [colour, glyph] = MEDAL_STYLE[m.id] ?? ['#ffffff', 'star']
  ctx.save()
  ctx.globalAlpha *= a
  ctx.translate(x, y)
  ctx.scale(0.6 + 0.4 * a, 0.6 + 0.4 * a)
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2 + Math.PI / 6
    ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r)
  }
  ctx.closePath()
  ctx.fillStyle = 'rgba(12,18,28,0.9)'
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = colour
  ctx.shadowColor = colour
  ctx.shadowBlur = captionWidth ? 14 : 0
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.fillStyle = colour
  ctx.strokeStyle = colour
  ctx.lineWidth = 3
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (glyph === 'strike') {
    for (const offset of [-0.2, 0.2]) {
      ctx.beginPath()
      ctx.moveTo(-r * 0.45, r * (offset - 0.18))
      ctx.lineTo(0, r * (offset + 0.12))
      ctx.lineTo(r * 0.45, r * (offset - 0.18))
      ctx.stroke()
    }
  } else if (glyph === 'multi' || glyph === '2' || glyph === '3') {
    ctx.font = font(700, r)
    ctx.fillText(`×${glyph === 'multi' ? m.chain : glyph}`, 0, 2, r * 1.45)
  } else if (glyph === 'reticle') {
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2)
    ctx.moveTo(-r * 0.6, 0); ctx.lineTo(r * 0.6, 0)
    ctx.moveTo(0, -r * 0.6); ctx.lineTo(0, r * 0.6)
    ctx.stroke()
  } else if (glyph === 'drop') {
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.5)
    ctx.quadraticCurveTo(r * 0.45, 0, 0, r * 0.45)
    ctx.quadraticCurveTo(-r * 0.45, 0, 0, -r * 0.5)
    ctx.fill()
  } else if (glyph === 'frag') {
    ctx.beginPath()
    ctx.arc(0, r * 0.08, r * 0.34, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(-r * 0.12, -r * 0.48, r * 0.24, r * 0.2)
  } else if (glyph === 'shield') {
    ctx.beginPath()
    ctx.moveTo(0, -r * 0.5)
    ctx.lineTo(r * 0.4, -r * 0.3)
    ctx.lineTo(r * 0.3, r * 0.2)
    ctx.lineTo(0, r * 0.5)
    ctx.lineTo(-r * 0.3, r * 0.2)
    ctx.lineTo(-r * 0.4, -r * 0.3)
    ctx.closePath()
    ctx.stroke()
  } else {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const t = (i / 10) * Math.PI * 2 - Math.PI / 2
      const rr = i % 2 ? r * 0.22 : r * 0.5
      ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr)
    }
    ctx.fill()
  }
  ctx.restore()
  if (!captionWidth) return
  ctx.save()
  ctx.globalAlpha *= a
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = font(700, 20)
  ctx.fillStyle = HUD.ink
  ctx.fillText(m.count > 1 ? `${m.name} ×${m.count}` : m.name, x, y + r + 22, captionWidth)
  ctx.restore()
}
