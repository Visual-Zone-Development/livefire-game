import { TUNING } from '../core/tuning.js'
import { CX, H, HUD, font, glowOff, glowOn, slant, text } from './canvas.js'

// Vitals, low centre (layout A, owner's pick 2026-12-06; it replaces the bar at the top centre chosen
// 2026-11-20), drawn as on the design canvas: the shield as an arch of twenty pale segments under a
// hairline, and your health as three thin amber segments tucked inside it. Status words sit under
// the middle of the arch.
const DEG = Math.PI / 180
/**
 * The arch is a slice of a big circle whose centre is far below the screen (cy: below px under the
 * bottom edge, so the arch keeps its place above it on any screen shape). r: the shield
 * segments' inner radius; thick: their height; half: the angle from the middle to an end; n:
 * segments; gap: the share of each step left empty. line: the hairline above (out px beyond r).
 * health: the same for the three health segments, drop px inside r.
 */
export const ARC = {
  get cy() { return H + ARC.below }, below: 716, r: 820, thick: 16, half: 15.5 * DEG, n: 20, gap: 0.22,
  line: { out: 24, half: 16.5 * DEG },
  health: { drop: 14, thick: 7, half: 11 * DEG, n: 3, gap: 0.06 },
  lit: '#c9f1ff', off: 'rgba(244,246,250,0.16)', back: 'rgba(10,15,24,0.2)'
}
/**
 * Your shield breaking (the design canvas's 'Your shield breaks'): n shards leave the arch, fly
 * rise[0]..rise[1] px up and drift px sideways, sinking sink px by the end; each is size[0]..size[1]
 * px. warn: the amber triangles either side of SHIELD DOWN (w wide, h tall, gap between them).
 */
export const BREAK = { n: 34, rise: [50, 200], drift: 70, sink: 46, size: [4, 15], warn: { w: 24, h: 22, gap: 8, off: 18 } }

/** One segment's path: the piece of a ring (inner radius r, thick px deep) between two angles from straight up. */
function segment(ctx, r, thick, a0, a1) {
  ctx.beginPath()
  ctx.arc(CX, ARC.cy, r + thick, -Math.PI / 2 + a0, -Math.PI / 2 + a1)
  ctx.arc(CX, ARC.cy, r, -Math.PI / 2 + a1, -Math.PI / 2 + a0, true)
  ctx.closePath()
}

/** The segments of a row, left to right: [a0, a1], angles from straight up. gap: the share of each step left empty. */
export function arcSegments(half, n, gap) {
  const step = (half * 2) / n
  return Array.from({ length: n }, (_, i) => [-half + i * step + (step * gap) / 2, -half + (i + 1) * step - (step * gap) / 2])
}

/** How full each of n segments is (0..1) for a share k of the whole: they fill from the left. */
export const segmentFill = (k, n) => Array.from({ length: n }, (_, i) => Math.max(0, Math.min(1, k * n - i)))

/**
 * Where the shards of your shield are, k of the way (0..1) through the break: [{ x, y, rot, size,
 * alpha }] in screen px. They start on the arch, fly up fast and slow down, tumbling and fading; the
 * same every time (seeded), so the break looks drawn, not noisy.
 */
export function breakShards(k) {
  const B = BREAK, A = ARC
  let s = 7 * 9301 + 49297
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  const p = Math.max(0, Math.min(1, k))
  const out = 1 - (1 - p) ** 3
  return Array.from({ length: B.n }, () => {
    const a = (rnd() * 2 - 1) * A.half
    const x0 = CX + Math.sin(a) * (A.r + A.thick / 2), y0 = A.cy - Math.cos(a) * (A.r + A.thick / 2)
    const rise = B.rise[0] + rnd() * (B.rise[1] - B.rise[0])
    const drift = (rnd() * 2 - 1) * B.drift
    const spin = (rnd() * 2 - 1) * 5
    const size = B.size[0] + rnd() * (B.size[1] - B.size[0])
    const solid = 0.35 + rnd() * 0.5
    return { x: x0 + drift * out, y: y0 - rise * out + B.sink * p * p, rot: spin * p + rnd() * 6, size, alpha: solid * (1 - p * p) }
  })
}

