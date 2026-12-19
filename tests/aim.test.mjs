import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from './helpers.mjs'
import { stickLook, aimAssist, zoomLookScale, padLookRates, stickShape, lookYScale, PAD_DEFAULTS } from '../src/core/aim.js'
import { AIM, TUNING, WEAPONS, WEAPON_CODES } from '../src/core/tuning.js'
import { assistRange, magnetAngle, reticleRange } from '../src/core/weapons.js'

// On Bastion's open ground south of the Core deck, past the cover block at x -8.75..-7.25
const eye = [-6.5, 1.62, -6]
const ahead = { x: 3.5, y: 0, z: -6 } // 10 m straight ahead along +x
const YAW_X = Math.PI / 2

test('the stick does nothing inside the dead zone and is curved beyond it', () => {
  const s = {}
  assert.deepEqual(stickLook(s, 0.05, 0.03, 1 / 60), { x: 0, y: 0 }) // inside the 7% dead zone
  const half = stickLook({}, 0.5, 0, 1 / 60).x
  const full = stickLook({}, 1, 0, 1 / 60).x
  assert.ok(half > 0 && half < 0.5 * full, `half deflection is gentle (${half.toFixed(3)})`)
  assert.ok(Math.abs(full - 1) < 1e-9, 'full deflection is full speed at first')
})

test('holding the stick fully over speeds up the turn after a moment', () => {
  const s = {}
  let x = 0
  for (let i = 0; i < 60; i++) x = stickLook(s, 1, 0, 1 / 60).x
  assert.ok(x > 1 + AIM.accelBoost * 0.9, `accelerated to ${x.toFixed(2)}`)
})

test('friction slows aiming only while the crosshair is over a target', () => {
  const map = loadMap('bastion')
  const on = aimAssist({ mode: 'gamepad', eye, yaw: YAW_X, pitch: -0.046, targets: [ahead], map })
  assert.equal(on.friction, AIM.friction)
  const off = aimAssist({ mode: 'gamepad', eye, yaw: YAW_X + 0.5, pitch: 0, targets: [ahead], map })
  assert.equal(off.friction, 1)
})

test('aim assist never applies to a mouse or keyboard, or when switched off', () => {
  const map = loadMap('bastion')
  for (const mode of ['mouse', 'keyboard']) assert.equal(aimAssist({ mode, eye, yaw: YAW_X, pitch: 0, targets: [ahead], map }).friction, 1)
  assert.equal(aimAssist({ mode: 'gamepad', enabled: false, eye, yaw: YAW_X, pitch: 0, targets: [ahead], map }).friction, 1)
})

test('magnetism pulls toward a nearby target while moving, never through walls or past range', () => {
  const map = loadMap('bastion')
  const near = aimAssist({ mode: 'gamepad', eye, yaw: YAW_X + 0.08, pitch: -0.046, targets: [ahead], map, moving: true })
  assert.ok(near.pull[0] < 0, 'pulls the yaw back toward the target')
  const still = aimAssist({ mode: 'gamepad', eye, yaw: YAW_X + 0.08, pitch: -0.046, targets: [ahead], map, moving: false })
  assert.deepEqual(still.pull, [0, 0], 'no pull when nothing moves')
  // Behind the 2.4 m cover block at x -8.75..-7.25, z -7.75..-4.25
  const hidden = aimAssist({ mode: 'gamepad', eye: [-11, 1.62, -7], yaw: YAW_X, pitch: 0, targets: [{ x: -5, y: 0, z: -7 }], map, moving: true })
  assert.equal(hidden.target, null, 'no assist through cover')
  const far = aimAssist({ mode: 'gamepad', eye, yaw: YAW_X, pitch: 0, targets: [{ x: 20, y: 0, z: -6 }], map: null, code: 'smg', moving: true })
  assert.equal(far.target, null, 'no assist past the SMG range')
})

