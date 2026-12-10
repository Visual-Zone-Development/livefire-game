import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap, seeded } from './helpers.mjs'
import { Sim, LocalSession } from '../src/core/sim.js'
import { Soldier } from '../src/core/soldier.js'
import { BotBrain } from '../src/core/bots.js'
import { PingBoard, PingTracker, pingAim, pingAlpha } from '../src/core/pings.js'
import { TUNING } from '../src/core/tuning.js'
import { edgeSpot } from '../src/hud/markers.js'
import { W, H, CX, CY } from '../src/hud/canvas.js'

/** An open field with a wall across z = 20: everything nearer is in sight. */
const FIELD = {
  half: [30, 30],
  ray: (o, d, maxT) => (d[2] > 0 && (20 - o[2]) / d[2] < maxT ? (20 - o[2]) / d[2] : Infinity),
  clear: () => true
}
const WALLED = { ...FIELD, clear: () => false }

function soldier(id, team, x = 0, z = 0) {
  const s = new Soldier({ id, team })
  s.body.place(x, 0, z, 0)
  return s
}
const squad = (...list) => new Map(list.map((s) => [s.id, s]))

/** A host with several humans: LocalSession's shape, with every id a player. */
function hostFor(ids) {
  const net = new LocalSession({ me: ids[0] })
  net.players = ids
  return net
}
/** Start a live round on Bastion with these humans (they alternate Red, Blue). */
function liveMatch(ids, teamSize = 2) {
  const net = hostFor(ids)
  const sim = new Sim({ net, map: loadMap('bastion'), mapName: 'bastion', teamSize, rnd: seeded(4) })
  sim.update(TUNING.round.preTime + 0.1)
  return { net, sim }
}
const report = (net, from, name, data) => net.listeners.event.forEach((fn) => fn({ name, data, from }))

// ---- aiming a ping ------------------------------------------------------------------------------

test('a ping lands on the surface under the crosshair, on the floor, or on the enemy in the way', () => {
  const eye = [0, 1.6, 0]
  const wall = pingAim(eye, [0, 0, 1], [], FIELD)
  assert.ok(Math.abs(wall.z - 20) < 0.2 && wall.z < 20, 'just in front of the wall')
  assert.equal(wall.to, undefined)

  const down = pingAim(eye, [0.6, -0.8, 0], [], FIELD)
  assert.ok(Math.abs(down.y) < 0.2 && down.x > 1, 'the floor, where nothing solid is in the way')

  assert.equal(pingAim(eye, [0, 0.5, -0.866], [], FIELD), null, 'open sky: nothing to mark')

  const enemy = { id: 'e', team: 'blue', alive: true, x: 0, y: 0, z: 10, yaw: 0, crouch: false, slide: false }
  assert.equal(pingAim(eye, [0, -0.03, 1], [enemy], FIELD).to, 'e', 'an enemy under the crosshair is named')
})

test('on a real map, looking at the ground ahead marks the ground', () => {
  const map = loadMap('bastion')
  const spawn = map.spawns.red[0]
  const eye = [spawn.x, spawn.y + TUNING.body.eye, spawn.z]
  const at = pingAim(eye, [0.8, -0.6, 0], [], map)
  assert.ok(at && Math.abs(at.y - spawn.y) < 0.3, 'on the floor in front of the spawn')
  assert.ok(Math.abs(at.x - (spawn.x + (TUNING.body.eye / 0.6) * 0.8)) < 0.5)
})

// ---- the host's board ---------------------------------------------------------------------------

test('a ping reaches the pinger\'s team only', () => {
  const { net, sim } = liveMatch(['r1', 'b1', 'r2', 'b2'])
  const me = net.state.p.r1
  report(net, 'r1', 'ping', { x: me.x + 4, y: 0, z: me.z })
  sim.update(1 / 30)
  assert.ok(net.privateViews.r1.pg.r1, 'the pinger sees their own')
  assert.ok(net.privateViews.r2.pg.r1, 'their teammate sees it')
  assert.deepEqual(net.privateViews.b1.pg, {}, 'the other team gets nothing')
  assert.deepEqual(net.privateViews.b2.pg, {})
  assert.equal(JSON.stringify(net.state).includes('"pg"'), false, 'and it is not in the state everyone receives')
})

test('a ping fades from the board after its life, and a new round clears them', () => {
  const { net, sim } = liveMatch(['r1', 'b1'])
  const me = net.state.p.r1
  report(net, 'r1', 'ping', { x: me.x + 4, y: 0, z: me.z })
  sim.update(1 / 30)
  assert.ok(net.privateViews.r1.pg.r1)
  for (let t = 0; t < TUNING.ping.life; t += 0.1) sim.update(0.1)
  assert.deepEqual(net.privateViews.r1.pg, {}, 'gone after its life')
  report(net, 'r1', 'ping', { x: me.x + 4, y: 0, z: me.z })
  sim.spawnAll()
  sim.update(1 / 30)
  assert.deepEqual(net.privateViews.r1.pg, {}, 'a new round starts clean')
})

