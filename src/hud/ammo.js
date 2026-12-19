import { TUNING } from '../core/tuning.js'
import { WEAPONS } from '../core/tuning.js'
import { easeOut as ease } from '../core/math.js'
import { H, HUD, W, glowOn, glowOff, text } from './canvas.js'
import { icon } from './icons.js'

const NAME_TIME = 1.8 // seconds the gun's name shows after a switch

// Weapon-switch animation state: the icon slides in and the name shows for a moment.
const swap = { code: '', at: -1 }

export function drawAmmo(ctx, d) {
  const wpn = d.weapon
  if (!wpn) return
  const ts = d.ts ?? 1
  const now = d.t ?? 0
  if (swap.code !== wpn.code) (swap.code = wpn.code), (swap.at = now)
  const def = WEAPONS[wpn.code]
  const max = def.mag
  const low = wpn.mag / max < 0.25
  const dry = !wpn.reloading && wpn.mag === 0 && wpn.reserve === 0
  const word = wpn.reloading ? 'RELOADING' : dry ? 'NO AMMO' : null

  const right = W - 60, y = H - 155
  const line = y + 29 * ts
  const k = ease(Math.max(0, now - swap.at) / 0.22)
  const divider = right - 62 * ts
  const colour = wpn.mag === 0 ? HUD.danger : low ? HUD.health : HUD.ink
  ctx.save()
  if (word) {
    text(ctx, word, right, y, { size: 30, weight: 700, color: dry ? HUD.danger : HUD.shield, align: 'right', ts })
  } else {
    text(ctx, String(wpn.mag), divider - 12, y, { size: 39, weight: 700, color: colour, align: 'right', ts })
    text(ctx, String(wpn.reserve), right, y + 2, { size: 28, color: HUD.shield, align: 'right', ts })
    ctx.fillStyle = HUD.shield
    ctx.fillRect(divider, y - 13, 2, 26)
    ctx.globalAlpha = k
    glowOn(ctx, HUD.halo, 4)
    icon(ctx, wpn.code, divider - 66 * ts + (1 - k) * 18, y, 28, '#c6e6fa')
    glowOff(ctx)
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = 'rgba(191,227,255,.52)'
  ctx.fillRect(right - 220, line, 220, 1.5)
  const yB = line + 28
  glowOn(ctx, HUD.halo, 4)
  icon(ctx, wpn.other, right, yB, 21, '#b9daef')
  for (let i = 0; i < TUNING.grenade.perRound; i++) {
    const gx = right - 150 + i * 28
    ctx.fillStyle = ctx.strokeStyle = HUD.shield
    ctx.lineWidth = 2
    ctx.globalAlpha = i < d.grenades ? 1 : 0.45
    ctx.beginPath()
    ctx.arc(gx, yB + 3, 9, 0, Math.PI * 2)
    if (i < d.grenades) ctx.fill()
    ctx.stroke()
    ctx.fillRect(gx - 3.5, yB - 11, 7, 6)
  }
  glowOff(ctx)
  const age = now - swap.at
  if (age < NAME_TIME) {
    ctx.globalAlpha = Math.min(1, (NAME_TIME - age) / 0.3) * k
    ctx.letterSpacing = '3px'
    text(ctx, def.name.toUpperCase(), right, y - 39 * ts, { size: 24, color: HUD.shield, align: 'right', ts })
  }
  ctx.restore()
}
