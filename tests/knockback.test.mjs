// Blasts push players (owner's call, 2026-12-09: Halo-like, your own blast too, so rocket and grenade
// jumps work), and your own blast hurts you at half (weapons.js blastPush, body.js push, sim.js #blast).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { Body } from '../src/core/body.js'
import { blastPush, blastTuning } from '../src/core/weapons.js'
import { Sim, LocalSession } from '../src/core/sim.js'
import { TUNING } from '../src/core/tuning.js'
import { matchRules } from '../src/core/rules.js'

const DT = 1 / 60
/** An endless flat floor at y = 0, with a wall across x = 10 that also blocks blasts. */
const flat = {
  collides: (x, y, z, r) => y < -1e-6 || x + r >= 10,
  surfaceUnder: () => 0,
  clear: (a, b) => a[0] < 10 && b[0] < 10
}
const soldier = (x, z = 0, y = 0) => ({ x, y, z, crouch: false, slide: false })
const R = TUNING.rocket

test('a blast pushes away from its centre, harder the nearer you are, and not at all past its radius', () => {
  const near = blastPush([0, 0, 0], soldier(1.5), R, flat)
  const far = blastPush([0, 0, 0], soldier(4), R, flat)
  assert.ok(near[0] > 0 && far[0] > 0, 'away from the blast (along +x)')
  assert.ok(near[0] > far[0] && near[1] > far[1], 'stronger up close')
  assert.ok(near[1] > 0, 'and up a little')
  assert.deepEqual(blastPush([0, 0, 0], soldier(R.radius + 0.1), R, flat), [0, 0, 0])
})

test('a blast at your feet throws you straight up; one above you never pushes you down', () => {
  const feet = blastPush([0, 0, 0], soldier(0), R, flat)
  assert.ok(Math.abs(feet[0]) < 1e-6 && Math.abs(feet[2]) < 1e-6, 'no sideways shove')
  assert.ok(feet[1] > R.pushSpeed * 0.9, `up at ${feet[1].toFixed(1)} m/s`)
  const above = blastPush([0, 3, 0.5], soldier(0), R, flat)
  assert.ok(above[1] >= 0)
})

test('a wall between you and the blast stops its push, as it stops its damage', () => {
  assert.deepEqual(blastPush([9.5, 0, 0], soldier(11), R, flat), [0, 0, 0])
})

test('a frag pushes less than a rocket', () => {
  const rocket = blastPush([0, 0, 0], soldier(2), blastTuning('rocket'), flat)
  const frag = blastPush([0, 0, 0], soldier(2), blastTuning('frag'), flat)
  assert.ok(frag[0] < rocket[0] && frag[1] < rocket[1])
})

test('a rocket at your feet throws you higher than a jump does', () => {
  const jump = new Body(0, 0, 0)
  const rocket = new Body(0, 0, 0)
  jump.step({ jump: true }, DT, flat)
  rocket.push(...blastPush([0, 0, 0], soldier(0), R, flat))
  let top = [0, 0]
  for (let i = 0; i < 120; i++) {
    jump.step({}, DT, flat)
    rocket.step({}, DT, flat)
    top = [Math.max(top[0], jump.y), Math.max(top[1], rocket.y)]
  }
  assert.ok(top[1] > 2 && top[1] < 3.5, `a rocket jump rises ${top[1].toFixed(2)} m`)
  assert.ok(top[1] > top[0] * 1.05, `more than a jump (${top[0].toFixed(2)} m)`)
  assert.ok(rocket.ground && rocket.y === 0, 'and you land again')
})

test('a shove along the floor slides you a few metres instead of stopping you at once', () => {
  const b = new Body(0, 0, 0)
  b.push(8, 0, 0)
  for (let i = 0; i < 90; i++) b.step({}, DT, flat)
  assert.ok(b.x > 2.5, `carried ${b.x.toFixed(2)} m`)
  assert.equal(b.knockT, 0, 'the push has worn off')
  assert.ok(b.speed < 0.01, 'and you have dug in')
})

