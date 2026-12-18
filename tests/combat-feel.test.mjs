import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WEAPONS } from '../src/core/tuning.js'
import { ImpactLean, ShieldWave, muzzleProfiles, discharge, sparkDirection } from '../src/render/combat-feel.js'

test('each gun has a flash that clears before its next round', () => {
  for (const [name, weapon] of Object.entries(WEAPONS)) {
    const profile = muzzleProfiles[name]
    assert.ok(profile.life > 0 && profile.life < (weapon.burstGap ?? weapon.fireGap))
    assert.ok(profile.width > 0 && profile.rgb.every(c => c >= 0 && c <= 1))
  }
})

test('a fresh strike moves the wave origin, and a break clears it', () => {
  const wave = new ShieldWave()
  const root = { x: 10, y: 2, z: -1 }
  wave.hit([10, 3, -0.75], root)
  wave.advance(0.1)
  assert.deepEqual(wave.offset, [0, 1, 0.25])
  assert.ok(wave.phase > 0 && wave.phase < 1)
  wave.hit([10.25, 3.5, -1], root)
  assert.deepEqual(wave.offset, [0.25, 1.5, 0])
  assert.equal(wave.phase, 0)
  wave.sync(33, 20, true)
  assert.equal(wave.mode, 1)
  wave.hit(null, root)
  assert.equal(wave.mode, 0)
})

test('one sweep per recharge, interrupted by damage and suppressed on respawn', () => {
  const wave = new ShieldWave()
  wave.sync(0, 1, true)
  wave.advance(0.35)
  wave.sync(1, 1, true)
  wave.sync(1, 2, true)
  assert.equal(wave.mode, 2)
  assert.ok(wave.phase > 0.4)
  wave.advance(0.4)
  wave.sync(2, 3, true)
  assert.equal(wave.mode, 0)
  wave.sync(3, 0, true)
  wave.sync(0, 1, true)
  assert.equal(wave.mode, 2)
  wave.sync(1, 0, true)
  assert.equal(wave.mode, 0)
  wave.sync(0, 70, false)
  assert.equal(wave.mode, 0)
})

test('predicted shots send the actual strike to the renderer and keep one marker per blast', async () => {
  const { MatchEvents } = await import('../src/match/events.js')
  const flashes = []
  const game = {
    world: { chestOf: () => [1, 1, 1], flashSoldier: (...args) => flashes.push(args) },
    match: { view: {} }, feedback: {}, sound: { play() {} }
  }
  const point = [1.2, 1.55, 0.8]
  new MatchEvents(game).yourHitNow('target', { marker: 'shield', flash: 'shield' }, { code: 'scattergun', n: 6, point })
  assert.deepEqual(flashes, [['target', 'shield', point]])
  assert.equal(game.feedback.hit.n, 6)
})

test('secondary bursts respect hit-stop, uneven frames and round resets', async () => {
  const { BurstTimeline } = await import('../src/render/combat-feel.js')
  const timeline = new BurstTimeline()
  const fired = []
  for (const delay of [0.045, 0.085, 0.24, 0.42]) timeline.after(delay, () => fired.push(delay))
  timeline.advance(0.04)
  timeline.advance(0)
  assert.deepEqual(fired, [])
  timeline.advance(0.045)
  assert.deepEqual(fired, [0.045, 0.085])
  timeline.advance(0.18)
  timeline.clear()
  timeline.advance(1)
  assert.deepEqual(fired, [0.045, 0.085, 0.24])
})

test('shoulder strikes push away from contact in the target frame, missing points stay centred', () => {
  const react = (point, yaw, kind = 'shield') => {
    const pose = new ImpactLean()
    pose.hit(kind, point, { x: 1, z: 2 }, yaw)
    pose.step(0.06)
    return pose
  }
  const right = react([1.3, 1.4, 2], 0)
  const left = react([1, 1.4, 2.3], Math.PI / 2)
  assert.ok(right.side < 0 && right.side === -left.side)
  const pop = react(null, 0, 'pop')
  assert.equal(pop.side, 0)
  assert.ok(pop.back > right.back && right.back > 0)
})

test('the chest settles after a burst and stays within the pose limits', () => {
  for (const fps of [20, 60, 144]) {
    const pose = new ImpactLean()
    for (let i = 0; i < fps; i++) {
      pose.hit('head', [5, 0, 0], { x: 0, z: 0 }, 0)
      pose.step(1 / fps)
      assert.ok(pose.back <= 0.11 && Math.abs(pose.side) <= 0.08)
    }
    for (let i = 0; i < fps; i++) pose.step(1 / fps)
    assert.deepEqual(pose, new ImpactLean())
  }
})

test('each ballistic gun ejects a case and uses translucent barrel smoke', () => {
  for (const [code, weapon] of Object.entries(WEAPONS)) {
    const spec = discharge[code]
    if (weapon.projectile) {
      assert.equal(spec, undefined)
      continue
    }
    assert.ok(spec.length > spec.diameter && spec.diameter > 0)
    assert.ok(spec.back > 0 && spec.smoke > 0 && spec.opacity > 0 && spec.opacity < 0.5)
  }
  assert.ok(discharge.smg.opacity < discharge.scattergun.opacity)
})

test('sparks skim in the direction of travel while clearing the surface', () => {
  const normal = [0, 1, 0]
  assert.deepEqual(sparkDirection(normal, [0, -1, 0]), normal)
  for (const sign of [-1, 1]) {
    const dir = sparkDirection(normal, [sign * 0.96, -0.28, 0])
    assert.ok(dir[0] * sign > dir[1] && dir[1] > 0)
    assert.ok(Math.abs(Math.hypot(...dir) - 1) < 1e-8)
  }
})
