import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { meleeTarget, meleeDamage } from '../src/core/melee.js'
import { Vitals } from '../src/core/vitals.js'
import { Body } from '../src/core/body.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { meleePose } from '../src/render/fpanim.js'
import { TUNING } from '../src/core/tuning.js'

const eye = [0, 1.62, 0]
const facing = 0 // looking along +z
const at = (x, z, yaw = Math.PI, id = 't') => ({ id, x, y: 0, z, yaw }) // yaw π: facing back at you

test('melee hits the nearest enemy in front within reach, and nobody beside, behind or too far', () => {
  assert.equal(meleeTarget(eye, facing, [at(0, 1.8)], null)?.id, 't')
  assert.equal(meleeTarget(eye, facing, [at(0, 3)], null), null, 'beyond the blow')
  assert.equal(meleeTarget(eye, facing, [at(0, 3)], null, TUNING.melee.lungeReach)?.id, 't', 'but inside lunge range')
  assert.equal(meleeTarget(eye, facing, [at(1.8, 0.2)], null), null, 'off to the side')
  assert.equal(meleeTarget(eye, facing, [at(0, -1.5)], null), null, 'behind you')
  assert.equal(meleeTarget(eye, facing, [at(0.3, 2, Math.PI, 'far'), at(0, 1.2, Math.PI, 'near')], null)?.id, 'near')
})

test('melee knows when you are behind them', () => {
  assert.equal(meleeTarget(eye, facing, [at(0, 1.5, Math.PI)], null).behind, false, 'face to face')
  assert.equal(meleeTarget(eye, facing, [at(0, 1.5, 0)], null).behind, true, 'their back to you')
  assert.equal(meleeTarget(eye, facing, [at(0, 1.5, Math.PI / 2)], null).behind, false, 'side on')
})

test('melee never lands through a wall', () => {
  const map = loadMap('bastion')
  // either side of the tunnel's north wall (x -12..-7, z -10.5..-10)
  const out = meleeTarget([-9.5, 1.62, -9.1], Math.PI, [{ id: 't', x: -9.5, y: 0, z: -11.4, yaw: 0 }], map)
  assert.equal(out, null)
})

test('two blows kill a full shield and health, and one from behind kills outright', () => {
  const v = new Vitals()
  v.hurt(meleeDamage(v, false))
  assert.ok(v.alive && v.shield === 0, 'the first strips the shield')
  v.hurt(meleeDamage(v, false))
  assert.equal(v.alive, false, 'the second kills')
  const w = new Vitals()
  w.hurt(meleeDamage(w, true))
  assert.equal(w.alive, false, 'from behind: one')
})

test('a lunge carries you toward the target and stops short of them', () => {
  const map = loadMap('range')
  const b = new Body(-20, 0, 0, 0)
  b.step({ lunge: { dir: [1, 0], dist: 2.5 } }, 1 / 60, map)
  for (let i = 0; i < 30; i++) b.step({}, 1 / 60, map)
  const moved = b.x + 20
  assert.ok(moved > 2.2 && moved < 3.3, `lunged ${moved.toFixed(2)} m`)
})

test('the host applies a melee report within reach and cooldown, and ignores one from too far', () => {
  const net = new LocalSession()
  const sim = new Sim({ net, map: loadMap('range'), mapName: 'range', range: true })
  const you = [...sim.players.values()].find((p) => !p.bot)
  const d = [...sim.players.values()].find((p) => p.dummy && p.post.x === -12 && p.post.z === 3)
  sim.update(0.1)
  // too far
  net.event('melee', { to: d.id, behind: false })
  assert.equal(d.vitals.shield, TUNING.vitals.shield)
  // stand next to it
  Object.assign(you.body, { x: d.body.x - 1.5, z: d.body.z })
  sim.update(TUNING.melee.cooldown + 0.1)
  net.event('melee', { to: d.id, behind: false })
  assert.equal(d.vitals.shield, 0, 'the first blow lands')
  net.event('melee', { to: d.id, behind: false })
  assert.ok(d.vitals.alive, 'a second inside the cooldown does nothing')
  sim.update(TUNING.melee.cooldown + 0.05)
  net.event('melee', { to: d.id, behind: false })
  assert.equal(d.vitals.alive, false, 'after the cooldown, the second kills')
  assert.equal(net.state.p[you.id].ml, 2, 'each swing is counted for every copy to play')
})

test('bots melee when they get right up close', () => {
  const net = new LocalSession({ spectate: true })
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 1, skill: 'hard', rnd: seeded(7) })
  const [a, b] = [...sim.players.values()]
  for (let t = 0; t < TUNING.round.preTime + 0.1; t += 0.1) sim.update(0.1)
  // face to face in the open, between the base and mid
  Object.assign(a.body, { x: -15, y: 0, z: 9, yaw: Math.PI / 2 })
  Object.assign(b.body, { x: -13.6, y: 0, z: 9, yaw: -Math.PI / 2 })
  for (let t = 0; t < 3 && a.melees + b.melees === 0; t += 1 / 30) sim.update(1 / 30)
  assert.ok(a.melees + b.melees > 0, 'one of them swung')
})

test('the first-person swing peaks early and returns to rest', () => {
  assert.deepEqual(meleePose(-1), { side: 0, lift: 0, push: 0, pitch: 0, yaw: 0, roll: 0 })
  assert.ok(meleePose(0.2).push < 0, 'winds up back first')
  assert.ok(meleePose(0.4).push > meleePose(0.3).push && meleePose(0.4).push > meleePose(0.8).push, 'peaks at the blow')
  assert.ok(Math.abs(meleePose(0.999).push) < 1e-3)
})