test('a push does not knock you out of a clamber, and a respawn forgets it', () => {
  const b = new Body(0, 0, 0)
  b.clamber = { t: 0, y0: 0, y1: 1, x0: 0, z0: 0, x1: 0.5, z1: 0, dir: [1, 0] }
  b.push(5, 5, 0)
  assert.equal(b.vx, 0)
  b.clamber = null
  b.push(5, 5, 0)
  assert.ok(b.knockT > 0)
  b.place(0, 0, 0, 0)
  assert.equal(b.knockT, 0)
  assert.equal(b.vy, 0)
})

/** A live 2v2 on Bastion with you on Red; the bots stand still where they're put. */
function match() {
  const net = new LocalSession({ me: 'you' })
  const events = []
  net.on('event', (e) => events.push(e))
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize: 2, rnd: seeded(9), rules: matchRules() })
  sim.update(TUNING.round.preTime + 0.1)
  const you = sim.players.get('you')
  const foe = [...sim.players.values()].find((p) => p.team !== you.team)
  for (const s of sim.players.values()) if (s.bot) s.dummy = true
  const place = (s, x, z) => Object.assign(s.body, { x, y: 0, z, vx: 0, vy: 0, vz: 0, ground: true })
  return { net, sim, events, you, foe, place }
}
const fly = (sim) => {
  for (let i = 0; i < 40 && sim.rockets.length; i++) sim.update(1 / 30)
}

test('your own rocket at your feet costs your shield and some health, but you live (half damage)', () => {
  const { net, sim, events, you, place } = match()
  place(you, -30, -6)
  net.setInput({ x: -30, y: 0, z: -6, yw: 0, pt: 0, w: 'hammer', fs: 0, rl: 0 })
  sim.update(1 / 30)
  net.event('rocket', { o: [-30, 0.6, -5.7], d: [0, -1, 0] })
  fly(sim)
  const mine = events.find((e) => e.name === 'hit' && e.data.to === 'you')
  assert.ok(mine, 'it hurt you')
  assert.ok(you.alive, 'but you live')
  assert.equal(you.vitals.shield, 0, 'your shield is gone')
  assert.ok(you.vitals.health < TUNING.vitals.health, 'and some health')
  assert.ok(Array.isArray(mine.data.at) && mine.data.at.length === 3, 'the hit says where the blast was')
})

test('the host pushes a bot a blast catches, but leaves a human\'s body to their own copy', () => {
  const { net, sim, you, foe, place } = match()
  place(you, -30, -6)
  place(foe, -27, -6)
  net.setInput({ x: -30, y: 0, z: -6, yw: 0, pt: 0, w: 'hammer', fs: 0, rl: 0 })
  sim.update(1 / 30)
  net.event('rocket', { o: [-28.5, 0.6, -6], d: [0, -1, 0] })
  fly(sim)
  assert.ok(foe.body.vx > 1, `the bot is thrown away from the blast (vx ${foe.body.vx.toFixed(1)})`)
  assert.ok(foe.body.knockT > 0 || !foe.body.ground)
  assert.equal(you.body.vx, 0, 'your body moves only on your own copy')
})

test('a range dummy a blast throws flies, lands and stands where it came down', () => {
  const net = new LocalSession()
  const sim = new Sim({ net, map: loadMap('range'), mapName: 'range', range: true })
  const d = [...sim.players.values()].find((p) => p.dummy && !p.post.walk)
  const before = { x: d.body.x, y: d.body.y }
  d.vitals.shield = d.vitals.health = 1e6 // it mustn't drop: this is about the push
  d.body.push(4, 6, 0)
  let top = before.y
  for (let i = 0; i < 90; i++) {
    sim.update(1 / 30)
    top = Math.max(top, d.body.y)
  }
  assert.ok(top > before.y + 0.8, `it flew ${(top - before.y).toFixed(2)} m up`)
  assert.ok(d.body.ground, 'and landed')
  assert.ok(Math.abs(d.body.x - before.x) > 0.5, 'somewhere else')
})
