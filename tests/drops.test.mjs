// What a soldier leaves behind when they die: the gun in their hand and their unused grenades
// (sim.js #drop, #takeDrop, #stepDrops; wire.js net.state.dr).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { Sim, LocalSession } from '../src/core/sim.js'
import { Soldier } from '../src/core/soldier.js'
import { BotBrain } from '../src/core/bots.js'
import { Arsenal, gunRank } from '../src/core/weapons.js'
import { applyInputRow, inputRow } from '../src/core/wire.js'
import { TUNING, WEAPONS } from '../src/core/tuning.js'
import { matchRules } from '../src/core/rules.js'

const DT = 1 / 30

/** A live 2v2 on Bastion with you on Red (or on another map, to other rules): the round goes on after one soldier drops. */
function match(rules = matchRules(), mapName = 'bastion') {
  const net = new LocalSession({ me: 'you' })
  const events = []
  net.on('event', (e) => events.push(e))
  const sim = new Sim({ net, map: loadMap(mapName), mapName, teamSize: 2, rnd: seeded(5), rules })
  sim.update(TUNING.round.preTime + 0.1)
  const you = sim.players.get('you')
  const foes = [...sim.players.values()].filter((p) => p.team !== you.team)
  const mate = [...sim.players.values()].find((p) => p.team === you.team && p !== you)
  /** Your copy's report: standing at p with a gun in hand. */
  const stand = (p, w = 'smg') => net.setInput({ x: p.x, y: p.y, z: p.z, yw: 0, pt: 0, w, fs: 0, rl: 0 })
  /** Drop a foe with one Longshot round to the head. */
  const kill = (foe) => net.event('shot', { to: foe.id, code: 'longshot', dmg: WEAPONS.longshot.dmg, head: true })
  const gave = () => events.filter((e) => e.name === 'gave').map((e) => e.data)
  return { net, sim, events, you, foes, mate, stand, kill, gave }
}

test('a soldier who dies leaves the gun in their hand, with what was left in it, and their unused grenades', () => {
  const { net, sim, foes, kill } = match()
  const foe = foes[0]
  foe.arsenal.take('carbine')
  Object.assign(foe.arsenal.current, { mag: 10, reserve: 5 })
  foe.grenades = 1
  kill(foe)
  assert.equal(foe.alive, false)
  const gun = sim.drops.find((d) => d.w)
  const nades = sim.drops.find((d) => d.n)
  assert.deepEqual({ w: gun.w, mag: gun.mag, reserve: gun.reserve }, { w: 'carbine', mag: 10, reserve: 5 })
  assert.equal(nades.n, 1)
  assert.equal(foe.grenades, 0, 'they are on the floor now, not on the body')
  for (const d of [gun, nades]) {
    assert.ok(Math.hypot(d.x - foe.body.x, d.z - foe.body.z) < 1, 'beside the body')
    assert.ok(Math.abs(d.y - foe.body.y) < 0.2, 'on the floor they stood on')
    assert.equal(sim.map.collides(d.x, d.y, d.z, 0.05, 0.3), false, 'not inside a wall')
  }
  assert.ok(Math.hypot(gun.x - nades.x, gun.z - nades.z) >= TUNING.pickup.dropApart - 1e-6, 'side by side, not in one heap')
  sim.update(DT)
  assert.deepEqual(Object.values(net.state.dr).map((r) => r.w ?? `${r.n} grenades`).sort(), ['1 grenades', 'carbine'], 'every copy sees them')
  assert.deepEqual(net.state.dr[gun.id], { x: gun.x, y: gun.y, z: gun.z, w: 'carbine', mg: 10, rs: 5 })
})

test('nothing is dropped for an empty gun or no grenades', () => {
  const { sim, foes, kill } = match()
  Object.assign(foes[0].arsenal.current, { mag: 0, reserve: 0 })
  foes[0].grenades = 0
  kill(foes[0])
  assert.deepEqual(sim.drops, [])
})

test('a human drops the gun their copy says is in their hand, with the ammo it reports', () => {
  const s = new Soldier({ id: 'h', team: 'red' })
  assert.deepEqual(s.heldGun(), { w: 'smg', mag: WEAPONS.smg.mag, reserve: WEAPONS.smg.reserve }, 'full until their copy says')
  const a = new Arsenal('longshot', 'sidearm')
  Object.assign(a.current, { mag: 1, reserve: 3 })
  applyInputRow(s, inputRow(s.body, { weapon: a.current.code, shotsFired: 3, reloading: false, mag: a.current.mag, reserve: a.current.reserve }), true)
  assert.deepEqual(s.heldGun(), { w: 'longshot', mag: 1, reserve: 3 })
  applyInputRow(s, { w: 'longshot', mg: 99, rs: -4 }, false)
  assert.deepEqual(s.heldGun(), { w: 'longshot', mag: WEAPONS.longshot.mag, reserve: 0 }, 'never more than the gun holds')
})

