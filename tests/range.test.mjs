import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from './helpers.mjs'
import { Sim, LocalSession } from '../src/core/sim.js'
import { TUNING, WEAPONS } from '../src/core/tuning.js'

function range() {
  const net = new LocalSession()
  const sim = new Sim({ net, map: loadMap('range'), mapName: 'range', range: true })
  return { net, sim, dummies: [...sim.players.values()].filter((p) => p.dummy), you: [...sim.players.values()].find((p) => !p.bot) }
}
const run = (sim, seconds, dt = 1 / 30) => {
  for (let t = 0; t < seconds; t += dt) sim.update(dt)
}

test('the Shooting Range starts live with you at the line and a dummy on every post', () => {
  const { net, dummies, you } = range()
  assert.equal(net.state.m.ph, 'live')
  assert.equal(net.state.m.range, 1)
  assert.equal(dummies.length, 13)
  assert.ok(you.body.x < -20, 'you start behind the firing line')
  assert.ok(dummies.every((d) => d.team === 'blue' && d.vitals.alive))
})

test('dummies never move off their posts, shoot or throw; walking ones only pace north and south', () => {
  const { sim, dummies, you } = range()
  run(sim, 12)
  for (const d of dummies) {
    assert.equal(d.body.x, d.post.x)
    assert.ok(Math.abs(d.body.z - d.post.z) <= d.post.walk + 1e-6)
    assert.equal(d.shotsFired, 0, 'a dummy fired')
    assert.equal(d.throws, 0, 'a dummy threw a grenade')
  }
  assert.ok(dummies.some((d) => d.post.walk && Math.abs(d.body.z - d.post.z) > 0.5), 'the walking dummies walk')
  assert.equal(you.vitals.alive, true)
  assert.equal(you.vitals.health, TUNING.vitals.health)
})

test('a dropped dummy stands up again on its post, and the range never ends a round', () => {
  const { net, sim, dummies } = range()
  for (const d of dummies) (d.vitals.alive = false), (d.vitals.health = 0)
  run(sim, TUNING.range.respawn - 0.3)
  assert.ok(dummies.every((d) => !d.vitals.alive), 'still down just before the respawn time')
  assert.equal(net.state.m.ph, 'live', 'every target down does not end anything')
  run(sim, 0.6)
  assert.ok(dummies.every((d) => d.vitals.alive && d.vitals.health === TUNING.vitals.health))
  run(sim, 200)
  assert.equal(net.state.m.ph, 'live')
  assert.deepEqual(net.state.m.sc, [0, 0])
})

test('every pickup on the range stays available, and your grenades refill', () => {
  const { net, sim, you } = range()
  run(sim, 0.2)
  assert.ok(net.state.pads.length >= 5 && net.state.pads.every((on) => on === 1))
  sim.pads[0].on = false
  you.grenades = 0
  run(sim, 0.1)
  assert.equal(net.state.pads[0], 1)
  assert.equal(you.grenades, TUNING.grenade.perRound)
})

test('every gun has a pad on the Range, on both sides of the start, so any gun can be tried without a match', () => {
  const pads = loadMap('range').pads
  for (const code of Object.keys(WEAPONS)) {
    const zs = pads.filter((p) => p.weapon === code).map((p) => p.z)
    assert.ok(zs.length >= 1, `${WEAPONS[code].name} has a pad on the Range (firing_range in concept/maps/build_plans.py)`)
    assert.equal(zs.reduce((a, z) => a + z, 0), 0, `${WEAPONS[code].name}'s pads are the same distance north and south`)
  }
})

test('on the Range, standing at one pad (or where you start) never puts another in reach', () => {
  const map = loadMap('range')
  const spots = [...map.pads.map((p) => ({ x: p.x, z: p.z, name: p.weapon })), { ...map.spawns.red[0], name: 'start' }]
  for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) {
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > TUNING.pickup.range, `${a.name} and ${b.name}`)
  }
})