test('a cooldown stops ping spam', () => {
  const board = new PingBoard()
  const s = soldier('r1', 'red')
  const players = squad(s)
  const first = board.add(s, { x: 3, y: 0, z: 3 }, players, FIELD)
  assert.ok(first)
  assert.equal(board.add(s, { x: 9, y: 0, z: 9 }, players, FIELD), null, 'refused straight after')
  assert.equal(board.rowsFor('red').r1.x, 3, 'the first ping stands')
  s.pingCd = 0
  const second = board.add(s, { x: 9, y: 0, z: 9 }, players, FIELD)
  assert.ok(second.n > first.n, 'a later ping is a new one')
  assert.equal(Object.keys(board.rowsFor('red')).length, 1, 'and replaces their last')
})

test('the host counts the cooldown down, so the same soldier can ping again after it', () => {
  const { net, sim } = liveMatch(['r1', 'b1'])
  const me = net.state.p.r1
  report(net, 'r1', 'ping', { x: me.x + 4, y: 0, z: me.z })
  report(net, 'r1', 'ping', { x: me.x + 8, y: 0, z: me.z })
  sim.update(1 / 30)
  const first = net.privateViews.r1.pg.r1
  assert.ok(Math.abs(first.x - (me.x + 4)) < 0.01, 'the second, sent at once, was dropped')
  for (let t = 0; t < TUNING.ping.cooldown; t += 0.1) sim.update(0.1)
  report(net, 'r1', 'ping', { x: me.x + 8, y: 0, z: me.z })
  sim.update(1 / 30)
  assert.ok(net.privateViews.r1.pg.r1.n > first.n)
})

test('the host refuses pings from the dead, bad spots and spots out of reach', () => {
  const board = new PingBoard()
  const s = soldier('r1', 'red')
  const players = squad(s)
  assert.equal(board.add(s, { x: NaN, y: 0, z: 0 }, players, FIELD), null)
  assert.equal(board.add(s, { x: 'here', y: 0, z: 0 }, players, FIELD), null)
  assert.equal(board.add(s, {}, players, FIELD), null)
  assert.equal(board.add(s, { x: 0, y: 0, z: TUNING.ping.range + TUNING.ping.hostSlack + 10 }, players, { ...FIELD, half: [999, 999] }), null, 'too far')
  assert.equal(s.pingCd, 0, 'a refused ping costs no cooldown')
  const edge = board.add(s, { x: 29, y: -2, z: 80 }, players, FIELD)
  assert.deepEqual([edge.x, edge.y, edge.z], [29, 0, 30], 'a spot is kept inside the map')
  s.pingCd = 0
  s.vitals.hurt(999)
  assert.equal(board.add(s, { x: 1, y: 0, z: 1 }, players, FIELD), null, 'no pings from the dead')
})

test('a ping on an enemy in view marks the enemy; one the host cannot confirm is a plain spot', () => {
  const s = soldier('r1', 'red')
  const foe = soldier('b1', 'blue', 0, 12)
  const mate = soldier('r2', 'red', 3, 12)
  const players = squad(s, foe, mate)

  const seen = new PingBoard().add(s, { x: 0, y: 1, z: 11.7, to: 'b1' }, players, FIELD)
  assert.equal(seen.enemy, true)
  assert.deepEqual([seen.x, seen.z], [0, 12], 'at the enemy, as the host has them')

  s.pingCd = 0
  const hidden = new PingBoard().add(s, { x: 0, y: 1, z: 11.7, to: 'b1' }, players, WALLED)
  assert.equal(hidden.enemy, false, 'behind a wall on the host: no enemy mark')
  assert.equal(hidden.z, 11.7, 'the reported spot instead')

  s.pingCd = 0
  assert.equal(new PingBoard().add(s, { x: 3, y: 1, z: 12, to: 'r2' }, players, FIELD).enemy, false, 'a teammate is never an enemy mark')
  s.pingCd = 0
  foe.vitals.hurt(999)
  assert.equal(new PingBoard().add(s, { x: 0, y: 1, z: 12, to: 'b1' }, players, FIELD).enemy, false, 'nor is a dead enemy')
})

test('the wire row says whether a ping marks an enemy', () => {
  const board = new PingBoard()
  const s = soldier('r1', 'red')
  const foe = soldier('b1', 'blue', 0, 12)
  board.add(s, { x: 0, y: 1, z: 12, to: 'b1' }, squad(s, foe), FIELD)
  const row = board.rowsFor('red').r1
  assert.equal(row.e, 1)
  assert.deepEqual(Object.keys(row).sort(), ['e', 'n', 'x', 'y', 'z'])
  assert.deepEqual(board.rowsFor('blue'), {})
})

// ---- bots ---------------------------------------------------------------------------------------

