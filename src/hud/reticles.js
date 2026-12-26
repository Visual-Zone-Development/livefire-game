// The reticle for the gun in your hands, and the hit marker over it.
//
// The look (owner, 2026-12-06: the Concept set, from the concept art's HUD): thin, small, crisp
// lines with a fine dark halo, a pair of brackets round a diamond, each gun with its own variation;
// hit markers are a thin X of four short ticks.
import { FEEL } from '../core/tuning.js'
import { CX, CY, HUD } from './canvas.js'
import { drawScope } from './scope.js'

/** Reticle strokes: line width, the dark halo under them (px each side) and its colour, the dot. */
export const RETICLE = { line: 1.8, halo: 1, haloColour: 'rgba(5,10,18,0.55)', dot: 1.6 }
/**
 * Settings → Controls → Reticle: how large everything on the sight draws, and the dark outline under
 * it (RETICLE's own is Normal). Only the drawing changes: where shots go and how far a reticle opens
 * for its size do not.
 */
export const SIZES = { normal: 1, large: 1.35, xl: 1.7 }
export const OUTLINES = { normal: { halo: RETICLE.halo, haloColour: RETICLE.haloColour }, strong: { halo: 1.8, haloColour: 'rgba(5,10,18,0.9)' } }
/** The player's choice as drawing numbers: { size, strong, halo, haloColour }. Anything unknown is Normal. */
export function reticleLook({ reticleSize, reticleOutline } = {}) {
  const outline = Object.hasOwn(OUTLINES, reticleOutline ?? '') ? reticleOutline : 'normal'
  return { size: Object.hasOwn(SIZES, reticleSize ?? '') ? SIZES[reticleSize] : 1, strong: outline === 'strong', ...OUTLINES[outline] }
}
const NORMAL = reticleLook()
/** Run draw with the space scaled round the aim point, so the centre never moves. */
function scaled(ctx, size, draw) {
  ctx.save()
  ctx.translate(CX, CY)
  ctx.scale(size, size)
  ctx.translate(-CX, -CY)
  draw()
  ctx.restore()
}

/**
 * Each gun's reticle at rest, and how far it opens at full bloom (px, 1280×800). r: the brackets'
 * radius, half: half the angle each bracket spans (degrees), d: the centre diamond's half-size.
 */
export const SHAPES = {
  smg: { r: 20, open: 10, half: 34, d: 1.8 }, // broken ring and a fine centre point
  sidearm: { d: 6, from: 10, to: 15, open: 12 }, // an open diamond and four ticks
  carbine: { r: 12, open: 9, half: 30, d: 2.2, tick: 5, chevron: 5 }, // tighter brackets, a top tick and a burst chevron
  ranger: { from: 7, to: 13, low: 19, open: 11, d: 1.6 }, // a fine cross with a longer lower post, open at the centre round a point
  anvil: { r: 15, open: 19, half: 20, d: 2.2, bar: 7 }, // four corner arcs and side bars that close in as you hold the trigger (match-hud.js)
  scattergun: { r: 27, open: 8, half: 25, d: 3 }, // four wide arcs round an open diamond
  longshot: { g: 18, open: 12, post: 12, low: 8 }, // far posts round a bare dot
  hammer: { r: 30, open: 4, half: 32, d: 2.2, chevron: 5 }, // a wide ring in four arcs (the blast you'll make) round a dot and a low chevron
  zoomRing: 40
}
/** How far a gun's reticle reaches above, below and to each side of its centre at rest and Normal size (px, halo included). */
export function reticleReach(code) {
  const S = SHAPES[code] ?? SHAPES.smg
  const edge = RETICLE.line / 2 + OUTLINES.strong.halo
  return { ...upDown(code, S, edge), side: (S.g ? S.g + S.post : S.to ?? S.r + (S.bar ?? 0)) + edge }
}
function upDown(code, S, edge) {
  if (code === 'sidearm') return { up: S.to + edge, down: S.to + edge }
  if (code === 'carbine') return { up: S.r + S.tick + edge, down: S.r + S.chevron * 2 + edge }
  if (code === 'ranger') return { up: S.to + edge, down: S.low + edge }
  if (code === 'longshot') return { up: RETICLE.dot + edge, down: S.g + S.low + edge }
  return { up: S.r + edge, down: S.r + edge }
}
/**
 * What the reticle says besides where the shots go. lunge: the two chevrons that close in when a
 * melee would lunge ([gap from the centre, size], px). sprint: how far it opens and how faint it
 * draws while you sprint (you can't fire). ease: seconds to move between states.
 */
