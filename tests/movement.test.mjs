import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from './helpers.mjs'
import { createMap } from '../src/core/map.js'
import { Body } from '../src/core/body.js'
import { TUNING } from '../src/core/tuning.js'

const DT = 1 / 60
const FORWARD_X = Math.PI / 2 // yaw that faces +x
const FORWARD_NEG_Z = Math.PI // yaw that faces -z
const FORWARD_Z = 0

/** Run controls for a number of seconds; `each` can change them per frame. */
function run(b, map, seconds, controls, each) {
  const n = Math.round(seconds / DT)
  for (let i = 0; i < n; i++) {
    const c = { ...controls, ...(each?.(i) ?? {}) }
    b.step(c, DT, map)
  }
  return b
}

test('every map plan loads and every spawn stands on walkable ground', () => {
  for (const name of ['bastion', 'grid', 'relay']) {
    const map = loadMap(name)
    for (const team of ['red', 'blue']) {
      assert.equal(map.spawns[team].length, 4, `${name} ${team} spawns`)
      for (const s of map.spawns[team]) {
        assert.equal(map.surfaceUnder(s.x, s.z, TUNING.body.radius, s.y + 0.1), s.y, `${name} spawn ground`)
        assert.equal(map.collides(s.x, s.y, s.z, TUNING.body.radius, TUNING.body.height), false, `${name} spawn is clear`)
      }
    }
  }
})

test('the nav graph links both spawns to mid on every map', () => {
  for (const name of ['bastion', 'grid', 'relay']) {
    const map = loadMap(name)
    const core = map.points.find((p) => p.kind === 'core')
    for (const team of ['red', 'blue']) {
      const s = map.spawns[team][0]
      const path = map.path([s.x, s.y, s.z], [core.x + 3, 0, core.z + 6])
      assert.ok(path && path.length > 3, `${name}: ${team} spawn reaches mid`)
    }
  }
})

test('sprinting covers more ground than walking', () => {
  const map = loadMap('bastion')
  const walk = run(new Body(-13.5, 0, -7, FORWARD_Z), map, 1, { mz: 1 })
  const sprint = run(new Body(-13.5, 0, -7, FORWARD_Z), map, 1, { mz: 1, sprint: true })
  // A sprint still buys at least 1.5 m in the first second.
  assert.ok(sprint.z - walk.z > 1.5, `sprint ${sprint.z.toFixed(2)} vs walk ${walk.z.toFixed(2)}`)
})

test('a heavy gun under fire slows the walk by its pace, and the walk comes back after', () => {
  const map = loadMap('bastion')
  const body = new Body(-13.5, 0, -7, FORWARD_Z)
  run(body, map, 0.6, { mz: 1, pace: 0.6 })
  assert.ok(Math.abs(Math.hypot(body.vx, body.vz) - TUNING.move.walk * 0.6) < 0.05)
  run(body, map, 0.6, { mz: 1 })
  assert.ok(Math.abs(Math.hypot(body.vx, body.vz) - TUNING.move.walk) < 0.05)
})

test('a slide only starts from a sprint, boosts speed and then decays', () => {
  const map = loadMap('bastion')
  const walker = run(new Body(-13.5, 0, -7, FORWARD_Z), map, 0.5, { mz: 1 })
  walker.step({ mz: 1, crouch: true, crouchPressed: true }, DT, map)
  assert.equal(walker.slideT > 0, false, 'no slide from a walk')

  const b = run(new Body(-13.5, 0, -7, FORWARD_Z), map, 0.6, { mz: 1, sprint: true })
  b.step({ mz: 1, sprint: true, crouch: true, crouchPressed: true }, DT, map)
  assert.ok(b.slideT > 0, 'sliding')
  assert.ok(b.speed >= TUNING.move.slideSpeed - 0.2, 'boosted to slide speed')
  run(b, map, TUNING.move.slideTime + 0.1, { mz: 1, crouch: true })
  assert.equal(b.slideT > 0, false, 'slide ended')
  assert.ok(b.speed <= TUNING.move.crouchSpeed + 0.01, 'down to crouch speed')
})

test('you can clamber onto a 3 m balcony from the crate under its edge', () => {
  const map = loadMap('bastion')
  const b = new Body(-13.4, 0, 2.5, FORWARD_Z)
  run(b, map, 1.2, { mz: 1, jumpHeld: true }, (i) => ({ jump: i === 20 }))
  assert.ok(b.y >= 2.99, `on the balcony at y=${b.y.toFixed(2)}`)
  assert.ok(b.z > 6, 'over its edge')
})

