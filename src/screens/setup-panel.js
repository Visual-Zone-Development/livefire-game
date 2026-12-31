// Match setup's right side (design canvas 'Livefire: Match setup options', option B; owner's pick
// 2026-12-08): the chosen map's name, its floor plan as large as the space allows with every gun
// labelled on the pad it sits on, and what everyone starts with. The map itself is chosen on the
// Map row, like every other setting. All of it is read from the plan and the tuning, so a new map
// or gun shows up here without a change.
import { MAPS, MAP_NAMES, mapTag } from '../core/maps.js'
import { fitPlan, outlines, padLabels } from './plan-view.js'
import { LOADOUT, TUNING, WEAPONS } from '../core/tuning.js'
import { TEAM_TEXT } from '../core/teams.js'
import { HUD, diamond, font } from '../hud/canvas.js'
import { ICONS, icon } from '../hud/icons.js'
import { UI } from '../hud/ui.js'

/** The panel's bands (px): the name over the plan, the starting guns under it, a pickup's label. */
export const PANEL = { name: 64, foot: 52, label: 30, frame: 'rgba(193,212,243,0.2)' }
const PLAN = {
  floor: 'rgba(168,236,255,0.08)', deck: 'rgba(168,236,255,0.16)', ramp: 'rgba(168,236,255,0.26)',
  wall: 'rgba(244,246,250,0.78)', cover: 'rgba(244,246,250,0.42)'
}
const ICON_H = 14 // px: a gun's silhouette in a pickup's label
const DECKS = ['platform', 'catwalk']
const SKIP = ['roof', 'railing', 'trench']
const title = (key) => MAP_NAMES[key] ?? MAPS[key].name ?? key

/** The plan seen from above, fitted in its box by the view: Red's base on the left, north up. */
function drawPlan(ctx, plan, view) {
  const { s, at } = view
  const rect = (b) => {
    const [px, py] = at(b.x0, b.z1)
    ctx.fillRect(px, py, (b.x1 - b.x0) * s, (b.z1 - b.z0) * s)
  }
  const fill = ({ pts }) => {
    ctx.beginPath()
    for (const [x, z] of pts) ctx.lineTo(...at(x, z))
    ctx.fill()
  }
  const tint = (b, base) => (b.kind.endsWith('-red') ? TEAM_TEXT.red : b.kind.endsWith('-blue') ? TEAM_TEXT.blue : base)
  const boxes = outlines(plan).filter((b) => !SKIP.includes(b.kind))
  ctx.fillStyle = PLAN.floor
  for (const b of boxes) if (b.kind === 'floor') fill(b)
  ctx.fillStyle = PLAN.deck
  for (const b of boxes) if (DECKS.includes(b.kind)) fill(b)
  ctx.fillStyle = PLAN.ramp
  for (const r of plan.ramps) rect(r)
  for (const b of boxes) {
    if (b.kind === 'floor' || DECKS.includes(b.kind)) continue
    const solid = b.kind.startsWith('wall') || b.kind.startsWith('outer') || b.kind === 'pillar'
    ctx.fillStyle = tint(b, solid ? PLAN.wall : PLAN.cover)
    fill(b)
  }
  for (const p of plan.points) {
    if (p.kind !== 'spawn') continue
    const [px, py] = at(p.x, p.z)
    ctx.fillStyle = TEAM_TEXT[p.team] ?? HUD.ink
    ctx.beginPath()
    ctx.arc(px, py, Math.max(2.6, s * 0.4), 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Each gun on its pad: a gold diamond, and beside it a label with the gun's silhouette and name. */
function drawPickups(ctx, plan, view, box) {
  ctx.font = font(700, 18)
  ctx.letterSpacing = '0px'
  const iconW = (weapon) => {
    const img = ICONS[weapon]
    return img?.naturalWidth ? (img.naturalWidth / img.naturalHeight) * ICON_H : 0
  }
  const name = (weapon) => WEAPONS[weapon]?.name ?? weapon
  const widthOf = (weapon) => 8 + iconW(weapon) + 6 + ctx.measureText(name(weapon)).width + 9
  const labels = padLabels(plan.points, view, box, widthOf, PANEL.label)
  ctx.strokeStyle = 'rgba(255,200,69,0.7)'
  ctx.lineWidth = 1.5
  for (const l of labels) {
    ctx.beginPath()
    ctx.moveTo(l.x, l.y)
    ctx.lineTo(Math.min(Math.max(l.x, l.lx), l.lx + l.w), Math.min(Math.max(l.y, l.ly), l.ly + l.h))
    ctx.stroke()
  }
  for (const l of labels) diamond(ctx, l.x, l.y, 5, HUD.gold, HUD.halo, 1)
  for (const l of labels) {
    ctx.fillStyle = 'rgba(6,10,18,0.9)'
    ctx.fillRect(l.lx, l.ly, l.w, l.h)
    ctx.strokeStyle = 'rgba(255,200,69,0.8)'
    ctx.strokeRect(l.lx + 0.75, l.ly + 0.75, l.w - 1.5, l.h - 1.5)
    icon(ctx, l.weapon, l.lx + 8, l.ly + l.h / 2, ICON_H, UI.ink, 'left')
    ctx.fillStyle = HUD.gold
    ctx.textAlign = 'left'
    ctx.fillText(name(l.weapon), l.lx + 8 + iconW(l.weapon) + 6, l.ly + l.h / 2 + 1)
  }
}

/** Draws the panel in the box (x, y, w, h). mapName: what the Map row has chosen. */
export function drawSetupPanel(ctx, { mapName, x, y, w, h }) {
  const plan = MAPS[mapName]
  if (!plan) return
  const P = PANEL
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(8,14,24,0.93)' // nearly solid: the 3D view behind would muddle the plan
  ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = P.frame
  ctx.lineWidth = 1.5
  ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5)

  // the name, with the size and players on the right
  ctx.fillStyle = 'rgba(6,10,18,0.82)'
  ctx.fillRect(x, y, w, P.name)
  ctx.fillStyle = UI.ink
  ctx.font = font(700, 36)
  ctx.letterSpacing = '4px'
  ctx.textAlign = 'left'
  ctx.fillText(title(mapName).toUpperCase(), x + 20, y + P.name / 2 + 2)
  ctx.font = font(600, 22)
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'right'
  ctx.fillStyle = UI.quiet
  ctx.fillText(`${plan.size[0]} × ${plan.size[1]} m · ${mapTag(mapName)}`, x + w - 20, y + P.name / 2 + 2)

  // the plan, as large as fits, with every gun on it
  const box = { x: x + 8, y: y + P.name + 8, w: w - 16, h: h - P.name - P.foot - 16 }
  const view = fitPlan(plan.size, box)
  drawPlan(ctx, plan, view)
  drawPickups(ctx, plan, view, box)

  // what everyone starts with
  ctx.fillStyle = 'rgba(6,10,18,0.82)'
  ctx.fillRect(x, y + h - P.foot, w, P.foot)
  const guns = LOADOUT.map((c) => WEAPONS[c].name).join('  ·  ')
  ctx.font = font(600, 21)
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'left'
  const mid = y + h - P.foot / 2 + 1
  ctx.fillStyle = '#ff7957'
  ctx.fillText('LOADOUT', x + 20, mid)
  ctx.fillStyle = UI.line
  ctx.fillRect(x + 122, mid - 11, 1, 22)
  ctx.fillStyle = UI.ink
  ctx.fillText(`${guns}  ·  ${TUNING.grenade.perRound} frags`, x + 147, mid, w - 167)
  ctx.restore()
}