test('the Longshot gets no aim assist unscoped, and a stronger, steadier one through the scope', () => {
  const map = loadMap('bastion')
  const at = { mode: 'gamepad', eye, yaw: YAW_X, pitch: -0.046, targets: [ahead], map, code: 'longshot' }
  assert.equal(aimAssist(at).friction, 1, 'unscoped: no friction')
  assert.deepEqual(aimAssist({ ...at, moving: true }).pull, [0, 0], 'unscoped: no pull')
  const scoped = aimAssist({ ...at, zoomed: true })
  assert.equal(scoped.friction, AIM.scoped.longshot.friction, 'scoped: its own friction')
  assert.ok(scoped.friction < AIM.friction, 'which slows the stick more than the other guns get')
  // a little off the body, where the other guns' friction has let go, the scope still slows the stick
  const size = Math.atan(AIM.targetRadius / 10) // how big the target looks at 10 m
  const off = { ...at, yaw: YAW_X + size * (AIM.frictionScale + AIM.scoped.longshot.frictionScale) / 2 }
  assert.equal(aimAssist({ ...off, code: 'carbine' }).friction, 1, 'the Carbine: nothing this far off')
  assert.ok(aimAssist({ ...off, zoomed: true }).friction < 1, 'the scoped Longshot: still slowed')
  // and it pulls only when nearly on, gently, so it never drags the scope across the map
  assert.ok(AIM.scoped.longshot.magnetCone < AIM.magnetCone && AIM.scoped.longshot.magnetRate < AIM.magnetRate)
  assert.equal(aimAssist({ ...at, code: 'carbine', zoomed: true }).friction, AIM.friction, 'other guns zoomed: the usual assist')
})

test('the stick turns slower through a scope, and slower still through the Longshot\'s', () => {
  assert.equal(zoomLookScale('smg', 1), 1, 'no zoom, no change')
  const carbine = zoomLookScale('carbine', 2)
  assert.ok(Math.abs(carbine - 2 ** -AIM.zoomPower) < 1e-9)
  for (const zoom of [5, 10]) {
    const k = zoomLookScale('longshot', zoom)
    assert.ok(k < zoom ** -AIM.zoomPower, 'slower than the plain rule')
    assert.ok(k > 1 / zoom, 'but not so slow that a full stick can\'t follow a runner')
  }
})

test('aim assist leaves your height on a body alone: a head-high aim is not dragged to the chest', async () => {
  const { hitboxes } = await import('../src/core/weapons.js')
  const { TUNING } = await import('../src/core/tuning.js')
  const flat = Math.hypot(ahead.x - eye[0], ahead.z - eye[2])
  const pitchTo = (y) => Math.atan2(y - eye[1], flat)
  const head = pitchTo(hitboxes(ahead).head[1])
  const chest = pitchTo(ahead.y + TUNING.body.chest)
  const at = (pitch) => aimAssist({ mode: 'gamepad', eye, yaw: YAW_X + 0.05, pitch, targets: [ahead], map: null, moving: true })
  for (const [pitch, where] of [[head, 'the head'], [chest, 'the chest'], [(head + chest) / 2, 'the neck']]) {
    const a = at(pitch)
    assert.ok(a.pull[0] < 0, `beside ${where}: pulled sideways onto the body`)
    assert.ok(Math.abs(a.pull[1]) < 1e-9, `beside ${where}: no pull up or down`)
  }
  assert.ok(at(head + 0.03).pull[1] < 0, 'above the head: eased down onto it')
  assert.ok(at(pitchTo(ahead.y + 0.3)).pull[1] > 0, 'at the shins: eased up to the body')
  assert.equal(aimAssist({ mode: 'gamepad', eye, yaw: YAW_X, pitch: head, targets: [ahead], map: null }).friction, AIM.friction, 'on the head: the crosshair still sticks')
})

