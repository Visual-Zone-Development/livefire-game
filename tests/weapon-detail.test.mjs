import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WEAPONS, GRIPS } from '../src/core/tuning.js'
import { INSTRUMENTS, actionTravel, counterState } from '../src/render/weapon-detail.js'
import { reloadBeats } from '../src/render/fp-clips.js'

test('all weapon displays read the magazine, including single rounds and empty chambers', () => {
  assert.deepEqual(Object.keys(INSTRUMENTS).sort(), Object.keys(WEAPONS).sort())
  for (const [code, { mag }] of Object.entries(WEAPONS)) {
    const { at, width } = INSTRUMENTS[code]
    assert.ok(at[1] + width * 0.35 < 1000 * GRIPS[code].sight[1])
    assert.deepEqual(counterState(code, mag), { digits: String(mag).padStart(2, '0'), bars: 8, low: false })
    assert.deepEqual(counterState(code, 0), { digits: '00', bars: 0, low: true })
    assert.equal(counterState(code, 1).digits, '01')
    assert.ok(counterState(code, 1).bars > 0)
    assert.equal(counterState(code, undefined).digits, counterState(code, mag).digits)
  }
  assert.equal(counterState('smg', 9).low, true)
  assert.equal(counterState('smg', 10).low, false)
})

test('slides cycle on a shot, hold open on empty and close at the chamber sound', () => {
  for (const [code, fit] of Object.entries(INSTRUMENTS)) {
    if (code === 'hammer') {
      assert.equal(actionTravel(code, 0.05, 0, -1), 0)
      continue
    }
    const delay = code === 'longshot' ? 0.19 : 0
    assert.equal(actionTravel(code, -1, 3, -1), 0)
    assert.ok(actionTravel(code, delay + 0.28 * fit.cycle, 3, -1) > 0.99)
    assert.equal(actionTravel(code, 1, 3, -1), 0)
    assert.equal(actionTravel(code, 1, 0, -1), 1)
    const close = reloadBeats(code).find(([name]) => name === 'chamber')[1]
    assert.equal(actionTravel(code, 1, 0, close - 0.1), 1)
    assert.equal(actionTravel(code, 1, 0, close), 0)
  }
})

test('rear counters align with the bore and clear the sight including the housing', () => {
  for (const code of ['smg', 'carbine', 'scattergun', 'longshot', 'sidearm', 'ranger', 'anvil']) {
    const { at, width, yaw, pitch } = INSTRUMENTS[code]
    assert.deepEqual([at[0], yaw, pitch], [0, 0, 0], code)
    const top = at[1] + (width * 0.69 + 5) / 2
    assert.ok(top < GRIPS[code].sight[1] * 1000, code)
  }
})

test('a slow frame still shows the bolt fully open once per burst round', () => {
  for (const code of ['smg', 'carbine']) {
    for (const fps of [20, 30, 50, 60, 90, 120]) {
      const dt = 1 / fps
      const samples = []
      for (let i = 1; i * dt < INSTRUMENTS[code].cycle; i++) {
        samples.push(actionTravel(code, i * dt, 10, -1, dt))
      }
      assert.equal(samples.filter(x => x === 1).length, 1)
      assert.equal(actionTravel(code, 0.2, 10, -1, dt), 0)
    }
  }
})
