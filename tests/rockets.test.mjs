// The Hammer: rockets that fly straight, burst on what they touch, and hurt everyone near the burst as
// a frag does, its owner too (rockets.js; sim.js #launch, #stepRockets; wire.js net.state.r).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { Rocket } from '../src/core/rockets.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { Arsenal } from '../src/core/weapons.js'
import { TUNING, WEAPONS } from '../src/core/tuning.js'
import { matchRules } from '../src/core/rules.js'

const R = TUNING.rocket
const FULL = TUNING.vitals.shield + TUNING.vitals.health
/** A flat world with one wall across z = 20. */
const walled = { collides: (x, y, z, r) => z + r >= 20 || y < 0, clear: (a, b) => a[2] < 20 && b[2] < 20 }
const at = (x, z, extra = {}) => ({ id: 'foe', team: 'blue', alive: true, x, y: 0, z, crouch: false, slide: false, ...extra })

test('a rocket flies straight at its speed and bursts just short of the wall it reaches', () => {
  const r = new Rocket(0, 1.5, 0, { dir: [0, 0, 1], owner: 'me', team: 'red' })
  assert.equal(r.step(0.1, walled), null)
  assert.ok(Math.abs(r.z - R.speed * 0.1) < 1e-9, 'it covers speed × time')
  assert.equal(r.y, 1.5, 'rockets do not drop')
  let burst = null
  for (let i = 0; i < 30 && !burst; i++) burst = r.step(0.1, walled)
  assert.ok(burst, 'it bursts at the wall')
  assert.ok(burst.z < 20 && burst.z > 19, 'on this side of the wall')
  assert.equal(burst.direct, null)
})

test('a rocket bursts on the soldier it touches, never on whoever fired it', () => {
  const r = new Rocket(0, 1.2, 0, { dir: [0, 0, 1], owner: 'me', team: 'red' })
  const me = at(0, 0.2, { id: 'me', team: 'red' })
  let burst = null
  for (let i = 0; i < 20 && !burst; i++) burst = r.step(1 / 30, walled, [me, at(0, 10)])
  assert.equal(burst?.direct, 'foe')
  assert.ok(burst.z < 10, 'it burst on their front, not inside them')
})

test('a rocket that reaches nothing bursts in the air at the end of its flight', () => {
  const r = new Rocket(0, 50, 0, { dir: [1, 0, 0] })
  let burst = null
  let t = 0
  while (!burst && t < 10) {
    burst = r.step(0.1, null)
    t += 0.1
  }
  assert.ok(Math.abs(t - R.life) < 0.11, `it flew ${t.toFixed(1)} s`)
  assert.ok(Math.abs(burst.x - R.speed * R.life) < 1e-6)
})

test('the blast kills from full within 3 m, breaks a full shield out to about 4.5 m and does nothing past 6 m', () => {
  const burstAt = (d) => Object.assign(new Rocket(0, 0.1, 0), { life: 0 }).damageTo(at(d, 0), null)
  assert.ok(burstAt(0.3) >= FULL, 'a direct hit kills')
  assert.ok(burstAt(3) >= FULL, `3 m: ${burstAt(3).toFixed(0)}`)
  assert.ok(burstAt(3.6) < FULL, 'but not much further out')
  assert.ok(burstAt(4.4) >= TUNING.vitals.shield, `4.4 m breaks a full shield: ${burstAt(4.4).toFixed(0)}`)
  assert.equal(burstAt(6.01), 0)
  assert.equal(R.radius, 6)
  assert.equal(WEAPONS.hammer.dmg, R.damage, 'the Hammer\'s listed damage is its blast\'s')
})

test('a wall between the burst and a soldier blocks the blast', () => {
  const r = Object.assign(new Rocket(0, 0.1, 19.5), { life: 0 })
  assert.ok(r.damageTo(at(0, 18.5), walled) > 0)
  assert.equal(r.damageTo(at(0, 20.5), walled), 0)
})

/** A live 2v2 on Bastion with you on Red, holding the Hammer. */
function match() {
  const net = new LocalSession({ me: 'you' })
  const events = []
  net.on('event', (e) => events.push(e))
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 2, rnd: seeded(9), rules: matchRules() })
  sim.update(TUNING.round.preTime + 0.1)
  const you = sim.players.get('you')
  const foes = [...sim.players.values()].filter((p) => p.team !== you.team)
  const mate = [...sim.players.values()].find((p) => p.team === you.team && p !== you)
  // Everyone stands still in the open on the deck's floor, a little apart; bots stop thinking.
  for (const s of sim.players.values()) if (s.bot) s.dummy = true
  const place = (s, x, z) => Object.assign(s.body, { x, y: 0, z })
  const hold = (w) => net.setInput({ x: you.body.x, y: you.body.y, z: you.body.z, yw: 0, pt: 0, w, fs: 0, rl: 0 })
  return { net, sim, events, you, foes, mate, place, hold }
}