test('every gun has its own aim-assist range, and nothing reaches past it', () => {
  for (const code of WEAPON_CODES) assert.ok(code in AIM.range, `${WEAPONS[code].name} has an AIM.range entry`)
  for (const code of WEAPON_CODES) {
    const range = AIM.range[code]
    if (!(range > 0)) continue
    const zoomed = !!WEAPONS[code].scopedAssist
    // a target straight ahead, on the crosshair, just inside and just outside the gun's range
    const target = (d) => ({ x: eye[0] + d, y: 0, z: eye[2] })
    const at = (d) => aimAssist({ mode: 'gamepad', eye, yaw: YAW_X, pitch: 0, targets: [target(d)], map: null, code, zoomed })
    assert.ok(at(range - 1).target, `${code}: assisted at ${range - 1} m`)
    assert.equal(at(range + 1).target, null, `${code}: nothing at ${range + 1} m`)
  }
  assert.equal(assistRange('lance'), 0, 'a gun with no entry gets no assist (not a default range)')
})

test('the Hammer gets no aim assist or magnetism at all: you lead its rockets', () => {
  const at = { mode: 'gamepad', eye, yaw: YAW_X, pitch: -0.046, targets: [ahead], map: null, code: 'hammer', moving: true }
  for (const zoomed of [false, true]) {
    const a = aimAssist({ ...at, zoomed })
    assert.equal(a.friction, 1)
    assert.deepEqual(a.pull, [0, 0])
    assert.equal(assistRange('hammer', zoomed), 0)
  }
})

test('the Longshot unscoped has no assist range and no bullet magnetism; scoped it has both', () => {
  assert.equal(assistRange('longshot', false), 0)
  assert.equal(magnetAngle('longshot', false), 0)
  assert.equal(assistRange('longshot', true), AIM.range.longshot)
  assert.ok(magnetAngle('longshot', true) > 0)
})

test('controller look speeds: across and up-and-down are set apart, and the defaults turn as before', () => {
  const base = padLookRates({}, 'smg', 1)
  assert.equal(base.yaw, TUNING.look.lookSpeed, 'speed 5 across is the tuned speed')
  assert.equal(base.pitch, TUNING.look.lookSpeed * TUNING.look.pitchShare, 'and up and down its share of it')
  const fastAcross = padLookRates({ padLook: 10 }, 'smg', 1)
  assert.equal(fastAcross.yaw, base.yaw * 2)
  assert.equal(fastAcross.pitch, base.pitch, 'the across setting leaves up and down alone')
  const slowUp = padLookRates({ padLookY: 1 }, 'smg', 1)
  assert.equal(slowUp.yaw, base.yaw, 'and the other way round')
  assert.equal(slowUp.pitch, base.pitch / 5)
})

test('the zoomed look speed changes the stick only while zoomed', () => {
  const plain = padLookRates({}, 'carbine', 2)
  assert.ok(Math.abs(plain.yaw - TUNING.look.lookSpeed * zoomLookScale('carbine', 2)) < 1e-9, 'speed 5 zoomed: the scope\'s own slow-down')
  const quick = padLookRates({ padZoomLook: 10 }, 'carbine', 2)
  assert.ok(Math.abs(quick.yaw - plain.yaw * 2) < 1e-9, 'speed 10 zoomed turns twice as fast through the sight')
  assert.equal(padLookRates({ padZoomLook: 10 }, 'carbine', 1).yaw, TUNING.look.lookSpeed, 'and does nothing unzoomed')
})

test('look acceleration can be switched off or made stronger, and the dead zone follows its setting', () => {
  const held = (data) => {
    const s = {}
    const shape = stickShape(data)
    let x = 0
    for (let i = 0; i < 60; i++) x = stickLook(s, 1, 0, 1 / 60, shape).x
    return x
  }
  assert.ok(Math.abs(held({ padAccel: 'off' }) - 1) < 1e-9, 'Off: a held stick never speeds up')
  assert.ok(Math.abs(held({}) - (1 + AIM.accelBoost)) < 1e-9, 'Normal (the default) is the tuned boost')
  assert.ok(held({ padAccel: 'high' }) > held({ padAccel: 'normal' }) && held({ padAccel: 'low' }) < held({ padAccel: 'normal' }))
  assert.equal(PAD_DEFAULTS.padAccel, 'normal')
  const wide = stickShape({ deadzone: 20 })
  assert.deepEqual(stickLook({}, 0.15, 0, 1 / 60, wide), { x: 0, y: 0 }, 'a 20% dead zone swallows 15%')
  assert.ok(stickLook({}, 0.15, 0, 1 / 60, stickShape({})).x > 0, 'the default 7% does not')
})

