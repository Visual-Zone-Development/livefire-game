// Rockets in flight (render/rocket-views.js) on Babylon's headless engine: each is heard while it flies,
// and its roar always stops, whether it bursts or the match is cleared under it.
import { register } from 'node:module'
register('./babylon-node.mjs', import.meta.url)
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine')
const { Scene } = await import('@babylonjs/core/scene')
const { Logger } = await import('@babylonjs/core/Misc/logger')
const { Materials } = await import('../src/render/palette.js')
const { RocketViews } = await import('../src/render/rocket-views.js')

Logger.LogLevels = Logger.ErrorLogLevel
const scene = new Scene(new NullEngine())

/** Rocket views with a pretend sound: every roar it was asked for, and where each was last moved. */
function views() {
  const trails = []
  const roars = []
  const v = new RocketViews(scene, new Materials(scene), { trail: (p) => trails.push(p) })
  v.sound = (pos) => {
    const r = { at: pos, stopped: false, move: (p) => (r.at = p), stop: () => (r.stopped = true) }
    roars.push(r)
    return r
  }
  return { v, roars, trails }
}
const rocket = (x) => ({ x, y: 1.5, z: 0, d: [1, 0, 0] })

test('a rocket roars from the moment it appears, the roar following it as it flies and leaving a trail', () => {
  const { v, roars, trails } = views()
  v.sync({ r0: rocket(0) }, 0)
  assert.equal(roars.length, 1)
  v.update(0.05, 0.05)
  assert.ok(roars[0].at[0] > 1, 'carried on along its way between the host\'s frames')
  assert.ok(trails.length > 0)
  v.sync({ r0: rocket(3) }, 0.1)
  assert.equal(roars.length, 1, 'one roar a rocket, not one a frame')
})

test('its roar stops when it bursts, and every roar stops when the match clears', () => {
  const { v, roars } = views()
  v.sync({ r0: rocket(0), r1: rocket(5) }, 0)
  v.sync({ r1: rocket(6) }, 0.1)
  assert.deepEqual(roars.map((r) => r.stopped), [true, false], 'r0 burst')
  v.clear()
  assert.ok(roars.every((r) => r.stopped))
})

test('with no sound wired up, rockets still fly', () => {
  const v = new RocketViews(scene, new Materials(scene), { trail() {} })
  v.sync({ r0: rocket(0) }, 0)
  v.update(0.05, 0.05)
  v.sync({}, 0.1)
  v.clear()
})
