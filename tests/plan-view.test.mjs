// Match setup's map plan: it fits its box, and every gun gets a label beside its pad that stays in
// the box and covers no other label, pad or start point.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan } from './helpers.mjs'
import { MAP_NAMES } from '../src/core/map-names.js'
import { fitPlan, outlines, padLabels } from '../src/screens/plan-view.js'

const BOXES = { 'a 1280 × 800 screen': { x: 600, y: 300, w: 616, h: 360 }, 'a wide screen': { x: 600, y: 300, w: 758, h: 360 } }
const WIDTH = { carbine: 104, longshot: 116, scattergun: 132 } // px: about what the labels measure
const overlaps = (a, b) => a.lx < b.lx + b.w && b.lx < a.lx + a.w && a.ly < b.ly + b.h && b.ly < a.ly + a.h

test('the plan fills its box as far as its shape allows, centred, with Red on the left and north up', () => {
  const box = BOXES['a 1280 × 800 screen']
  const view = fitPlan([88, 56], box)
  const [left, top] = view.at(-44, 28)
  const [right, bottom] = view.at(44, -28)
  assert.ok(left >= box.x && right <= box.x + box.w && top >= box.y && bottom <= box.y + box.h, 'inside the box')
  assert.ok(Math.abs(left - box.x - (box.x + box.w - right)) < 0.01, 'centred across')
  assert.ok(right - left > box.w - 30 || bottom - top > box.h - 30, 'as large as it can be')
})

for (const name of Object.keys(MAP_NAMES)) {
  for (const [where, box] of Object.entries(BOXES)) {
    test(`on ${name}, on ${where}, every gun is labelled beside its pad, in the box, covering nothing`, () => {
      const p = plan(name)
      const view = fitPlan(p.size, box)
      const pads = p.points.filter((q) => q.kind.startsWith('pad-'))
      const labels = padLabels(p.points, view, box, (w) => WIDTH[w] ?? 120, 30)
      assert.deepEqual(labels.map((l) => l.weapon).sort(), pads.map((q) => q.kind.slice(4)).sort())
      const marks = p.points.filter((q) => q.kind.startsWith('pad-') || q.kind === 'spawn').map((q) => {
        const [x, y] = view.at(q.x, q.z)
        return { lx: x - 6, ly: y - 6, w: 12, h: 12 }
      })
      labels.forEach((l, i) => {
        assert.ok(l.lx >= box.x && l.ly >= box.y && l.lx + l.w <= box.x + box.w && l.ly + l.h <= box.y + box.h, `${l.weapon} label is in the box`)
        assert.ok(Math.hypot(l.lx + l.w / 2 - l.x, l.ly + l.h / 2 - l.y) < l.w, `${l.weapon} label is beside its pad`)
        for (const m of labels.slice(i + 1)) assert.ok(!overlaps(l, m), `${l.weapon} and ${m.weapon} labels overlap`)
        for (const m of marks) assert.ok(!overlaps(l, m), `${l.weapon} label covers a pad or start point`)
      })
    })
  }
}

test('a slanted block is drawn as one outline, in place of the strips it collides as; a plan without any is drawn box by box', () => {
  const p = plan('drillyard')
  const polys = p.shapes.filter((s) => s.kind === 'poly')
  const drawn = outlines(p)
  assert.ok(polys.length > 0 && drawn.length < p.boxes.length)
  assert.equal(drawn.filter((o) => o.pts.length !== 4).length, polys.filter((s) => s.pts.length !== 4).length)
  const area = ({ pts }) => Math.abs(pts.reduce((a, [x, z], i) => a + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * z, 0)) / 2
  const walls = (list) => list.filter((b) => b.kind === 'wall').reduce((sum, b) => sum + (b.pts ? area(b) : (b.x1 - b.x0) * (b.z1 - b.z0)), 0)
  assert.ok(Math.abs(walls(drawn) / walls(p.boxes) - 1) < 0.03, 'the same walls either way')
  assert.equal(outlines(plan('atrium')).length, plan('atrium').boxes.length)
})
