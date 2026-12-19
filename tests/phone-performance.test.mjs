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

test('Pixel pacing with one missed refresh every five or six frames triggers a single reduction', () => {
  for (const period of [5, 6, 10]) {
    const budget = new PhoneBudget()
    let changes = 0
    for (let i = 1; i <= 600; i++) {
      if (budget.frame(i % period ? 1 / 60 : 1 / 30)) changes++
    }
    assert.equal(changes, 1)
    assert.ok(budget.reduced && !budget.light)
  }
})

test('high refresh rates and occasional isolated misses keep full resolution', () => {
  for (const hz of [60, 90, 120]) {
    const budget = new PhoneBudget()
    for (let i = 1; i <= hz * 12; i++) {
      assert.equal(budget.frame(i % 40 ? 1 / hz : 1 / 30), false)
    }
  }
})

test('main thread stats keep each stage independent and discard old frames', () => {
  const history = new FrameHistory()
  assert.equal(history.breakdown(867, 390), '')
  for (let i = 0; i < 30; i++) history.add(0.2, 50, 50, 50)
  for (let i = 0; i < 180; i++) history.add(1 / 60, 2, i % 10 ? 5 : 8, 1.5)
  assert.equal(history.breakdown(867, 390), '867 × 390   ·   Main thread P95 (ms)   ·   Update 2.0   ·   3D 8.0   ·   HUD 1.5')
})

test('crossfire keeps each attacker visible while grouping coincident impact sounds and pulses', async () => {
  const { Feedback } = await import('../src/match/feedback.js')
  const { MatchEvents } = await import('../src/match/events.js')
  const world = { compactCombat: true, chestOf: () => null }
  const feedback = new Feedback(world)
  const sounds = [], pulses = [], pans = []
  let hits = 0
  const events = new MatchEvents({
    world, feedback,
    match: { session: true, myId: 'me', view: { p: { a: { x: 2, z: 0 }, b: { x: -2, z: 0 }, c: { x: 0, z: 2 } } } },
    player: { body: { x: 0, z: 0, yaw: 0 }, wasHit: () => hits++ },
    sound: { play: (name, args) => { sounds.push(name); pans.push(args?.pan) } },
    controls: { rumble: (...args) => pulses.push(args) }
  })
  const hit = (by, hp = 0, broke = false, at) => events.handle({ name: 'hit', data: { to: 'me', by, hp, broke, at } })
  for (const by of 'abcabc') hit(by)
  assert.equal(hits, 6)
  assert.deepEqual(feedback.damage.map((a) => a.angle), [Math.PI / 2, -Math.PI / 2, 0])
  assert.deepEqual(sounds, ['hitShield'])
  assert.equal(pans[0], 0.78)
  hit('a', 0, true)
  hit('b', 5)
  assert.equal(feedback.fb.broke, 1)
  assert.equal(feedback.fb.health, 1)
  assert.equal(feedback.damage[1].kind, 'health')
  assert.deepEqual(pulses, [[0.3, 0.4, 90], [0.9, 0.7, 220]])
  assert.equal(sounds.at(-1), 'shieldBreak')
  feedback.tick(0.06)
  hit('b', 5)
  assert.equal(sounds.at(-1), 'hitHealth')
  assert.equal(pans.at(-1), -0.78)
  hit('a', 5, false, [0, 0, -3])
  assert.equal(feedback.damage.length, 4)
  feedback.tick(1)
  assert.equal(feedback.damage.length, 0)
  world.compactCombat = false
  hit('a')
  hit('a')
  assert.equal(feedback.damage.length, 2)
  assert.deepEqual(sounds.slice(-2), ['hitShield', 'hitShield'])
})