/** Run the match until the rockets are gone (or a second passes). */
function fly(sim) {
  for (let i = 0; i < 40 && sim.rockets.length; i++) sim.update(1 / 30)
}

test('a rocket fired by a human hurts the enemy it lands beside, and its owner, but never a teammate', () => {
  const { net, sim, events, you, foes, mate, place, hold } = match()
  place(you, -30, -6)
  place(mate, -30, -9)
  place(foes[0], -26, -6)
  hold('hammer')
  sim.update(1 / 30)
  // A rocket fired at the floor between you, your teammate and the foe: it bursts right there.
  net.event('rocket', { o: [-28, 0.6, -6.9], d: [0, -1, 0] })
  assert.equal(sim.rockets.length, 1)
  assert.equal(you.shotsFired, 1, 'every copy sees the Hammer fire')
  fly(sim)
  const boom = events.find((e) => e.name === 'boom')
  assert.equal(boom?.data.k, 'rocket')
  const hurt = new Set(events.filter((e) => e.name === 'hit').map((e) => e.data.to))
  assert.ok(hurt.has('you'), 'your own rocket hurts you')
  assert.ok(!hurt.has(mate.id), 'never your teammate')
  assert.ok(hurt.has(foes[0].id), 'and the enemy beside it')
})

test('a rocket at an enemy\'s feet kills them from full', () => {
  const { net, sim, you, foes, place, hold } = match()
  place(you, -30, -6)
  place(foes[0], -20, -6)
  hold('hammer')
  sim.update(1 / 30)
  net.event('rocket', { o: [-29, 1.6, -6], d: [1, 0, 0] })
  fly(sim)
  assert.equal(foes[0].alive, false)
  assert.ok(you.alive, 'nowhere near its owner')
})

test('a rocket that strikes a soldier says so on its blast (a heavier thud for a direct hit)', () => {
  const { net, sim, events, you, foes, place, hold } = match()
  place(you, -30, -6)
  place(foes[0], -20, -6)
  hold('hammer')
  sim.update(1 / 30)
  net.event('rocket', { o: [-29, 1.2, -6], d: [1, 0, 0] })
  fly(sim)
  assert.equal(events.find((e) => e.name === 'boom')?.data.direct, foes[0].id)
  events.length = 0
  sim.rockets.length = 0
  for (let i = 0; i < 40; i++) sim.update(1 / 30) // the Hammer can fire again
  net.event('rocket', { o: [-29, 0.6, -6.9], d: [0, -1, 0] })
  fly(sim)
  const floor = events.find((e) => e.name === 'boom')
  assert.ok(floor && !('direct' in floor.data), 'one on the floor does not')
})

test('the host takes a rocket only from someone holding the Hammer, no faster than it fires', () => {
  const { net, sim, you, place, hold } = match()
  place(you, -30, -6)
  hold('smg')
  sim.update(1 / 30)
  net.event('rocket', { o: [-30, 1.6, -6], d: [1, 0, 0] })
  assert.equal(sim.rockets.length, 0, 'not with the SMG in hand')
  hold('hammer')
  sim.update(1 / 30)
  net.event('rocket', { o: [-30, 1.6, -6], d: [1, 0, 0] })
  net.event('rocket', { o: [-30, 1.6, -6], d: [1, 0, 0] })
  assert.equal(sim.rockets.length, 1, 'a second straight after is too soon')
  net.event('rocket', { o: [-30, 1.6, -6], d: [50, 0, 0] })
  assert.equal(sim.rockets.length, 1)
})

test('a shot report can\'t carry a rocket\'s damage: the host works that out itself', () => {
  const { net, foes, hold } = match()
  hold('hammer')
  net.event('shot', { to: foes[0].id, code: 'hammer', dmg: WEAPONS.hammer.dmg, head: false })
  assert.equal(foes[0].vitals.shield, TUNING.vitals.shield)
})

test('every copy sees each live rocket, where it is and which way it flies', () => {
  const { net, sim, you, place, hold } = match()
  place(you, -30, -6)
  hold('hammer')
  sim.update(1 / 30)
  net.event('rocket', { o: [-30, 1.6, -6], d: [0, 0.6, 0.8] })
  sim.update(1 / 30)
  const rows = Object.values(net.state.r)
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].d, [0, 0.6, 0.8])
  assert.ok(rows[0].z > -6 && rows[0].y > 1.6)
})

test('a bot with the Hammer fires rockets, not traced shots', () => {
  const { sim, foes, events } = match()
  const bot = foes[0]
  bot.arsenal = new Arsenal('hammer', 'sidearm')
  bot.dummy = false
  bot.brain.think = () => ({ trigger: true, triggerPressed: true })
  sim.update(1 / 30)
  assert.equal(sim.rocketCount, 1, 'one rocket left the tube')
  assert.equal(bot.shotsFired, 1)
  fly(sim)
  assert.equal(events.find((e) => e.name === 'boom')?.data.by, bot.id, 'and burst somewhere')
})