export const STATES = { lunge: { gap: 34, size: 7 }, sprint: { open: 0.9, alpha: 0.4 }, ease: 0.09 }
/**
 * Hit markers: [inner, outer] ends of each tick (px from the centre), line width and colour per kind.
 * kill and head add thin rings. spring: how much bigger a marker starts (it settles in springIn s).
 */
export const MARKER = {
  shield: { ends: [9, 16], line: 1.8, colour: HUD.shield },
  health: { ends: [9, 17], line: 2.2, colour: HUD.health },
  pop: { ends: [9, 19], line: 2.6, colour: '#ffffff', shards: 10, shardFrom: 22, shardTo: 54, shardLen: 11, shardColour: '#9fe4ff' },
  kill: { ends: [8, 20], line: 2.6, colour: HUD.danger, ring: 24, ringLine: 1.6 },
  head: { ring: 30, line: 1.2, colour: '#ffffff' },
  spring: 0.5,
  springIn: 0.1,
  fadeOut: 0.12,
  life: { kill: 0.4, pop: 0.5, health: 0.18, shield: 0.18 }, // seconds on screen
  blast: { first: 1.1, step: 0.05, max: 1.4 } // a Scattergun blast's marker grows with each pellet, to max
}

/** The reticle's colour: red over an enemy, green over a teammate (hold your fire), else the visor's. */
export const reticleColour = (d) => (d.onEnemy ? HUD.danger : d.onMate ? HUD.friend : HUD.reticle)

/** How far the reticle is opened beyond its bloom, and how solid it draws: sprinting opens and fades it. */
export function reticleState(d) {
  const k = Math.max(0, Math.min(1, d.sprint ?? 0))
  return { bloom: Math.min(1.6, (d.bloom ?? 0) + k * STATES.sprint.open), alpha: 1 - k * (1 - STATES.sprint.alpha) }
}

export function drawCrosshair(ctx, d) {
  if (d.zoom > 1 && FEEL.scope[d.code]) return drawScope(ctx, d)
  const c = reticleColour(d)
  const s = reticleState(d)
  ctx.save()
  ctx.globalAlpha = s.alpha
  ctx.strokeStyle = c
  ctx.fillStyle = c
  drawReticle(ctx, d.code ?? 'smg', s.bloom, d.zoom > 1, d.look)
  ctx.restore()
  if (d.lunge > 0) drawLunge(ctx, d.lunge, d.look)
  drawHitMarker(ctx, d)
}

/** A melee would lunge: two red chevrons close in on the reticle from the sides (k 0..1, eased in). */
export function drawLunge(ctx, k, look = NORMAL) {
  scaled(ctx, look.size, () => lungeShape(ctx, k, look))
}

function lungeShape(ctx, k, look) {
  const { gap, size } = STATES.lunge
  const g = gap + (1 - k) * 14
  ctx.save()
  ctx.globalAlpha = k
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [width, colour] of [[RETICLE.line + 0.6 + look.halo * 2, look.haloColour], [RETICLE.line + 0.6, HUD.danger]]) {
    ctx.lineWidth = width
    ctx.strokeStyle = colour
    ctx.beginPath()
    for (const s of [-1, 1]) {
      ctx.moveTo(CX + s * (g + size), CY - size)
      ctx.lineTo(CX + s * g, CY)
      ctx.lineTo(CX + s * (g + size), CY + size)
    }
    ctx.stroke()
  }
  ctx.restore()
}

/**
 * One reticle per weapon; each opens up with spread (bloom 0..1): brackets round a diamond for the
 * SMG, an open diamond with four ticks for the Sidearm, tight brackets with a top tick and a burst
 * chevron for the Carbine, a fine cross for the Ranger, corner arcs with side bars for the Anvil, four wide arcs for the Scattergun, and a bare dot with far posts for the
 * unzoomed Longshot. look: the player's size and outline (reticleLook).
 */
export function drawReticle(ctx, code, bloom, zoomed, look = NORMAL) {
  scaled(ctx, look.size, () => reticleShape(ctx, code, bloom, zoomed, look))
}

