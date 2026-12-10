// The gun in your hands, its ammo, and your grenades (bottom right): a compact two-row plate.
//
//   row 1   [magazine gauge]  reserve  MAG
//   row 2   grenades   other gun (dim)   this gun's silhouette
//
// The gun's name is not on the plate: it shows above it for a moment after a switch, when you need
// it. The plate was 360 × 194 px (owner, 2026-12-02: it takes up too much space); it is now about
// 270 × 122, under half of that, and grows only as far as its numbers need at a large text size.
import { TUNING } from '../core/tuning.js'
import { WEAPONS } from '../core/tuning.js'
import { easeOut as ease } from '../core/math.js'
import { H, HUD, W, font, plate, text } from './canvas.js'
import { icon } from './icons.js'

const EDGE = 48 // the plate's corner sits this far in from the screen's right and bottom (the safe margin)
const PAD = 16
const GAUGE_W = 84, GAUGE_H = 12
const MAG = 62 // px: the magazine count, the number you read most (the design canvas's size)
const RESERVE = 'rgba(244,246,250,0.62)' // the reserve sits back from it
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

  // how wide row 1 is at this text size
  ctx.save()
  ctx.font = font(700, MAG, ts)
  const magW = ctx.measureText(`${wpn.mag}`).width
  ctx.font = font(600, 28, ts)
  const reserveW = ctx.measureText(`${wpn.reserve}`).width
  ctx.letterSpacing = '2px'
  ctx.font = font(700, 28, ts)
  const wordW = word ? ctx.measureText(word).width : 0
  ctx.restore()
  const row1 = word ? wordW : GAUGE_W + 14 + reserveW + 14 + magW
  const w = Math.max(270, row1 + PAD * 2)
  const rowA = Math.round(60 * ts), rowB = 46
  const h = rowA + rowB + 16
  const RIGHT = W - EDGE, BOTTOM = H - EDGE
  const x0 = RIGHT - w, y0 = BOTTOM - h
  const x1 = RIGHT - PAD
  plate(ctx, x0, y0, w, h, { cut: 'tr', stroke: 'rgba(168,236,255,0.35)' }) // the visor's pale cyan edge, as on the design canvas

  // row 1: the magazine as one big number, the reserve small beside it, and a gauge
  const yA = y0 + 10 + rowA / 2
  if (word) {
    ctx.save()
    ctx.letterSpacing = '2px'
    text(ctx, word, x1, yA, { size: 28, weight: 700, color: dry ? HUD.danger : HUD.accent, align: 'right', ts })
    ctx.restore()
  } else {
    const colour = wpn.mag === 0 ? HUD.danger : low ? HUD.health : HUD.ink
    text(ctx, `${wpn.mag}`, x1, yA, { size: MAG, weight: 700, color: colour, align: 'right', ts })
    text(ctx, `${wpn.reserve}`, x1 - magW - 14, yA + 9 * ts, { size: 28, weight: 600, color: RESERVE, align: 'right', ts })
    drawMagazine(ctx, x0 + PAD, yA + 9 * ts - GAUGE_H / 2, wpn.mag, max, def.burst, wpn.mag === 0 ? HUD.danger : low ? HUD.health : HUD.visor)
  }

  // row 2: grenades, the other gun (dim), and this gun's silhouette sliding in on a switch
  const yB = y0 + 10 + rowA + rowB / 2 + 2
  for (let i = 0; i < TUNING.grenade.perRound; i++) {
    // a grenade's shape (a body and a cap, as in the kill feed), white: orange dots read as Red team
    const gx = x0 + PAD + 9 + i * 28
    ctx.fillStyle = HUD.visor
    ctx.strokeStyle = HUD.visor
    ctx.lineWidth = 2
    ctx.globalAlpha = i < d.grenades ? 1 : 0.45
    ctx.beginPath()
    ctx.arc(gx, yB + 3, 9, 0, Math.PI * 2)
    if (i < d.grenades) ctx.fill()
    ctx.stroke()
    ctx.fillRect(gx - 3.5, yB - 11, 7, 6)
    ctx.globalAlpha = 1
  }
  const k = ease((now - swap.at) / 0.22) // 0 → 1 over the switch
  ctx.save()
  ctx.globalAlpha = k
  const iw = icon(ctx, wpn.code, x1 + (1 - k) * 30, yB, 34, HUD.ink)
  ctx.restore()
  icon(ctx, wpn.other, x1 - iw - 16, yB + 3, 20, 'rgba(244,246,250,0.6)')

  // the gun's name, above the plate, for a moment after a switch
  const age = now - swap.at
  if (age < NAME_TIME) {
    ctx.save()
    ctx.globalAlpha = Math.min(1, (NAME_TIME - age) / 0.3) * k
    ctx.letterSpacing = '3px'
    text(ctx, def.name.toUpperCase(), x1, y0 - 20, { size: 26, weight: 700, color: HUD.visor, align: 'right', ts })
    ctx.restore()
  }
}

/** The magazine: a tick per round (bursts in threes), or a level gauge in quarters once there are too many to count. */
function drawMagazine(ctx, x, y, mag, max, burst, colour) {
  ctx.save()
  if (max > 24) {
    ctx.fillStyle = HUD.faint
    ctx.fillRect(x, y, GAUGE_W, GAUGE_H)
    ctx.fillStyle = colour
    ctx.fillRect(x, y, GAUGE_W * (mag / max), GAUGE_H)
    ctx.fillStyle = 'rgba(10,15,24,0.75)'
    for (let i = 1; i < 4; i++) ctx.fillRect(Math.round(x + (GAUGE_W * i) / 4) - 1, y, 2, GAUGE_H)
  } else {
    const groups = burst ? Math.ceil(max / 3) - 1 : 0
    const tick = Math.max(3, Math.floor((GAUGE_W - groups * 3) / max))
    let tx = x
    for (let i = 0; i < max; i++) {
      if (burst && i > 0 && i % 3 === 0) tx += 3
      ctx.fillStyle = i < mag ? colour : HUD.faint
      ctx.fillRect(tx, y, Math.max(2, tick - 1), GAUGE_H)
      tx += tick
    }
  }
  ctx.restore()
}
