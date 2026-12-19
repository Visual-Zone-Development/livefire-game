import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reloadPose, throwPose, beatsBetween, RELOAD_BEATS, THROW_RELEASE } from '../src/render/fpanim.js'
import { TUNING } from '../src/core/tuning.js'

const still = (p) => Math.abs(p.roll) + Math.abs(p.pitch) + Math.abs(p.drop) + Math.abs(p.side) + Math.abs(p.toMag) + p.handOff.reduce((s, v) => s + Math.abs(v), 0)

test('a reload starts and ends with the gun level and the hand on the fore-grip', () => {
  assert.ok(still(reloadPose(-1)) < 1e-9)
  assert.ok(still(reloadPose(0)) < 1e-9)
  assert.ok(still(reloadPose(1)) < 1e-9)
})

test('mid-reload the left hand is at the magazine, then pulls it down out of view', () => {
  assert.ok(reloadPose(0.29).toMag > 0.95)
  const pulled = reloadPose(0.48)
  assert.ok(pulled.toMag > 0.95)
  assert.ok(pulled.handOff[1] < -0.2, 'the hand drops well below the gun')
  assert.ok(reloadPose(0.48).roll > 0.5, 'the gun is tilted toward you')
})

test('the reload makes three sounds in order, each once', () => {
  const heard = []
  let prev = -1
  for (let r = 0; r <= 1.0001; r += 1 / 60) {
    heard.push(...beatsBetween(RELOAD_BEATS, prev, r))
    prev = r
  }
  assert.deepEqual(heard, ['magOut', 'magIn', 'chamber'])
})

test('the throw holds a grenade only until it lets go, and ends back on the gun', () => {
  // an overhand throw: still in the hand while it's drawn back by the ear, gone once the arm whips forward
  assert.equal(throwPose(0.05).holding, true)
  assert.equal(throwPose(0.2).holding, true)
  assert.equal(throwPose(0.3).holding, false)
  const end = throwPose(1)
  assert.equal(end.toHand, 0)
  assert.equal(end.drop, 0)
  assert.ok(throwPose(0.3).toHand > 0.95)
})

test('the hand lets go of the grenade at the moment the host throws it', () => {
  assert.equal(THROW_RELEASE, TUNING.grenade.windup / TUNING.grenade.throwTime)
  assert.equal(throwPose(THROW_RELEASE - 0.02).holding, true, 'still in the hand just before')
  assert.equal(throwPose(THROW_RELEASE + 0.02).holding, false, 'gone just after')
  assert.ok(TUNING.grenade.windup >= 0.15 && TUNING.grenade.windup <= 0.3, 'long enough to read, short enough to feel instant')
})

test('the gun stays up while you throw: only the left hand leaves it', () => {
  for (const n of [0.1, THROW_RELEASE, 0.5]) {
    const p = throwPose(n)
    assert.ok(p.drop <= 0.05 && p.pitch <= 0.12, `at ${n}: dips ${p.drop.toFixed(2)}, tips ${p.pitch.toFixed(2)}`)
  }
})

test('throwing fingers open through release and the wrist continues forward', () => {
  const before = throwPose(THROW_RELEASE - 0.02)
  const after = throwPose(THROW_RELEASE + 0.02)
  assert.ok(before.hand[2] < after.hand[2] && before.open < after.open)
  assert.equal(throwPose(1).open, 0)
})

test('clamber plants the open glove and brings it back to the grip', async () => {
  const { clamberPose } = await import('../src/render/fpanim.js')
  assert.equal(clamberPose(0).toHand, 0)
  assert.equal(clamberPose(0.4).open, 1)
  assert.ok(clamberPose(0.65).hand[1] < clamberPose(0.3).hand[1])
  assert.equal(clamberPose(1).toHand, 0)
})

test('reload vibration distinguishes seating from locking and yields to damage', async (t) => {
  const { reloadPulse } = await import('../src/match/camera.js')
  const { Controls } = await import('../src/controls.js')
  assert.equal(reloadPulse('magOut', 'smg'), null)
  const seat = reloadPulse('magIn', 'smg')
  const lock = reloadPulse('chamber', 'smg')
  assert.ok(seat[0] > lock[0] && seat[1] < lock[1])
  assert.ok(reloadPulse('magIn', 'hammer')[0] > reloadPulse('magIn', 'sidearm')[0])
  const pulses = []
  const vibrationActuator = { async playEffect(type, args) { pulses.push(args) } }
  navigator.getGamepads = () => [{ vibrationActuator }]
  t.after(() => { delete navigator.getGamepads })
  const pad = Object.assign(Object.create(Controls.prototype), { input: { mode: 'gamepad' }, settings: { data: {} } })
  pad.rumble(...seat, true)
  pad.rumble(0.6, 0.4, 90)
  pad.rumble(...lock, true)
  assert.deepEqual(pulses.map(p => p.strongMagnitude), [seat[0], 0.6])
})
