// The reticle's size and outline settings: every gun keeps its shape, its centre and its spread.
import { test } from 'node:test'
import assert from 'node:assert/strict'

globalThis.addEventListener ??= () => {}
globalThis.document ??= { addEventListener() {}, createElement: () => ({ getContext: () => null, style: {} }) }
const { CX, CY, HUD } = await import('../src/hud/canvas.js')
const { SIZES, drawCrosshair, drawReticle, reticleLook } = await import('../src/hud/reticles.js')
const { WEAPONS } = await import('../src/core/tuning.js')
const { previewBox, previewRows, previewStep } = await import('../src/screens/reticle-preview.js')
const { reticleReach } = await import('../src/hud/reticles.js')
const { createMenus, resetReticle } = await import('../src/screens/menus.js')

/** A canvas that records each stroke and fill: its colour, its width on screen and its points round the aim point. */
function recorder() {
  const marks = []
  const stack = []
  let m = { k: 1, x: 0, y: 0 }
  let points = []
  const add = (x, y) => points.push([m.x + x * m.k - CX, m.y + y * m.k - CY])
  const ctx = {
    globalAlpha: 1, lineWidth: 1, strokeStyle: '', fillStyle: '',
    save() { stack.push([{ ...m }, ctx.strokeStyle, ctx.fillStyle, ctx.lineWidth, ctx.globalAlpha]) },
    restore() { [m, ctx.strokeStyle, ctx.fillStyle, ctx.lineWidth, ctx.globalAlpha] = stack.pop() },
    translate(x, y) { m = { ...m, x: m.x + x * m.k, y: m.y + y * m.k } },
    scale(k) { m = { ...m, k: m.k * k } },
    beginPath() { points = [] },
    moveTo: add, lineTo: add,
    arc(x, y, r, a = 0, b = Math.PI * 2) { for (const t of [a, (a + b) / 2, b]) add(x + Math.cos(t) * r, y + Math.sin(t) * r) },
    stroke() { marks.push({ colour: ctx.strokeStyle, width: ctx.lineWidth * m.k, points }) },
    fill() { marks.push({ colour: ctx.fillStyle, width: 0, points }) },
    createRadialGradient: () => ({ addColorStop() {} })
  }
  for (const f of ['closePath', 'rect', 'fillText', 'strokeText', 'fillRect', 'setLineDash']) ctx[f] = () => {}
  ctx.measureText = () => ({ width: 10 })
  return { ctx, marks }
}
function drawn(code, look, bloom = 0) {
  const { ctx, marks } = recorder()
  ctx.strokeStyle = ctx.fillStyle = HUD.reticle
  drawReticle(ctx, code, bloom, false, look)
  return marks.filter((k) => k.colour === HUD.reticle)
}
const reach = (marks) => Math.max(...marks.flatMap((k) => k.points.map(([x, y]) => Math.hypot(x, y))))
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is ${b}`)
const guns = Object.keys(WEAPONS)

test('at every size each gun draws the same shape round the same centre, only larger', () => {
  for (const code of guns) {
    const normal = drawn(code, reticleLook())
    for (const [reticleSize, k] of Object.entries(SIZES)) {
      const marks = drawn(code, reticleLook({ reticleSize }))
      assert.equal(marks.length, normal.length)
      marks.forEach((mark, i) => mark.points.forEach(([x, y], j) => { near(x, normal[i].points[j][0] * k); near(y, normal[i].points[j][1] * k) }))
    }
  }
})

test('every gun still opens with spread at every size and outline', () => {
  for (const code of guns) for (const reticleSize of Object.keys(SIZES)) for (const reticleOutline of ['normal', 'strong']) {
    const look = reticleLook({ reticleSize, reticleOutline })
    assert.ok(reach(drawn(code, look, 1)) > reach(drawn(code, look)) + 3, `${code} ${reticleSize} ${reticleOutline}`)
  }
})

test('a strong outline is wider and darker under the same lines', () => {
  const [normal, strong] = ['normal', 'strong'].map((reticleOutline) => reticleLook({ reticleOutline }))
  assert.ok(strong.halo > normal.halo)
  const alpha = (look) => Number(look.haloColour.match(/([\d.]+)\)$/)[1])
  assert.ok(alpha(strong) > alpha(normal))
  assert.deepEqual(drawn('smg', strong), drawn('smg', normal))
})

test('settings nobody has changed, or that make no sense, draw the reticle as it always was', () => {
  assert.deepEqual(reticleLook({ reticleSize: 'vast', reticleOutline: 'toString' }), reticleLook())
  assert.equal(reticleLook().size, 1)
})

test("zooming in keeps the choice: the Carbine's scope draws its reticle at your size", () => {
  const widest = (look, zoom) => {
    const { ctx, marks } = recorder()
    drawCrosshair(ctx, { code: 'carbine', zoom, ads: 1, bloom: 0, look })
    return Math.max(...marks.filter((k) => k.colour === look.haloColour).map((k) => k.width))
  }
  for (const reticleSize of Object.keys(SIZES)) {
    const look = reticleLook({ reticleSize, reticleOutline: 'strong' })
    near(widest(look, 2), widest(look, 0))
  }
})

test("the Longshot's scope keeps its cross in place, with thicker lines and an outline when asked", () => {
  const scope = (look) => {
    const { ctx, marks } = recorder()
    drawCrosshair(ctx, { code: 'longshot', zoom: 5, ads: 1, look })
    return marks
  }
  const normal = scope(reticleLook())
  const large = scope(reticleLook({ reticleSize: 'xl' }))
  assert.equal(large.length, normal.length)
  const cross = (marks) => marks.filter((k) => k.points.length > 20)[0]
  assert.deepEqual(cross(large).points, cross(normal).points)
  assert.ok(cross(large).width > cross(normal).width)
  const strong = reticleLook({ reticleOutline: 'strong' })
  assert.ok(scope(strong).some((k) => k.colour === strong.haloColour))
})

test('the preview fits every gun at Extra large, without touching each other or the labels, on every window shape', () => {
  for (const [w, h] of [[1280, 800], [1422, 800], [1867, 800], [1280, 960]]) {
    const box = previewBox(w, h)
    assert.ok(box.x >= 540 && box.x + box.w <= w - 80 && box.w >= 600)
    const rows = previewRows(box.y, box.h)
    assert.deepEqual(rows.map((r) => r.code).sort(), [...guns].sort())
    const open = box.w / 2 - 62 // each half, less its side of the labels down the middle
    const marks = rows.map(({ code, y, side }) => {
      const r = reticleReach(code), x = open / 2 + side * previewStep(box.w)
      return { code, y, left: x - r.side * SIZES.xl, right: x + r.side * SIZES.xl, top: y - r.up * SIZES.xl, bottom: y + r.down * SIZES.xl }
    })
    for (const [i, a] of marks.entries()) {
      const what = `${a.code} at ${w}×${h}`
      assert.ok(a.top >= box.y + 40 - 0.01 && a.bottom <= box.y + box.h + 0.01, `${what}: under the caption, inside the box`)
      assert.ok(a.left >= 0 && a.right <= open, `${what}: clear of the edge and the labels`)
      if (i) assert.ok(a.y - marks[i - 1].y >= 32, `${what}: its label is clear of the one above`)
      for (const b of marks.slice(i + 1)) assert.ok(a.right < b.left || b.right < a.left || a.bottom <= b.top + 0.01 || b.bottom <= a.top + 0.01, `${what} and ${b.code}`)
    }
  }
})

test('the Reticle page saves what you pick, and Reset puts both back', () => {
  const settings = { data: {}, save() {} }
  const { controls, reticle } = createMenus({ settings, audio: {} })
  assert.ok(controls.items.some((i) => i.id === 'reticle'), 'Controls opens it')
  const last = controls.rect(controls.items.length - 1)
  assert.ok(last.y + last.h < 716, 'Controls still ends above the button hints')
  for (const id of ['reticleSize', 'reticleOutline']) {
    reticle.select(id)
    reticle.update({ pressed: (b) => b === 'rb' }, 1 / 60)
  }
  assert.deepEqual([settings.data.reticleSize, settings.data.reticleOutline], ['large', 'strong'])
  resetReticle(reticle)
  assert.deepEqual([settings.data.reticleSize, settings.data.reticleOutline], ['normal', 'normal'])
  assert.equal(reticle.value('reticleSize'), 'normal')
})
