import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arsenal, drawTime } from '../src/core/weapons.js'
import { FEEL, WEAPONS } from '../src/core/tuning.js'
import { LocalPlayer } from '../src/match/local-player.js'
import { Recoil } from '../src/render/recoil.js'
import { reloadPose, reloadBeats, FP_CLIPS, sampleTrack } from '../src/render/fp-clips.js'

const rates = [30, 50, 60, 90, 120]

test('draw time gates both swaps and pickups to the first ready frame', () => {
  assert.ok(drawTime('sidearm') < drawTime('smg'))
  assert.ok(drawTime('smg') < drawTime('hammer'))
  for (const code of Object.keys(WEAPONS)) {
    for (const fps of rates) {
      const a = new Arsenal(code === 'smg' ? 'sidearm' : 'smg', code)
      a.tick(1 / fps, { swap: true })
      assert.equal(a.swapT, drawTime(code))
      const frames = Math.ceil(drawTime(code) * fps - 1e-9)
      for (let i = 1; i <= frames; i++) {
        assert.equal(a.tick(1 / fps, { trigger: true, triggerPressed: true }), i === frames ? 1 : 0, code)
      }
      a.take(code)
      assert.equal(a.swapT, drawTime(code))
    }
  }
})

test('rapid fire starts firmly, settles and repeats after a pause', () => {
  for (const code of ['smg', 'carbine', 'anvil']) {
    const r = new Recoil()
    r.fire(code, -1)
    const first = [...r.velocity]
    r.velocity.fill(0)
    r.fire(code, 0.067)
    assert.ok(r.velocity[3] < first[3])
    r.velocity.fill(0)
    r.fire(code, 0.18)
    assert.deepEqual(r.velocity, first)
    r.step(1 / 30, code)
    r.exchange()
    assert.ok(r.offset[0] > 0)
    assert.ok(r.offset.slice(2).every(x => x === 0))
    assert.ok(r.velocity.slice(2).every(x => x === 0))
  }
})

test('full SMG magazine stays bounded across frame rates and returns to rest', () => {
  for (const fps of rates) {
    const r = new Recoil()
    const a = new Arsenal('smg', 'sidearm')
    let age = -1, peak = 0
    for (let i = 0; i < fps * 4; i++) {
      if (a.tick(1 / fps, { trigger: i < fps * 3.2 })) {
        r.fire('smg', age)
        age = 0
      }
      age += 1 / fps
      r.step(1 / fps, 'smg')
      peak = Math.max(peak, r.offset[3])
      assert.ok(Math.abs(r.offset[1]) < 0.006 && r.offset[2] < 0.09)
    }
    assert.equal(r.round, 48)
    assert.ok(peak > 0.07 && peak < 0.15)
    assert.ok(r.offset.every(n => Math.abs(n) < 0.0001))
  }
})

test('zoom and reticle recovery are time based and reload clears the optic', () => {
  for (const fps of rates) {
    const p = new LocalPlayer({})
    p.arsenal = new Arsenal('sidearm', 'smg')
    p.zoomHeld = true
    p.bloom = 1
    for (let i = 0; i < fps / 10; i++) p.tick(1 / fps)
    assert.ok(Math.abs(p.adsT - (1 - Math.exp(-FEEL.zoomRate * 0.1))) < 1e-8)
    assert.ok(Math.abs(p.bloom - Math.exp(-0.6)) < 1e-8)
    p.arsenal.current.reloadT = 0.6
    assert.equal(p.zoom, 1)
    p.arsenal.current.reloadT = 0
    assert.equal(p.zoom, 2)
    p.arsenal.tick(1 / fps, { swap: true })
    assert.equal(p.zoom, 1)
  }
})

test('magazines seat forward and chambering brings the stock back at the sound beats', () => {
  for (const code of ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']) {
    const [, [, seat], [, lock]] = reloadBeats(code)
    const delta = r => reloadPose(r, code).push - sampleTrack(FP_CLIPS[code].reload.gun.push, r)
    const peak = 0.03 / WEAPONS[code].reload
    assert.ok(delta(seat + peak) > 0 && delta(lock + peak) < 0)
    assert.equal(delta(1), 0)
  }
})

test('a late tap fires once as the sidearm comes up or reloads, without shortening either timer', () => {
  for (const fps of rates) {
    for (const draw of [true, false]) {
      for (const early of [true, false]) {
        const dt = 1 / fps
        const a = new Arsenal('smg', 'sidearm')
        a.tick(dt, { swap: true })
        if (!draw) {
          a.swapT = 0
          a.current.mag = 0
          a.tick(dt, { reload: true })
        }
        const duration = draw ? drawTime('sidearm') : WEAPONS.sidearm.reload
        const readyFrame = Math.ceil(duration * fps - 1e-9)
        const tap = readyFrame - Math.round((early ? 0.18 : 0.06) * fps)
        for (let i = 1; i <= readyFrame + fps / 2; i++) {
          const shots = a.tick(dt, { triggerPressed: i === tap })
          assert.equal(shots, !early && i === readyFrame ? 1 : 0, JSON.stringify({ fps, draw, early, i }))
        }
      }
    }
  }
})

