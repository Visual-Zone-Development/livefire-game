import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PhoneBudget, phoneBuffer, createSlowWatch } from '../src/render/quality.js'
import { FrameHistory } from '../src/screens/frame-history.js'

test('phone rendering keeps aspect ratio and a pixel budget across orientation changes', () => {
  for (const [w, h] of [[1778, 800], [1280, 2845], [1280, 800], [2400, 800]]) {
    const sizes = [phoneBuffer(w, h, 'high'), phoneBuffer(w, h, 'low'), phoneBuffer(w, h, 'low', true), phoneBuffer(w, h, 'light')]
    for (const [x, y] of sizes) {
      assert.ok(Math.max(x, y) <= 1344)
      assert.ok(Math.abs(x / y - w / h) < 0.005)
    }
    assert.ok(sizes.every(([x], i) => !i || x <= sizes[i - 1][0]))
  }
  assert.deepEqual(phoneBuffer(1778, 800, 'low'), [1067, 480])
})

test('phone load shedding steps down only after sustained pressure and stays stable on recovery', () => {
  const budget = new PhoneBudget()
  function run(fps, seconds) {
    let changes = 0
    for (let i = 0; i < fps * seconds; i++) if (budget.frame(1 / fps)) changes++
    return changes
  }
  assert.equal(run(60, 8), 0)
  for (const dt of [0.15, 10, 0]) assert.equal(budget.frame(dt), false)
  assert.equal(run(60, 6), 0)
  assert.equal(run(42, 8), 1)
  assert.ok(budget.reduced && !budget.light)
  assert.equal(run(60, 6), 0)
  assert.equal(run(27, 8), 1)
  assert.equal(budget.light, true)
  assert.equal(run(27, 8), 0)
})

test('the slow watch accepts real 100 ms intervals but ignores background gaps', () => {
  const watch = createSlowWatch()
  for (let i = 0; i < 30; i++) assert.equal(watch.frame(2), false)
  assert.ok(Array.from({ length: 90 }, () => watch.frame(0.1)).some(Boolean))
})

test('pause stats report recent gameplay only, including slower frames', () => {
  const history = new FrameHistory()
  assert.equal(history.summary(), '')
  for (let i = 0; i < 180; i++) history.add(1 / 60)
  assert.equal(history.summary(), '60 FPS   ·   P95 17 MS')
  for (let i = 0; i < 18; i++) history.add(1 / 30)
  assert.equal(history.summary(), '55 FPS   ·   P95 33 MS')
})
