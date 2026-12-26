import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LocalPlayer } from '../src/match/local-player.js'
import { Arsenal } from '../src/core/weapons.js'

const DT = 1 / 60
/** Your soldier on an endless floor. press / release work the buttons; run(s) plays on for s seconds. */
function setup(data = {}, { mode = 'keyboard', guns = ['sidearm', 'longshot'] } = {}) {
  const held = new Set(), fresh = new Set()
  const input = { mode, x: 0, y: 0, aimX: 0, aimY: 0, held: (k) => held.has(k), pressed: (k) => fresh.has(k), pointer: {} }
  const mine = { x: 0, y: 0, z: 0, yw: 0, al: 1, sh: 70 }
  const m = { rn: 1, ph: 'live', t: 100 }
  const controls = { zoom: false, fire: false, takeMouse: () => [0, 0], takePing: () => false, takeSwap: () => false, rumble() {} }
  const player = new LocalPlayer({
    input, controls, settings: { data: { aimAssist: false, sprintToggle: true, ...data } }, feedback: {},
    match: { mine, view: { m }, session: { setInput() {}, event() {} }, map: { collides: () => false, surfaceUnder: () => 0 } },
    sound: { play() {} }
  })
  const frame = () => { player.update(DT); fresh.clear() }
  const run = (s) => { for (let i = 0; i < Math.round(s / DT); i++) frame() }
  const press = (k) => { held.add(k); fresh.add(k); frame() }
  const release = (k) => { held.delete(k); frame() }
  const tap = (k) => { press(k); release(k) }
  frame()
  player.arsenal = new Arsenal(...guns)
  return { player, input, controls, mine, m, run, press, release, tap }
}

test('crouch, zoom and keyboard sprint are held unless you choose Toggle', () => {
  const g = setup()
  g.press('b'); g.press('lt')
  assert.ok(g.player.body.crouch && g.player.zoom === 2)
  g.release('b'); g.release('lt')
  assert.ok(!g.player.body.crouch && g.player.zoom === 1)
  g.input.y = -1
  g.press('ls')
  assert.ok(g.player.body.sprinting)
  g.release('ls')
  assert.ok(!g.player.body.sprinting)
})

test('crouch on Toggle: a press crouches, the next stands up', () => {
  const g = setup({ crouchToggle: true })
  g.tap('b'); g.run(0.5)
  assert.ok(g.player.body.crouch)
  g.tap('b')
  assert.ok(!g.player.body.crouch)
})

test('crouch on Toggle: jumping or sprinting stands you up', () => {
  const g = setup({ crouchToggle: true })
  g.tap('b'); g.tap('a'); g.run(1.5)
  assert.ok(g.player.body.ground && !g.player.body.crouch, 'landed standing')
  g.tap('b')
  g.input.y = -1
  g.press('ls'); g.run(0.2)
  assert.ok(g.player.body.sprinting)
})

test('crouch on Toggle: a slide ends on your feet, not crouched', () => {
  const g = setup({ crouchToggle: true })
  g.input.y = -1
  g.press('ls'); g.run(1)
  g.tap('b')
  assert.ok(g.player.body.slideT > 0, 'sliding')
  g.release('ls'); g.run(2)
  assert.ok(!g.player.body.low)
})

test('zoom on Toggle works from a trigger, a key or the right mouse button', () => {
  const g = setup({ zoomToggle: true })
  g.tap('lt'); g.run(0.5)
  assert.equal(g.player.zoom, 2)
  g.tap('lt')
  assert.equal(g.player.zoom, 1)
  g.controls.zoom = true; g.run(0.1); g.controls.zoom = false; g.run(0.5)
  assert.equal(g.player.zoom, 2)
})

test('zoom on Toggle: a hit knocks you out, and the next press zooms again', () => {
  const g = setup({ zoomToggle: true })
  g.tap('lt')
  g.player.wasHit(); g.run(0.1)
  assert.equal(g.player.zoom, 1)
  g.tap('lt')
  assert.equal(g.player.zoom, 2)
})

test('zoom on Toggle: two quick presses are the Longshot\'s second level, then a press lets go', () => {
  const g = setup({ zoomToggle: true }, { guns: ['longshot', 'smg'] })
  g.tap('lt')
  assert.equal(g.player.zoom, 5)
  g.tap('lt'); g.run(1)
  assert.equal(g.player.zoom, 10)
  g.tap('lt'); g.run(1)
  assert.equal(g.player.zoom, 1)
  g.tap('lt'); g.run(1)
  assert.equal(g.player.zoom, 5)
  g.tap('lt')
  assert.equal(g.player.zoom, 1, 'a later press lets go')
})

test('zoom on Toggle: sprinting or swapping guns lets go of it', () => {
  const g = setup({ zoomToggle: true })
  g.tap('lt')
  g.input.y = -1
  g.press('ls'); g.run(0.2)
  assert.ok(g.player.zoom === 1 && g.player.body.sprinting)
  g.release('ls'); g.tap('lt')
  assert.equal(g.player.zoom, 2)
  g.tap('y'); g.run(2)
  assert.equal(g.player.zoom, 1)
})

test('keyboard sprint on Toggle: a press runs until you stop', () => {
  const g = setup({ keySprintToggle: true })
  g.input.y = -1
  g.tap('ls'); g.run(1)
  assert.ok(g.player.body.sprinting)
  g.input.y = 0; g.run(0.2); g.input.y = -1; g.run(0.2)
  assert.ok(!g.player.body.sprinting)
})

test('the keyboard and controller sprint choices are their own', () => {
  const g = setup({ keySprintToggle: true, sprintToggle: false }, { mode: 'gamepad' })
  g.input.y = -1
  g.tap('ls'); g.run(0.2)
  assert.ok(!g.player.body.sprinting)
})

test('a toggle clears when you die, respawn or a round starts', () => {
  const on = (g) => { g.tap('b'); g.tap('lt'); assert.ok(g.player.body.crouch && g.player.zoom === 2) }
  const off = (g, why) => { g.run(0.2); assert.ok(!g.player.body.crouch && g.player.zoom === 1, why) }
  const data = { crouchToggle: true, zoomToggle: true }
  let g = setup(data)
  on(g); g.mine.al = 0; g.run(0.2); g.mine.al = 1; off(g, 'after a death')
  g = setup(data)
  on(g); g.m.ph = 'pre'; g.m.rn = 2; g.run(0.2); g.m.ph = 'live'; g.player.arsenal = new Arsenal('sidearm', 'smg'); off(g, 'a new round')
  g = setup(data)
  g.player.game.sound = { play() {} }
  on(g); g.player.respawnAt({ x: 0, y: 0, z: 0, yw: 0, lf: 2 }); g.player.arsenal = new Arsenal('sidearm', 'smg'); off(g, 'a respawn')
})
