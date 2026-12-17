import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gateFor, probeDevice, DeviceGate } from '../src/screens/device-gate.js'

const LIVEFIRE = ['gamepad', 'keyboard', 'mouse']
const phone = { inputs: LIVEFIRE, touchOnly: true, phone: true }

test('a PC, a Deck or a TV is never gated, whatever it has connected', () => {
  assert.equal(gateFor({ inputs: LIVEFIRE }), null)
  assert.equal(gateFor({ inputs: LIVEFIRE, portrait: true }), null)
})

test('a phone with no controller asks for one before the game takes input', () => {
  assert.equal(gateFor(phone), 'controller')
})

test('a phone held upright is asked to turn sideways first, controller or not', () => {
  assert.equal(gateFor({ ...phone, portrait: true }), 'turn')
  assert.equal(gateFor({ ...phone, portrait: true, pad: true }), 'turn')
})

test('a phone held sideways with a controller connected plays', () => {
  assert.equal(gateFor({ ...phone, pad: true }), null)
})

test('a keyboard or mouse used on a phone or tablet lets it play, for a game that lists them', () => {
  assert.equal(gateFor({ ...phone, keys: true }), null)
  assert.equal(gateFor({ ...phone, inputs: ['gamepad'], keys: true }), 'controller', 'a controller-only game still waits for a pad')
})

test('a tablet asks for a controller but never to turn: its screen is big enough either way up', () => {
  assert.equal(gateFor({ inputs: LIVEFIRE, touchOnly: true, phone: false, portrait: true }), 'controller')
})

test('a game that plays by touch is never asked for a controller', () => {
  assert.equal(gateFor({ ...phone, inputs: [...LIVEFIRE, 'touch'] }), null)
  assert.equal(gateFor({ ...phone, inputs: ['touch'], orientation: 'portrait', portrait: true }), null, 'an upright game stays upright')
})

test('a controller that disconnects brings the gate back', () => {
  assert.equal(gateFor({ ...phone, pad: true }), null)
  assert.equal(gateFor({ ...phone, pad: false }), 'controller')
})

const browser = ({ touch = 5, fine = false, hover = false, width = 390, height = 844, pushplay } = {}) => ({
  navigator: { maxTouchPoints: touch },
  matchMedia: (q) => ({ matches: q.includes('pointer: fine') ? fine : q.includes('hover') ? hover : false }),
  screen: { width, height },
  pushplay
})

test('the browser says what the device is: a phone, a tablet, or a computer with a mouse', () => {
  assert.deepEqual(probeDevice(browser()), { touchOnly: true, phone: true })
  assert.deepEqual(probeDevice(browser({ width: 820, height: 1180 })), { touchOnly: true, phone: false })
  assert.deepEqual(probeDevice(browser({ fine: true, hover: true, width: 1920, height: 1080 })), { touchOnly: false, phone: false }, 'a touchscreen laptop has a trackpad')
  assert.deepEqual(probeDevice(browser({ touch: 0, width: 1920, height: 1080 })), { touchOnly: false, phone: false })
})

test("the launcher's or the app's word on the device wins over the browser's", () => {
  assert.deepEqual(probeDevice(browser({ fine: true, pushplay: { device: { kind: 'phone' } } })), { touchOnly: true, phone: true })
  assert.deepEqual(probeDevice(browser({ pushplay: { device: { kind: 'tv', performance: 'low' } } })), { touchOnly: false, phone: false })
})

test('the gate follows the controller and the way the phone is held, frame by frame', () => {
  const pads = [{ connected: false }]
  const fit = { orientation: 'portrait' }
  const gate = new DeviceGate({ inputs: LIVEFIRE, input: { pads }, fit, env: browser() })
  gate.update()
  assert.equal(gate.need, 'turn')
  fit.orientation = 'landscape'
  gate.update()
  assert.equal(gate.need, 'controller')
  assert.ok(gate.blocking)
  pads[0].connected = true
  gate.update()
  assert.equal(gate.need, null)
  assert.ok(!gate.blocking)
})