test('the reticle turns red only within the gun\'s aim-assist range, as in Halo', () => {
  for (const code of WEAPON_CODES) if (AIM.range[code] > 0) assert.equal(reticleRange(code), AIM.range[code], code)
  assert.equal(reticleRange('longshot'), AIM.range.longshot, 'the Longshot: its scoped range, scoped or not')
  assert.ok(reticleRange('hammer') > 0, 'the Hammer has no assist but still turns red within reach')
  assert.equal(reticleRange('lance'), 0, 'a gun with no entry: never red')
})

test('no gun\'s aim assist reaches across a whole map: the Sidearm\'s stops well short', () => {
  // owner, 2026-12-09: "I can use the sidearm across most maps"; the smallest maps are 40 m across
  assert.ok(AIM.range.sidearm <= 30, `Sidearm ${AIM.range.sidearm} m`)
  for (const code of WEAPON_CODES) if (code !== 'longshot') assert.ok(AIM.range[code] <= 40, `${code}: ${AIM.range[code]} m`)
})

test("the mouse and keys' up and down speed keeps today's feel at 5 and scales from there", () => {
  assert.equal(lookYScale({}), 1, 'unset: the mouse 1:1, the keys at their pitch share')
  assert.equal(lookYScale({ lookY: 5 }), 1)
  assert.equal(lookYScale({ lookY: 10 }), 2)
  assert.equal(lookYScale({ lookY: 1 }), 0.2)
})

test('a full turn tolerates small stick fluctuations but reversing starts fresh', () => {
  const state = {}
  for (let i = 0; i < 60; i++) stickLook(state, 1, 0, 1 / 60)
  const dip = stickLook(state, 0.95, 0, 1 / 60)
  assert.ok(dip.x > stickLook({}, 0.95, 0, 1 / 60).x)
  assert.ok(stickLook(state, 1, 0, 1 / 60).x > 1.1)
  assert.equal(stickLook(state, -1, 0, 1 / 60).x, -1)
  assert.deepEqual(stickLook(state, 0, 0, 1 / 60, { ...AIM, deadzone: 0 }), { x: 0, y: 0 })
})

test('a sustained stick turn covers the same angle with irregular frame times', () => {
  function turn(steps) {
    const state = {}
    let angle = 0
    for (const dt of steps) angle += stickLook(state, 1, 0, dt).x * dt
    return angle
  }
  const expected = 1 + AIM.accelBoost * (1 - AIM.accelDelay - AIM.accelTime / 2)
  for (const fps of [30, 50, 60, 90, 120]) {
    assert.ok(Math.abs(turn(Array(fps).fill(1 / fps)) - expected) < 1e-9)
  }
  assert.ok(Math.abs(turn(Array(20).fill([0.012, 0.038]).flat()) - expected) < 1e-9)
})

test('friction eases back to full speed at the edge of a target', () => {
  const edge = Math.atan(AIM.targetRadius / 10) * AIM.frictionScale
  const sample = k => aimAssist({ mode: 'gamepad', eye, yaw: YAW_X + edge * k, pitch: 0, targets: [ahead] }).friction
  assert.equal(sample(0.5), AIM.friction)
  assert.ok(sample(0.8) > AIM.friction && sample(0.8) < sample(0.95))
  assert.ok(sample(0.999) > 0.999)
  assert.equal(sample(1.01), 1)
})