test('holding Reload over a dropped gun takes it with the ammo it was dropped with, once, and only from close by', () => {
  const { net, sim, you, foes, stand, kill, gave } = match()
  foes[0].arsenal.take('longshot')
  Object.assign(foes[0].arsenal.current, { mag: 2, reserve: 1 })
  kill(foes[0])
  const gun = sim.drops.find((d) => d.w)

  stand({ x: gun.x + TUNING.pickup.range + TUNING.pickup.hostSlack + 1, y: gun.y, z: gun.z })
  sim.update(DT)
  net.event('take', { drop: gun.id })
  assert.deepEqual(gave(), [], 'too far away')

  stand(gun)
  sim.update(DT)
  net.event('take', { drop: gun.id })
  assert.deepEqual(gave(), [{ to: 'you', w: 'longshot', drop: gun.id, mg: 2, rs: 1 }])
  net.event('take', { drop: gun.id })
  assert.equal(gave().length, 1, 'it is gone')
  sim.update(DT)
  assert.equal(Object.values(net.state.dr).some((r) => r.w), false)

  // what your copy does with the host's answer (match/events.js): the gun, with that ammo
  const mine = new Arsenal()
  const g = gave()[0]
  mine.take(g.w, { mag: g.mg, reserve: g.rs })
  assert.deepEqual([mine.current.code, mine.current.mag, mine.current.reserve], ['longshot', 2, 1])
  assert.equal(you.alive, true)
})

test('the dead take nothing', () => {
  const { net, sim, you, foes, stand, kill, gave } = match()
  kill(foes[0])
  const gun = sim.drops.find((d) => d.w)
  stand(gun)
  sim.update(DT)
  you.vitals.alive = false
  net.event('take', { drop: gun.id })
  assert.deepEqual(gave(), [])
})

test('walking over dropped grenades picks up as many as you can carry and leaves the rest', () => {
  const { sim, events, you, foes, stand, kill } = match()
  assert.equal(foes[0].grenades, 2)
  kill(foes[0])
  const nades = sim.drops.find((d) => d.n)
  you.grenades = TUNING.grenade.carry
  stand(nades)
  sim.update(DT)
  assert.equal(nades.n, 2, 'your hands are full')

  you.grenades = TUNING.grenade.carry - 1
  stand({ x: nades.x + TUNING.pickup.grenadeRadius + 0.5, y: nades.y, z: nades.z })
  sim.update(DT)
  assert.equal(you.grenades, TUNING.grenade.carry - 1, 'not from over there')
  stand(nades)
  sim.update(DT)
  assert.equal(you.grenades, TUNING.grenade.carry)
  assert.equal(nades.n, 1, 'one is left for the next soldier')
  assert.deepEqual(events.filter((e) => e.name === 'nades').map((e) => e.data), [{ to: 'you', n: 1 }])

  you.grenades = 0
  sim.update(DT)
  assert.equal(you.grenades, 1)
  assert.equal(sim.drops.some((d) => d.n), false, 'the last one gone, so is the drop')
})

test('drops are cleared when the next round starts', () => {
  const { net, sim, foes, kill } = match()
  kill(foes[0])
  assert.ok(sim.drops.length > 0)
  sim.spawnAll()
  sim.update(DT)
  assert.deepEqual(sim.drops, [])
  assert.deepEqual(net.state.dr, {})
})

/** Stop every bot, so nothing but time touches the drops. */
const stillBots = (sim) => { for (const s of sim.players.values()) if (s.bot) s.brain = { think: () => ({ mx: 0, mz: 0 }) } }
const wait = (sim, seconds) => { for (let t = 0; t < seconds; t += DT) sim.update(DT) }

test('in Breakout drops lie there all round, however long it has been', () => {
  const { sim, foes, kill } = match()
  stillBots(sim)
  kill(foes[0])
  const dropped = sim.drops.map((d) => d.id)
  wait(sim, TUNING.pickup.dropLife + 1)
  assert.equal(sim.match.phase, 'live', 'the round is still on')
  assert.deepEqual(sim.drops.map((d) => d.id), dropped)
})

