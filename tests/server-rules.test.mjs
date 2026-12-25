// The match on the game server (src/server-rules.js), in a room shaped like the server's.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { register } from 'node:module'
import { setupRow } from '../src/core/room-setup.js'
import { matchRules } from '../src/core/rules.js'

register('./json-node.mjs', import.meta.url)
const { default: rules } = await import('../src/server-rules.js')

const DT = 1 / 60
const TDM = setupRow({ mode: 'tdm', map: 'atrium', size: 3, skill: 'easy', rules: matchRules({ mode: 'tdm', scoreLimit: 10, timeLimit: 60 }) })
const BREAKOUT = setupRow({ mode: 'elimination', map: 'bastion', size: 2, skill: 'easy', rules: matchRules({ mode: 'elimination' }) })

function makeRoom(players = ['p1', 'p2']) {
  const room = {
    state: {}, inputs: Object.fromEntries(players.map((id) => [id, {}])), players, data: {}, started: false, views: {}, events: [],
    slot: (id) => room.players.indexOf(id),
    event: (name, data) => room.events.push({ name, data }),
    privateView: (id) => (room.views[id] ??= {})
  }
  const say = (from, name, data) => rules.event(room, { name, data, from, isLeader: from === room.players[0] })
  const start = () => {
    room.started = true
    rules.start(room)
  }
  const run = (seconds) => {
    for (let i = 0; i < seconds / DT; i++) rules.update(room, DT)
  }
  return { room, say, start, run }
}
/** Play on until the results. */
function toResults({ room, run }) {
  for (let i = 0; i < 200 && room.state.m.ph !== 'results'; i++) run(1)
  assert.equal(room.state.m.ph, 'results')
}

test('the match starts with the setup the leader shared, and nobody else can change it', () => {
  const { room, say, start, run } = makeRoom()
  say('p1', 'setup', TDM)
  say('p2', 'setup', BREAKOUT)
  assert.deepEqual(room.state.su, TDM)
  start()
  run(0.1)
  assert.equal(room.state.m.map, 'atrium')
  assert.equal(room.state.m.md, 'tdm')
  assert.equal(Object.keys(room.state.p).length, 6) // two people and four bots
  say('p1', 'setup', BREAKOUT)
  assert.equal(room.state.su.map, 'atrium') // not once it has started
})

test('a match with no setup, or a senseless one, plays the default', () => {
  for (const row of [undefined, null, 7, { md: 'x', map: '__proto__', n: 1e9 }]) {
    const { room, say, start, run } = makeRoom()
    if (row !== undefined) say('p1', 'setup', row)
    start()
    run(0.1)
    assert.equal(room.state.m.md, 'elimination')
    assert.ok(Object.keys(room.state.p).length <= 8)
  }
})

test('both players’ shots count the same, whoever leads', () => {
  for (const shooter of ['p1', 'p2']) {
    const { room, say, start, run } = makeRoom()
    say('p1', 'setup', TDM)
    start()
    for (let i = 0; i < 20 && room.state.m.ph !== 'live'; i++) run(1)
    run(5) // past the spawn shields
    const target = shooter === 'p1' ? 'p2' : 'p1'
    room.data.sim.players.get(target).guardT = 0
    room.events.length = 0
    say(shooter, 'shot', { to: target, code: 'smg', dmg: 10 })
    const hit = room.events.find((e) => e.name === 'hit' && e.data.by === shooter && e.data.to === target)
    assert.ok(hit, `${shooter}'s shot landed`)
  }
})

test('a bot takes over when someone leaves', () => {
  const { room, start, run } = makeRoom()
  start()
  room.players = ['p2']
  rules.leave(room, 'p1')
  run(0.1)
  assert.equal(room.state.p.p1.b, 1)
  assert.ok(!room.state.p.p2.b)
})

test('only the leader rematches, only from the results, with the same setup or a new one', () => {
  const game = makeRoom()
  const { room, say, start, run } = game
  say('p1', 'setup', TDM)
  start()
  run(1)
  const first = room.data.sim
  say('p1', 'rematch', null)
  assert.equal(room.data.sim, first) // still playing
  toResults(game)
  say('p2', 'rematch', null)
  assert.equal(room.data.sim, first)
  say('p1', 'rematch', null)
  run(0.1)
  assert.notEqual(room.data.sim, first)
  assert.equal(room.state.m.map, 'atrium')
  assert.notEqual(room.state.m.ph, 'results')
  toResults(game)
  say('p1', 'rematch', BREAKOUT)
  run(0.1)
  assert.equal(room.state.m.map, 'bastion')
})

test('the rules the server runs import nothing from outside src/core', () => {
  const files = ['server-rules.js', ...readdirSync(new URL('../src/core/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `core/${f}`)]
  for (const file of files) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    for (const [, from] of source.matchAll(/^(?:import|export) .*?from '(.+?)'/gm)) {
      const ok = file.startsWith('core/') ? /^\.\/[\w-]+\.js$|^\.\.\/\.\.\/concept\/maps\/\w+\.json$/ : /^\.\/core\//
      assert.match(from, ok, `${file} imports ${from}`)
    }
  }
})