test('you cannot clamber a 3 m wall or walk through it', () => {
  const map = loadMap('bastion')
  const b = new Body(-9.5, 0, -8, FORWARD_NEG_Z)
  run(b, map, 1.5, { mz: 1, jumpHeld: true }, (i) => ({ jump: i % 30 === 0 }))
  assert.ok(b.y < 0.01 || b.y < 1.5, `stayed below the wall top (y=${b.y.toFixed(2)})`)
  assert.ok(b.z > -10 + TUNING.body.radius - 0.01, `stopped at the wall (z=${b.z.toFixed(2)})`)
})

test('ramps can be climbed to the catwalk', () => {
  const map = loadMap('bastion')
  const b = run(new Body(-23.4, 0, 13.5, FORWARD_X), map, 1.6, { mz: 1 })
  assert.ok(Math.abs(b.y - 3) < 0.01, `on the catwalk (y=${b.y.toFixed(2)}, x=${b.x.toFixed(2)})`)
})

test('stopping a body leaves it at rest where it stands (round over: no leftover run)', () => {
  const b = new Body(1, 0, 2)
  Object.assign(b, { vx: 5, vz: -3, sprinting: true, slideT: 0.3 })
  b.stop()
  assert.equal(b.speed, 0)
  assert.deepEqual([b.sprinting, b.slideT, b.x, b.z], [false, 0, 1, 2])
})

test('a jump or slide out of a sprint still holds the shield recharge, until you land and walk', () => {
  const map = loadMap('bastion')
  const sprint = { mz: 1, sprint: true }
  // jump out of a sprint: held all through the air
  const b = run(new Body(-13.5, 0, -7, FORWARD_Z), map, 0.5, sprint)
  assert.equal(b.holdsRecharge, true, 'sprinting')
  b.step({ ...sprint, jump: true }, DT, map)
  let air = 0
  while (!b.ground && air < 120) {
    assert.equal(b.holdsRecharge, true, `in the air, frame ${air}`)
    b.step({ mz: 1 }, DT, map)
    air++
  }
  assert.ok(air > 20, 'it jumped')
  run(b, map, 0.1, { mz: 1 })
  assert.equal(b.holdsRecharge, false, 'landed and walking')
  // slide out of a sprint: held through the slide
  const s = run(new Body(-13.5, 0, -7, FORWARD_Z), map, 0.6, sprint)
  s.step({ ...sprint, crouch: true, crouchPressed: true }, DT, map)
  assert.ok(s.slideT > 0, 'sliding')
  for (let i = 0; i < 20; i++) {
    assert.equal(s.holdsRecharge, true, `sliding, frame ${i}`)
    s.step({ mz: 1, crouch: true }, DT, map)
  }
  // a plain jump from a walk doesn't hold it
  const w = run(new Body(-13.5, 0, -7, FORWARD_Z), map, 0.5, { mz: 1 })
  w.step({ mz: 1, jump: true }, DT, map)
  w.step({ mz: 1 }, DT, map)
  assert.equal(w.holdsRecharge, false)
})

test('crouch just after letting go of sprint still slides, but not once you have settled to a walk', () => {
  const map = loadMap('bastion')
  const sprinted = () => run(new Body(-13.5, 0, -7, FORWARD_Z), map, 0.6, { mz: 1, sprint: true })
  const soon = run(sprinted(), map, TUNING.move.slideGrace - 0.1, { mz: 1 })
  soon.step({ mz: 1, crouch: true, crouchPressed: true }, DT, map)
  assert.ok(soon.slideT > 0, 'a finger rolled from sprint to crouch: sliding')
  const late = run(sprinted(), map, TUNING.move.slideGrace + 0.3, { mz: 1 })
  late.step({ mz: 1, crouch: true, crouchPressed: true }, DT, map)
  assert.equal(late.slideT > 0, false, 'walking again: a crouch, not a slide')
})