test('a bot goes to look at an enemy a teammate pinged, unless it is busy or too far', () => {
  const me = new Soldier({ id: 'bot', team: 'red', bot: true })
  const idle = new BotBrain('normal', () => 0)
  assert.equal(idle.heardPing(me, [10, 0, 5]), true)
  assert.deepEqual(idle.lastSeen, [10, 0, 5])
  assert.equal(idle.lastSeenT, 0, 'as fresh as an enemy it saw itself')

  const fighting = new BotBrain('normal', () => 0)
  fighting.target = 'e'
  assert.equal(fighting.heardPing(me, [10, 0, 5]), false, 'it finishes its own fight first')

  const hurt = new BotBrain('normal', () => 0)
  hurt.retreating = true
  assert.equal(hurt.heardPing(me, [10, 0, 5]), false, 'a retreat is not called off')

  assert.equal(new BotBrain('normal', () => 0).heardPing(me, [TUNING.ping.botHears + 5, 0, 0]), false, 'too far to care')
})

test('in a match, a teammate bot moves toward an enemy ping; a spot ping and the other team\'s bots are left alone', () => {
  const { net, sim } = liveMatch(['r1'], 2)
  const all = [...sim.players.values()]
  const mate = all.find((s) => s.team === 'red' && s.bot)
  const foe = all.find((s) => s.team === 'blue')
  const otherBot = all.find((s) => s.team === 'blue' && s.bot)
  const me = sim.players.get('r1')
  // stand the enemy in the open, in front of you and near your teammate
  foe.body.place(me.body.x + 6, me.body.y, me.body.z, 0)
  mate.body.place(me.body.x, me.body.y, me.body.z + 2, 0)
  mate.brain.lastSeen = null
  otherBot.brain.lastSeen = null

  report(net, 'r1', 'ping', { x: me.body.x + 3, y: 0, z: me.body.z })
  assert.equal(mate.brain.lastSeen, null, 'a spot ping moves nobody')

  me.pingCd = 0
  report(net, 'r1', 'ping', { x: foe.body.x, y: 1, z: foe.body.z, to: foe.id })
  assert.deepEqual(mate.brain.lastSeen, [foe.body.x, foe.body.y, foe.body.z], 'the teammate bot heads for the enemy')
  if (otherBot !== foe) assert.equal(otherBot.brain.lastSeen, null, 'the enemy team hears nothing of it')
})

// ---- each copy ----------------------------------------------------------------------------------

test('a copy sounds each new ping once, ages it, and drops it when the host does', () => {
  const tracker = new PingTracker()
  const rows = { r1: { n: 1, x: 1, y: 0, z: 2, e: 0 } }
  assert.equal(tracker.sync(rows, 0.016).length, 1, 'new: sound it')
  assert.equal(tracker.sync(rows, 0.5).length, 0, 'the same ping is not new again')
  assert.equal(tracker.live[0].age, 0.5)
  const again = tracker.sync({ r1: { n: 2, x: 5, y: 0, z: 2, e: 1 } }, 0.016)
  assert.equal(again.length, 1, 'the same soldier pinging again is new')
  assert.equal(again[0].enemy, true)
  assert.equal(tracker.live.length, 1)
  assert.equal(tracker.live[0].age, 0)
  tracker.sync({}, 0.016)
  assert.equal(tracker.live.length, 0, 'gone when the host takes it down')
  tracker.sync(rows, 0)
  tracker.sync(rows, TUNING.ping.life + 0.1)
  assert.equal(tracker.live.length, 0, 'and never shown past its life, even if the host is late')
  assert.equal(tracker.sync(undefined, 0.016).length, 0, 'no private view yet: nothing')
})

test('a ping\'s marker is solid, then fades out at the end of its life', () => {
  assert.equal(pingAlpha(0), 1)
  assert.ok(pingAlpha(TUNING.ping.life - TUNING.ping.fade) > 0.99)
  const mid = pingAlpha(TUNING.ping.life - TUNING.ping.fade / 2)
  assert.ok(mid > 0.4 && mid < 0.6)
  assert.equal(pingAlpha(TUNING.ping.life), 0)
})

test('a ping out of view is held on the screen\'s edge, toward it', () => {
  assert.deepEqual(edgeSpot({ x: 700, y: 300, depth: 12 }, 0.1), { x: 700, y: 300, edge: false }, 'in view: on its spot')

  const right = edgeSpot({ x: W + 400, y: CY, depth: 12 }, 1)
  assert.equal(right.edge, true)
  assert.ok(right.x < W && right.x > W - 100 && right.y === CY, 'off to the right: on the right edge')

  const up = edgeSpot({ x: CX, y: -900, depth: 12 }, 0)
  assert.ok(up.y > 0 && up.y < 100 && up.x === CX, 'above: on the top edge')

  const behind = edgeSpot({ x: 500, y: 300, depth: -8 }, Math.PI)
  assert.ok(behind.edge && behind.y > H - 100 && behind.y < H && Math.abs(behind.x - CX) < 1, 'straight behind: bottom centre, whatever the projection says')

  const behindLeft = edgeSpot({ x: 900, y: 300, depth: -8 }, -2.2)
  assert.ok(behindLeft.x < CX && behindLeft.y > CY, 'behind and to the left: lower left')

  for (const bearing of [-3, -1.6, -0.5, 0.5, 1.6, 3]) {
    const s = edgeSpot({ x: 0, y: 0, depth: -1 }, bearing)
    assert.ok(s.x > 0 && s.x < W && s.y > 0 && s.y < H, 'always on screen')
  }
})
