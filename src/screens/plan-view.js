// Match setup's map plan (pure): how a plan fits its box, and where each pickup's label goes on it,
// so the screen shows which gun is where at a glance (owner's pick, 2026-12-08: option B of the
// "Match setup options" canvas, with the guns easy to find).
//
//   const view = fitPlan([88, 56], { x, y, w, h })     view.at(x, z) → [px, py]; view.s px per metre
//   padLabels(plan.points, view, box, (weapon) => w, h) → [{ weapon, x, y, lx, ly, w, h }]
//     x, y: the pad on screen; lx, ly, w, h: its label's box, inside the box and clear of the
//     other labels, the pads and the start points wherever there is room
//   outlines(plan) → [{ kind, pts }]     the plan's blocks as outlines to fill, slanted ones true

const MARGIN = { x: 12, y: 10 } // px kept clear inside the box
const GAP = 10 // px from a pad to its label

/** Fits a plan size[0] × size[1] metres in the box, centred: Red's end on the left, north up. */
export function fitPlan([mw, md], box) {
  const s = Math.min((box.w - 2 * MARGIN.x) / mw, (box.h - 2 * MARGIN.y) / md)
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  return { s, cx, cy, at: (x, z) => [cx + x * s, cy - z * s] }
}

const overlaps = (a, b) => a.lx < b.lx + b.w && b.lx < a.lx + a.w && a.ly < b.ly + b.h && b.ly < a.ly + a.h
const inside = (r, box) => r.lx >= box.x && r.ly >= box.y && r.lx + r.w <= box.x + box.w && r.ly + r.h <= box.y + box.h

/** A label beside each pad: above it if there is room, else below, right or left; never off the box. */
export function padLabels(points, view, box, widthOf, h) {
  const pads = points.filter((p) => p.kind.startsWith('pad-')).map((p) => {
    const [x, y] = view.at(p.x, p.z)
    return { weapon: p.kind.slice(4), x, y }
  })
  // the pads and the start points, as small boxes a label shouldn't cover
  const marks = points.filter((p) => p.kind.startsWith('pad-') || p.kind === 'spawn').map((p) => {
    const [x, y] = view.at(p.x, p.z)
    return { lx: x - 6, ly: y - 6, w: 12, h: 12 }
  })
  const placed = []
  for (const p of pads) {
    const w = widthOf(p.weapon)
    const spots = [
      { lx: p.x - w / 2, ly: p.y - GAP - h },
      { lx: p.x - w / 2, ly: p.y + GAP },
      { lx: p.x + GAP, ly: p.y - h / 2 },
      { lx: p.x - GAP - w, ly: p.y - h / 2 }
    ].map((s) => ({ ...p, ...s, w, h }))
    const free = (r) => inside(r, box) && !placed.some((q) => overlaps(r, q)) && !marks.some((m) => overlaps(r, m))
    const pick = spots.find(free) ?? spots.find((r) => inside(r, box)) ?? clampInto(spots[0], box)
    placed.push(pick)
  }
  return placed
}

function clampInto(r, box) {
  return { ...r, lx: Math.min(Math.max(r.lx, box.x), box.x + box.w - r.w), ly: Math.min(Math.max(r.ly, box.y), box.y + box.h - r.h) }
}

const inOutline = (pts, x, z) => pts.reduce((hit, [xa, za], i) => {
  const [xb, zb] = pts[(i + 1) % pts.length]
  return za <= z !== zb <= z && x < xa + ((z - za) / (zb - za)) * (xb - xa) ? !hit : hit
}, false)

/**
 * A plan's blocks as outlines to draw: { kind, pts: [[x, z]…] }. A slanted block (a `poly` shape) is one
 * outline, in place of the half-metre strips it is made of for collision.
 */
export function outlines(plan) {
  if (!drawn.has(plan)) drawn.set(plan, outline(plan)) // drawn every frame, worked out once
  return drawn.get(plan)
}

const drawn = new WeakMap()

function outline({ boxes, shapes = [] }) {
  const polys = shapes.filter((s) => s.kind === 'poly')
  const strip = (b) => polys.some((s) => s.surface === b.kind && s.y0 === b.y0 && s.y1 === b.y1 && inOutline(s.pts, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2))
  return [
    ...boxes.filter((b) => !strip(b)).map((b) => ({ kind: b.kind, pts: [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]] })),
    ...polys.map((s) => ({ kind: s.surface, pts: s.pts }))
  ]
}