function reticleShape(ctx, code, bloom, zoomed, look) {
  const colour = ctx.strokeStyle
  const R = { ...RETICLE, halo: look.halo, haloColour: look.haloColour }
  const rad = (deg) => (deg * Math.PI) / 180
  // Draw a path twice: a fine dark halo, then the colour.
  const both = (path, cap = 'round') => {
    ctx.lineCap = cap
    ctx.lineJoin = 'round'
    ctx.save()
    ctx.strokeStyle = R.haloColour
    ctx.lineWidth = R.line + R.halo * 2
    path()
    ctx.stroke()
    ctx.restore()
    ctx.strokeStyle = colour
    ctx.lineWidth = R.line
    path()
    ctx.stroke()
  }
  const dot = (r = R.dot) => {
    ctx.save()
    ctx.fillStyle = R.haloColour
    ctx.beginPath()
    ctx.arc(CX, CY, r + R.halo, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.arc(CX, CY, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const diamondPath = (d) => {
    ctx.beginPath()
    ctx.moveTo(CX, CY - d)
    ctx.lineTo(CX + d, CY)
    ctx.lineTo(CX, CY + d)
    ctx.lineTo(CX - d, CY)
    ctx.closePath()
  }
  /** The centre diamond: solid (a point to aim with) or open (a window to aim through). */
  const diamond = (d, solid) => {
    if (!solid) return both(() => diamondPath(d))
    ctx.save()
    ctx.fillStyle = R.haloColour
    diamondPath(d + R.halo * 1.4)
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = colour
    diamondPath(d)
    ctx.fill()
  }
  /** Arcs of radius r, each spanning half degrees either side of the angles given (0 = right, 90 = down). */
  const arcs = (r, half, angles) => () => {
    ctx.beginPath()
    for (const mid of angles) {
      ctx.moveTo(CX + Math.cos(rad(mid - half)) * r, CY + Math.sin(rad(mid - half)) * r)
      ctx.arc(CX, CY, r, rad(mid - half), rad(mid + half))
    }
  }
  /** Straight ticks pointing out from the centre, from a to b px, at the angles given. */
  const ticks = (a, b, angles) => () => {
    ctx.beginPath()
    for (const deg of angles) {
      ctx.moveTo(CX + Math.cos(rad(deg)) * a, CY + Math.sin(rad(deg)) * a)
      ctx.lineTo(CX + Math.cos(rad(deg)) * b, CY + Math.sin(rad(deg)) * b)
    }
  }
  const S = SHAPES[code] ?? SHAPES.smg
  if (code === 'sidearm') {
    const out = bloom * S.open
    both(ticks(S.from + out, S.to + out, [0, 90, 180, 270]))
    diamond(S.d, false)
  } else if (code === 'carbine') {
    const r = S.r + bloom * S.open
    both(arcs(r, S.half, [0, 180]))
    both(ticks(r, r + S.tick, [270]))
    both(() => {
      ctx.beginPath()
      ctx.moveTo(CX - S.chevron, CY + r + S.chevron * 2)
      ctx.lineTo(CX, CY + r + S.chevron)
      ctx.lineTo(CX + S.chevron, CY + r + S.chevron * 2)
    })
    diamond(S.d, true)
  } else if (code === 'ranger') {
    // The Ranger: a marksman's cross, its lower post the longest, round a small point
    const out = bloom * S.open
    both(ticks(S.from + out, S.to + out, [0, 180, 270]))
    both(ticks(S.from + out, S.low + out, [90]))
    diamond(S.d, true)
  } else if (code === 'anvil') {
    // The Anvil: corner arcs and a bar each side, wide at rest and closing as the gun settles
    const r = S.r + bloom * S.open
    both(arcs(r, S.half, [45, 135, 225, 315]))
    both(ticks(r, r + S.bar, [0, 180]))
    diamond(S.d, true)
  } else if (code === 'scattergun') {
    both(arcs(S.r + bloom * S.open, S.half, [45, 135, 225, 315]))
    diamond(S.d, false)
  } else if (code === 'hammer') {
    // The Hammer: a wide broken ring the size of a close blast, a dot to aim with, a chevron for the feet
    const r = S.r + bloom * S.open
    both(arcs(r, S.half, [0, 90, 180, 270]))
    both(() => {
      ctx.beginPath()
      ctx.moveTo(CX - S.chevron, CY + S.chevron * 2.4)
      ctx.lineTo(CX, CY + S.chevron * 1.4)
      ctx.lineTo(CX + S.chevron, CY + S.chevron * 2.4)
    })
    dot()
  } else if (code === 'longshot') {
    // Longshot from the hip: a bare dot and far posts (it wants the scope)
    const g = S.g + bloom * S.open
    both(ticks(g, g + S.post, [0, 180]))
    both(ticks(g, g + S.low, [90]))
    dot(R.dot * 0.85)
  } else {
    both(arcs(S.r + bloom * S.open, S.half, [0, 90, 180, 270]))
    diamond(S.d, true)
  }
  if (zoomed) {
    ctx.lineWidth = 1
    ctx.globalAlpha = 0.5
    ctx.beginPath()
    ctx.arc(CX, CY, SHAPES.zoomRing, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}

/** How big a hit marker draws at an age (s): it springs in big and settles. size: a blast's growth. */
export const markerScale = (age, size = 1) => (1 + MARKER.spring * Math.max(0, 1 - age / MARKER.springIn)) * size

/**
 * Where the pop marker's shards are at an age (s): [inner, outer] px from the centre and how solid.
 * They fly out fast and slow down, shortening and fading as they go.
 */
export function popShards(age) {
  const P = MARKER.pop
  const k = Math.max(0, Math.min(1, age / MARKER.life.pop))
  const out = 1 - (1 - k) ** 3
  const inner = P.shardFrom + (P.shardTo - P.shardFrom) * out
  return { inner, outer: inner + P.shardLen * (1 - k * 0.6), alpha: 1 - k * k }
}

/**
 * Hit markers: a thin X of four ticks that springs in and fades. shield: pale blue-white. health:
 * amber. pop (the shield breaking): white, with a ring of shards flying out from it, so the break
 * can't be mistaken for one more hit. kill: a red X and a thin red ring. A headshot adds a second,
 * white ring.
 */
export function drawHitMarker(ctx, d) {
  const look = d.look ?? NORMAL
  scaled(ctx, look.size, () => {
    if (d.hitTail) drawMarker(ctx, d.hitTail, false, look)
    drawMarker(ctx, d.hit, true, look)
  })
}

function drawMarker(ctx, h, ticks, look) {
  if (!h || h.t <= 0) return
  const k = MARKER[h.kind] ?? MARKER.shield
  const pop = markerScale(h.age ?? 0, h.size ?? 1)
  ctx.save()
  ctx.globalAlpha = Math.min(1, h.t / MARKER.fadeOut)
  const ring = (r, line, colour) => {
    ctx.lineWidth = line + look.halo * 2
    ctx.strokeStyle = look.haloColour
    ctx.beginPath()
    ctx.arc(CX, CY, r * pop, 0, Math.PI * 2)
    ctx.stroke()
    ctx.lineWidth = line
    ctx.strokeStyle = colour
    ctx.stroke()
  }
  ctx.lineCap = 'round'
  if (ticks) {
    const [a, b] = k.ends
    ctx.beginPath()
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.moveTo(CX + sx * a * pop, CY + sy * a * pop)
      ctx.lineTo(CX + sx * b * pop, CY + sy * b * pop)
    }
    ctx.lineWidth = k.line + look.halo * 2
    ctx.strokeStyle = look.haloColour
    ctx.stroke()
    ctx.lineWidth = k.line
    ctx.strokeStyle = k.colour
    ctx.stroke()
  }
  if (h.kind === 'pop') {
    const s = popShards(h.age ?? 0)
    ctx.globalAlpha *= s.alpha
    ctx.beginPath()
    for (let i = 0; i < k.shards; i++) {
      const a = ((i + 0.5) / k.shards) * Math.PI * 2
      ctx.moveTo(CX + Math.cos(a) * s.inner, CY + Math.sin(a) * s.inner)
      ctx.lineTo(CX + Math.cos(a) * s.outer, CY + Math.sin(a) * s.outer)
    }
    ctx.lineWidth = k.line + look.halo * 2
    ctx.strokeStyle = look.haloColour
    ctx.stroke()
    ctx.lineWidth = k.line
    ctx.strokeStyle = k.shardColour
    ctx.stroke()
  }
  if (h.kind === 'kill') ring(k.ring, k.ringLine, k.colour)
  if (h.head) ring(MARKER.head.ring, MARKER.head.line, MARKER.head.colour)
  ctx.restore()
}