test('a long frame crossing the draw deadline preserves the exact trigger window', () => {
  const dt = 1 / 30
  for (const remaining of [0.121, 0.12, 0.117]) {
    const a = new Arsenal('sidearm')
    a.swapT = remaining + dt
    assert.equal(a.tick(dt, { triggerPressed: true }), 0)
    for (let i = 0; i < 3; i++) assert.equal(a.tick(dt), 0)
    assert.equal(a.tick(dt), remaining <= 0.12 ? 1 : 0)
    assert.equal(a.tick(0.2), 0)
  }
})

test('holstering clears a late tap and a held automatic fires on the first frame after reload', () => {
  const a = new Arsenal('sidearm', 'smg')
  const dt = 1 / 30
  a.current.reloadT = dt * 2
  a.current.mag = 1
  assert.equal(a.tick(dt, { triggerPressed: true }), 0)
  assert.equal(a.tick(dt, { swap: true }), 0)
  assert.equal(a.holstered.queued, false)
  a.swapT = 0
  a.current.mag = 0
  a.current.reloadT = dt * 2
  assert.equal(a.tick(dt, { trigger: true }), 0)
  assert.equal(a.tick(dt, { trigger: true }), 1)
  assert.equal(a.current.mag, WEAPONS.smg.mag - 1)
})

test('aiming a sidearm releases a latched sprint and footsteps keep pace with the arms', () => {
  const steps = []
  const held = new Set()
  const input = { mode: 'gamepad', x: 0, y: -1, aimX: 0, aimY: 0, pressed: () => false, held: k => held.has(k) }
  const player = new LocalPlayer({
    input, settings: { data: { sprintToggle: true, aimAssist: false } }, feedback: {},
    match: { mine: { x: 0, y: 0, z: 0, yw: 0, al: 1, sh: 70 }, view: { m: { rn: 1, ph: 'live', t: 100 } },
      session: { setInput() {} }, map: { collides: () => false, surfaceUnder: () => 0 } },
    controls: { takeMouse: () => [0, 0], takePing: () => false, takeSwap: () => false },
    sound: { play(name) { if (name === 'step') steps.push(player.steps) } }
  })
  player.update(1 / 60)
  player.arsenal = new Arsenal('sidearm', 'smg')
  player.sprintOn = true
  for (let i = 0; i < 20; i++) player.update(1 / 30)
  assert.ok(player.body.sprinting)
  held.add('lt')
  player.update(1 / 30)
  assert.equal(player.zoom, 2)
  assert.equal(player.body.sprinting, false)
  held.clear()
  for (let i = 0; i < 25; i++) player.update(1 / 30)
  assert.equal(player.sprintOn, false)
  assert.ok(steps.length > 5)
  steps.forEach((phase, i) => assert.ok(phase >= i && phase < i + 0.15))
})

/** Holds the trigger (or not) for so many seconds and returns the gun in hand. */
function hold(a, seconds, trigger, fps = 60) {
  for (let i = 0; i < Math.round(seconds * fps); i++) a.tick(1 / fps, { trigger, triggerPressed: trigger && i === 0 })
  return a.current
}

test('the Anvil opens wide, tightens over a second of fire and loosens when you let go, at any frame rate', () => {
  const { spread, settle } = WEAPONS.anvil
  for (const fps of rates) {
    const a = new Arsenal('anvil', 'smg')
    assert.equal(a.current.spreadNow(), spread, 'wide on the first round')
    const half = hold(a, settle.time / 2, true, fps).spreadNow()
    assert.ok(Math.abs(half - (spread + settle.to) / 2) < 0.003, `half way at ${fps} fps: ${half}`)
    assert.ok(Math.abs(hold(a, settle.time, true, fps).spreadNow() - settle.to) < 1e-9, 'and no tighter than its best')
    assert.ok(Math.abs(hold(a, settle.rest + 0.3, false, fps).spreadNow() - spread) < 1e-9, 'wide again soon after')
  }
})

test('putting the Anvil away loses what it had settled', () => {
  const a = new Arsenal('anvil', 'smg')
  hold(a, 2, true)
  a.tick(1 / 60, { swap: true })
  hold(a, 1, false)
  a.tick(1 / 60, { swap: true })
  assert.equal(a.current.code, 'anvil')
  assert.equal(a.current.spreadNow(), WEAPONS.anvil.spread)
})

test('no other gun settles, slows you, or changes spread but by zooming', () => {
  for (const [code, d] of Object.entries(WEAPONS)) {
    if (code === 'anvil') continue
    const w = hold(new Arsenal(code, code === 'smg' ? 'sidearm' : 'smg'), 0.5, true)
    assert.equal(w.pace, 1, code)
    assert.equal(w.spreadNow(true), d.spread, code)
    assert.equal(w.spreadNow(false), d.pellets ? d.spread : d.hipSpread ?? d.spread, code)
  }
})

test('firing the Anvil slows your walk without flickering between rounds, and only while it fires', () => {
  const a = new Arsenal('anvil', 'smg')
  assert.equal(a.current.pace, 1)
  a.tick(1 / 60, { trigger: true })
  for (let i = 0; i < 60; i++) {
    a.tick(1 / 60, { trigger: true })
    assert.equal(a.current.pace, WEAPONS.anvil.fireWalk, `frame ${i}`)
  }
  assert.equal(hold(a, 0.4, false).pace, 1)
})