test('with respawns drops go after a while, so they never pile up over a whole match', () => {
  const { net, sim, foes, kill } = match(matchRules({ mode: 'tdm' }), 'circuit')
  stillBots(sim)
  kill(foes[0])
  const dropped = sim.drops.map((d) => d.id)
  assert.ok(dropped.length > 0)
  const left = () => dropped.filter((id) => sim.drops.some((d) => d.id === id))
  wait(sim, TUNING.pickup.dropLife - 1)
  assert.deepEqual(left(), dropped, 'still there a moment before their time')
  wait(sim, 1.5)
  assert.deepEqual(left(), [])
  for (const id of dropped) assert.equal(net.state.dr[id], undefined, 'and gone from every copy')
})

test('dummies on the Shooting Range drop nothing', () => {
  const net = new LocalSession()
  const sim = new Sim({ net, map: loadMap('range'), mapName: 'range', range: true })
  const dummy = [...sim.players.values()].find((p) => p.dummy)
  net.event('shot', { to: dummy.id, code: 'longshot', dmg: WEAPONS.longshot.dmg, head: true })
  assert.equal(dummy.alive, false)
  assert.deepEqual(sim.drops, [])
})

// ---- bots -------------------------------------------------------------------------------------

/** An open field with no paths or lanes (as in bots.test.mjs). */
const FIELD = { clear: () => true, path: () => null, routes: null, spawns: { red: [{ x: -10, y: 0, z: 0 }], blue: [{ x: 10, y: 0, z: 0 }] }, half: [30, 20] }
const world = (drops) => ({ map: FIELD, rnd: () => 0, phase: 'live', live: 40, players: [], pads: [], drops })
function bot() {
  const me = new Soldier({ id: 'b', team: 'red', bot: true })
  return { me, brain: new BotBrain('normal', () => 0) }
}

test('a pickup outranks a starting gun, and the power weapon outranks them all', () => {
  assert.ok(gunRank('carbine') > gunRank('smg') && gunRank('scattergun') > gunRank('sidearm'))
  assert.ok(gunRank('longshot') > gunRank('carbine'))
  assert.equal(gunRank('smg'), gunRank('sidearm'))
})

test('a bot heads for a better gun someone dropped nearby, and takes it when it gets there', () => {
  const { me, brain } = bot()
  const away = brain.think(me, world([{ id: 'd3', x: 6, y: 0, z: 0, w: 'carbine' }]), 0.1)
  assert.equal(brain.goalKind, 'dropd3')
  assert.equal(away.takeDrop, undefined, 'not from 6 m away')
  const at = brain.think(me, world([{ id: 'd3', x: 0.5, y: 0, z: 0, w: 'carbine' }]), 0.1)
  assert.equal(at.takeDrop, 'd3')
})

test('a bot leaves a dropped gun that is no better than its own, one it already carries, and one too far off', () => {
  const far = TUNING.bots.dropDetour + 5
  for (const [drop, why] of [
    [{ id: 'd0', x: 0.5, y: 0, z: 0, w: 'sidearm' }, 'a starting gun for a starting gun'],
    [{ id: 'd0', x: 0.5, y: 0, z: 0, n: 2 }, 'grenades are walked over, not taken'],
    [{ id: 'd0', x: far, y: 0, z: 0, w: 'longshot' }, 'too far to be worth it']
  ]) {
    const { me, brain } = bot()
    const c = brain.think(me, world([drop]), 0.1)
    assert.equal(c.takeDrop, undefined, why)
    assert.ok(!brain.goalKind.startsWith('drop'), why)
  }
  const { me, brain } = bot()
  me.arsenal.take('longshot')
  const c = brain.think(me, world([{ id: 'd0', x: 0.5, y: 0, z: 0, w: 'carbine' }]), 0.1)
  assert.equal(c.takeDrop, undefined, 'the Longshot in hand beats a Carbine')
})

test('in a match, a bot standing by a dropped Carbine ends up holding it with the ammo left in it', () => {
  const { sim, foes, mate, kill, gave } = match()
  foes[0].arsenal.take('carbine')
  Object.assign(foes[0].arsenal.current, { mag: 9, reserve: 4 })
  kill(foes[0])
  const gun = sim.drops.find((d) => d.w)
  Object.assign(gun, { x: mate.body.x + 0.4, y: mate.body.y, z: mate.body.z }) // as if it fell at the bot's feet
  for (let i = 0; i < 15 && sim.drops.includes(gun); i++) sim.update(DT)
  const w = mate.arsenal.current
  assert.deepEqual([w.code, w.mag, w.reserve], ['carbine', 9, 4])
  assert.equal(gave()[0].to, mate.id, 'every copy hears who took it')
})
