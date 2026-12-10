import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aimLayers, layerName, AIM_POSES } from '../src/render/aim-pose.js'
import { TUNING } from '../src/core/tuning.js'
import { GAIT, BLADE } from '../src/render/locomotion.js'

const on = (w) => Object.entries(w).filter(([, v]) => v > 0).map(([k]) => k).sort()
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)

test('a soldier aiming level and square to their legs has no aim layer on', () => {
  assert.deepEqual(on(aimLayers({ pitch: 0, turn: 0 })), [])
})

test('aiming up lays on the up pose and aiming down the down pose, never both', () => {
  assert.deepEqual(on(aimLayers({ pitch: 0.5, hold: 'rifle' })), ['aim_rifle_up'])
  assert.deepEqual(on(aimLayers({ pitch: -0.5, hold: 'rifle' })), ['aim_rifle_down'])
})

test('turning the chest right lays on the right pose and left the left pose', () => {
  assert.deepEqual(on(aimLayers({ turn: 0.7, hold: 'rifle' })), ['aim_rifle_right'])
  assert.deepEqual(on(aimLayers({ turn: -0.7, hold: 'rifle' })), ['aim_rifle_left'])
})

test('pitch and turn are laid on together, each on its own layer', () => {
  assert.deepEqual(on(aimLayers({ pitch: 0.4, turn: -0.9, hold: 'pistol' })), ['aim_pistol_left', 'aim_pistol_up'])
})

test("a layer's weight is the share of its pose's angle that is wanted, so the aim comes out exact", () => {
  for (const pitch of [0.1, 0.6, 1.2]) near(aimLayers({ pitch })[layerName('rifle', 'up')] * AIM_POSES.pitch, pitch)
  for (const turn of [0.2, 0.6, 1.66, 2.2]) near(aimLayers({ turn })[layerName('rifle', 'right')] * AIM_POSES.yaw, turn)
  near(aimLayers({ pitch: -0.8 })[layerName('rifle', 'down')] * AIM_POSES.pitch, 0.8)
  near(aimLayers({ turn: -1.1 })[layerName('rifle', 'left')] * AIM_POSES.yaw, 1.1)
})

test('a pose is never laid on past its full weight', () => {
  const w = aimLayers({ pitch: 9, turn: -9 })
  assert.equal(w.aim_rifle_up, 1)
  assert.equal(w.aim_rifle_left, 1)
})

test('only the poses for the gun in hand are on: a long gun or a pistol', () => {
  assert.ok(on(aimLayers({ pitch: 0.5, turn: 0.5, hold: 'pistol' })).every((n) => n.startsWith('aim_pistol_')))
  assert.ok(on(aimLayers({ pitch: 0.5, turn: 0.5, hold: 'rifle' })).every((n) => n.startsWith('aim_rifle_')))
})

test('the dead and the limp aim at nothing', () => {
  assert.deepEqual(on(aimLayers({ pitch: 1, turn: 1, on: false })), [])
})

test('every layer has a weight every frame, so one that is no longer wanted is taken off', () => {
  const names = AIM_POSES.holds.flatMap((h) => AIM_POSES.ways.map((w) => layerName(h, w))).sort()
  assert.deepEqual(Object.keys(aimLayers()).sort(), names)
  assert.deepEqual(Object.keys(aimLayers({ on: false })).sort(), names)
})

test('the poses reach as far as a soldier can aim and turn', () => {
  assert.ok(AIM_POSES.pitch >= TUNING.look.pitchLimit, 'the look limit is within the up and down poses')
  assert.ok(AIM_POSES.yaw >= GAIT.maxTwist + BLADE, 'the twist limit and the blade are within the left and right poses')
})

test('soldier_actions.glb has every aim pose the game lays on (re-run tools/blender/actions.py)', () => {
  const glb = readFileSync(new URL('../assets/models/soldier_actions.glb', import.meta.url))
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString())
  const clips = new Set(json.animations.map((a) => a.name))
  for (const name of Object.keys(aimLayers())) assert.ok(clips.has(name), `${name} is in the file`)
})