test('full-stick strafes brake promptly and reverse consistently across frame rates', () => {
  const map = loadMap('bastion')
  for (const fps of [30, 60, 120]) {
    const b = new Body(-13.5, 0, -7, FORWARD_Z)
    const step = mx => b.step({ mx }, 1 / fps, map)
    for (let i = 0; i < fps / 5; i++) step(1)
    assert.equal(b.vx, TUNING.move.walk)
    for (let i = 0; i < fps / 10; i++) step(-1)
    const { walk, brakeGround, accelGround } = TUNING.move
    const expected = (0.1 - walk / brakeGround) * accelGround
    assert.ok(expected > walk * 0.97 && Math.abs(b.vx + expected) < 0.001, `${fps} fps reversal at 100 ms: ${b.vx}`)
    for (let i = 0; i < fps / 30; i++) step(-1)
    assert.equal(b.vx, -TUNING.move.walk)
    for (let i = 0; i < Math.ceil(fps / 20); i++) step(0)
    assert.equal(b.speed, 0)
    for (let i = 0; i < fps / 10; i++) step(0.4)
    assert.equal(b.vx, TUNING.move.walk * 0.4)
  }
})

const floor = { collides: () => false, surfaceUnder: () => 0 }

test('sprint jumps keep their speed and apex across frame rates', () => {
  for (const fps of [30, 50, 60, 90, 120]) {
    const b = new Body()
    b.vz = TUNING.move.sprint
    let peak = 0
    for (let i = 0; i < fps; i++) {
      b.step({ jump: i === 0, jumpHeld: true, mz: 1 }, 1 / fps, floor)
      peak = Math.max(peak, b.y)
      if (b.ground) {
        assert.ok(b.events.landed > 6)
        assert.ok(Math.abs((i + 1) / fps - 0.8375) <= 1 / fps)
        break
      }
      assert.equal(b.vz, TUNING.move.sprint)
    }
    assert.ok(b.ground && Math.abs(peak - 1.403) < 0.003)
  }
})

test('ledge grace is single use and cannot cancel blast knockback', () => {
  const ledge = { ...floor, surfaceUnder: () => -4 }
  const b = new Body()
  b.step({}, DT, ledge)
  b.step({ jump: true }, DT, ledge)
  assert.ok(b.events.jumped)
  b.step({ jump: true }, DT, ledge)
  assert.ok(!b.events.jumped)
  const late = run(new Body(), ledge, 0.15, {})
  late.step({ jump: true }, DT, ledge)
  assert.ok(!late.events.jumped)
  const pushed = new Body().step({}, DT, ledge).push(0, 2, 0)
  pushed.step({ jump: true }, DT, ledge)
  assert.ok(!pushed.events.jumped)
})

test('landing accepts a tapped jump or a held slide and discards released crouch', () => {
  for (const action of ['jump', 'slide', 'cancel']) {
    const b = new Body(0, 0.24)
    b.ground = false
    b.vy = -6
    b.vz = 9
    b.step({ jump: action === 'jump', crouchPressed: action !== 'jump', crouch: action !== 'jump' }, DT, floor)
    for (let i = 0; i < 3; i++) b.step({ crouch: action === 'slide' }, DT, floor)
    assert.equal(!!b.events.jumped, action === 'jump')
    assert.equal(!!b.events.slid, action === 'slide')
  }
})

test('landing dip scales with impact and settles without overshoot', async () => {
  const { landingDip } = await import('../src/match/camera.js')
  assert.equal(landingDip(7, 0), 0)
  assert.ok(landingDip(7, 0.06) < landingDip(10, 0.06))
  assert.equal(landingDip(30, 0.06), 0.04)
  assert.ok(landingDip(30, 0.5) < 0.0003)
})

test('a 2.5 m mantle clears the lip before moving forward and settles on top', () => {
  const map = createMap({
    size: [10, 10], ramps: [], points: [],
    boxes: [
      { kind: 'floor', x0: -5, x1: 5, z0: -5, z1: 5, y0: -1, y1: 0 },
      { kind: 'platform', x0: -2, x1: 2, z0: 0, z1: 4, y0: 0, y1: 2.5 }
    ]
  })
  const b = new Body(0, 0, -0.4, FORWARD_Z)
  b.step({ mz: 1, jump: true }, DT, map)
  for (let i = 0; i < 5 && !b.clamber; i++) b.step({ mz: 1 }, DT, map)
  assert.ok(b.clamber)
  let peak = 0
  for (let i = 0; i < 30 && b.clamber; i++) {
    b.step({}, DT, map)
    peak = Math.max(peak, b.y)
    assert.equal(map.collides(b.x, b.y, b.z, TUNING.body.radius, TUNING.body.height), false)
  }
  assert.ok(peak > 2.5 && peak < 2.6)
  assert.ok(b.ground && b.z > 0 && b.vz > 0)
  assert.equal(b.y, 2.5)
})
