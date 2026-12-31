import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SceneLoad } from '../src/render/scene-load.js'
import { register } from 'node:module'
register('./json-node.mjs', import.meta.url)
const { MatchSession } = await import('../src/match/session.js')

for (const mode of ['practice', 'range', 'online']) {
  test(`loading holds the local clock and keeps networking alive in ${mode}`, () => {
    const world = { loading: {} }
    let ticks = 0, updates = 0
    const match = new MatchSession({
      world, state: { mode, screen: 'playing' },
      feedback: { milestones: { update() {} } }
    })
    match.sim = { update() { ticks++ } }
    match.session = { isHost: true, update() { updates++ } }
    match.update(1 / 60)
    assert.equal(ticks, mode === 'online' ? 1 : 0)
    world.loading = null
    match.update(1 / 60)
    assert.equal(ticks, mode === 'online' ? 2 : 1)
    assert.equal(updates, 2)
  })
}

test('map changes wait for the current assets and two consecutive ready frames', async () => {
  const scene = { getWaitingItemsCount: () => 0, getEngine: () => ({ areAllEffectsReady: () => true }) }
  const { promise, resolve } = Promise.withResolvers()
  const previous = new SceneLoad([])
  const load = new SceneLoad([promise, Promise.reject(new Error('missing optional model'))])
  await new Promise(setImmediate)
  assert.equal(previous.assets, true)
  assert.equal(load.waiting(scene, performance.now()), true)
  resolve()
  await new Promise(setImmediate)
  assert.equal(load.waiting(scene, performance.now()), false)
  assert.equal(load.rendered(scene), false)
  assert.equal(load.rendered({ ...scene, getEngine: () => ({ areAllEffectsReady: () => false }) }), false)
  assert.equal(load.rendered(scene), false)
  assert.equal(load.rendered(scene), true)
})

test('downloads can keep progressing on slow machines but a stalled request falls back', () => {
  let pending = 3
  const scene = { getWaitingItemsCount: () => pending }
  const load = new SceneLoad([new Promise(() => {})])
  assert.equal(load.waiting(scene, 0), true)
  pending--
  assert.equal(load.waiting(scene, 15000), true)
  assert.equal(load.waiting(scene, 30000), true)
  assert.equal(load.waiting(scene, 36000), false)
  assert.equal(load.rendered(scene), true)
})
