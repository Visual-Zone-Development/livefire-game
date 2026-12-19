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
  for (const code of ['smg', 'carbine']) {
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