function drawShards(ctx, k) {
  ctx.save()
  glowOn(ctx, 'rgba(168,236,255,0.8)', 8)
  for (const sh of breakShards(k)) {
    if (sh.alpha <= 0.01) continue
    const z = sh.size
    ctx.save()
    ctx.translate(sh.x, sh.y)
    ctx.rotate(sh.rot)
    ctx.beginPath()
    ctx.moveTo(-z, -z * 0.5); ctx.lineTo(z * 0.7, -z * 0.8); ctx.lineTo(z, z * 0.6); ctx.lineTo(-z * 0.5, z * 0.8)
    ctx.closePath()
    ctx.globalAlpha = sh.alpha
    ctx.fillStyle = HUD.shield
    ctx.fill()
    ctx.globalAlpha = Math.min(1, sh.alpha * 1.6)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

export function drawVitals(ctx, d) {
  const sh = d.me.sh, hp = d.me.hp
  const fb = d.fb ?? {}
  const A = ARC
  const k = Math.max(0, Math.min(1, sh / TUNING.vitals.shield))
  const held = d.regen === 'held'
  const low = sh > 0 && sh <= 21
  const down = sh <= 0
  const blink = fb.broke > 0 && Math.floor(fb.broke * 8) % 2 === 0 // the break: the arch blinks twice
  ctx.save()

  // a faint shade behind the arch (it has to read over a white floor), and the hairline above it
  segment(ctx, A.r - A.health.drop - 4, A.thick + A.health.drop + 8, -A.half - 0.4 * DEG, A.half + 0.4 * DEG)
  ctx.fillStyle = A.back
  ctx.fill()
  ctx.strokeStyle = HUD.line2
  ctx.globalAlpha = 0.5
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(CX, A.cy, A.r + A.line.out, -Math.PI / 2 - A.line.half, -Math.PI / 2 + A.line.half)
  ctx.stroke()
  ctx.globalAlpha = 1

  // the shield: lit segments from the left, the rest faint; each with a fine dark outline
  const segs = arcSegments(A.half, A.n, A.gap)
  const fill = segmentFill(blink ? 0 : k, A.n)
  const lead = Math.min(A.n - 1, Math.floor(k * A.n - 1e-6)) // the last lit segment
  const lit = low ? HUD.health : A.lit
  const sweep = d.regen === 'waiting' ? 1 - (d.t % 0.9) / 0.9 : -1 // Halo 5's cue: a light runs along it, full end to empty
  segs.forEach(([a0, a1], i) => {
    segment(ctx, A.r, A.thick, a0, a1)
    ctx.fillStyle = down || blink ? 'rgba(255,77,94,0.28)' : A.off
    ctx.fill()
    ctx.strokeStyle = HUD.halo
    ctx.lineWidth = 0.8
    ctx.stroke()
    if (fill[i] <= 0) return
    const hit = d.hitFlash > 0 && i >= lead - 1 // the end of the shield goes white for a moment when it's hit
    const charging = d.regen === 'charging' && i === lead // a bright glint riding the leading segment
    ctx.globalAlpha = fill[i] * (held ? 0.5 : low ? 0.65 + 0.35 * Math.abs(Math.sin(d.t * 5)) : 1)
    glowOn(ctx, low ? 'rgba(255,179,71,0.7)' : 'rgba(168,236,255,0.8)', charging ? 14 : 7)
    ctx.fillStyle = hit || charging ? '#ffffff' : lit
    ctx.fill()
    glowOff(ctx)
    ctx.lineWidth = 1.2
    ctx.stroke()
    if (sweep >= 0) {
      const near = 1 - Math.min(1, Math.abs(i / (A.n - 1) - sweep) * 6)
      if (near > 0) {
        ctx.globalAlpha = near * 0.7
        ctx.fillStyle = '#ffffff'
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  })

  // health: three thin segments inside the arch, always there (it never refills, so you watch it all
  // round). What's lost stays as a faint amber ghost; nearly gone, it pulses red. Thirds, so 'one more
  // hit' reads without a number.
  const Hh = A.health
  const hk = Math.max(0, Math.min(1, hp / TUNING.vitals.health))
  const crit = hp <= TUNING.vitals.health / 3
  const part = segmentFill(hk, Hh.n)
  arcSegments(Hh.half, Hh.n, Hh.gap).forEach(([a0, a1], i) => {
    segment(ctx, A.r - Hh.drop, Hh.thick, a0, a1)
    ctx.fillStyle = 'rgba(255,179,71,0.2)'
    ctx.fill()
    ctx.strokeStyle = HUD.halo
    ctx.lineWidth = 0.8
    ctx.stroke()
    if (part[i] <= 0) return
    segment(ctx, A.r - Hh.drop, Hh.thick, a0, a0 + (a1 - a0) * part[i])
    ctx.globalAlpha = crit ? 0.6 + 0.4 * Math.abs(Math.sin(d.t * 6)) : 1
    glowOn(ctx, crit ? 'rgba(255,77,94,0.7)' : 'rgba(255,179,71,0.6)', 6)
    ctx.fillStyle = crit ? HUD.danger : HUD.health
    ctx.fill()
    glowOff(ctx)
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.globalAlpha = 1
  })

  // Health is what kills you, so it speaks first. The word is white on a dark chip with a coloured
  // edge: coloured text on a lit wall was close to unreadable.
  const critical = hp <= TUNING.vitals.health / 3
  const status = critical ? ['HEALTH LOW', HUD.danger] : down ? ['SHIELD DOWN', HUD.danger] : held ? ['RECHARGE HELD', HUD.visor] : low ? ['SHIELD LOW', HUD.health] : null
  if (status) {
    ctx.letterSpacing = '2px'
    ctx.font = font(700, 24, d.ts)
    const sw = ctx.measureText(status[0]).width + 40
    const sh2 = Math.round(30 * (d.ts ?? 1))
    const y = A.cy - (A.r - A.health.drop) + 8 // just under the health segments
    slant(ctx, CX - sw / 2 - 4, y, sw, sh2, 8)
    ctx.fillStyle = 'rgba(8,14,24,0.72)'
    ctx.fill()
    ctx.strokeStyle = status[1]
    ctx.lineWidth = 1.4
    ctx.stroke()
    text(ctx, status[0], CX + 1, y + sh2 / 2 + 1, { color: HUD.ink, weight: 700, ts: d.ts, size: 24, align: 'center' })
    if (down && !critical) {
      // warning triangles either side of SHIELD DOWN: a shape as well as the red, so it isn't colour alone
      const T = BREAK.warn
      for (const side of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const tx = CX + side * (sw / 2 + T.off + T.w / 2 + i * (T.w + T.gap))
          ctx.beginPath()
          ctx.moveTo(tx, y + (sh2 - T.h) / 2); ctx.lineTo(tx + T.w / 2, y + (sh2 + T.h) / 2); ctx.lineTo(tx - T.w / 2, y + (sh2 + T.h) / 2)
          ctx.closePath()
          ctx.fillStyle = HUD.health
          ctx.fill()
          ctx.strokeStyle = HUD.halo
          ctx.lineWidth = 1
          ctx.stroke()
        }
      }
    }
  }
  if (fb.shards > 0) drawShards(ctx, 1 - fb.shards)
  ctx.restore()
}
