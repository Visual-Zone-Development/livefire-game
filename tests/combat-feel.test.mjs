import { MatchEvents } from '../src/match/events.js'
import { Feedback } from '../src/match/feedback.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TUNING, WEAPONS } from '../src/core/tuning.js'
import { breakProgress, ImpactLean, ShieldWave, muzzleProfiles, discharge, shieldDirection, sparkDirection } from '../src/render/combat-feel.js'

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
  const flashes = [], impacts = []
  const game = {
    world: { chestOf: () => [1, 1, 1], flashSoldier: (...args) => flashes.push(args), impact: (...args) => impacts.push(args) },
    match: { view: {} }, feedback: {}, sound: { play() {} }
  }
  const point = [1.2, 1.55, 0.8]
  const dir = [0, 0, 1]
  new MatchEvents(game).yourHitNow('target', { marker: 'shield', flash: 'shield' }, { code: 'scattergun', n: 6, point, dir, remaining: 12 })
  assert.deepEqual(flashes, [['target', 'shield', point, 12, dir]])
  assert.deepEqual(impacts, [[point, 'shield', shieldDirection(point, [1, 1, 1]), dir]])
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

test('opposite shoulder hits twist the torso in opposite directions and send sparks outward', () => {
  const root = { x: 3, y: 0, z: 1 }, chest = [3, 1.2, 1]
  for (const side of [-1, 0, 1]) {
    const pose = new ImpactLean()
    const point = [3 + 0.25 * side, 1.45, 1.1]
    const spray = shieldDirection(point, chest)
    assert.equal(Math.sign(spray[0]), side)
    assert.ok(Math.abs(Math.hypot(...spray) - 1) < 1e-9)
    for (let i = 0; i < 10; i++) {
      pose.hit('pop', point, root, 0, [0, 0, -1])
      pose.step(1 / 30)
      assert.equal(Math.sign(pose.turn), side)
      assert.ok(Math.abs(pose.turn) <= 0.095)
    }
    pose.step(1)
    assert.deepEqual(pose, new ImpactLean())
  }
  assert.equal(shieldDirection(chest, chest), null)
  assert.equal(shieldDirection(null, chest), null)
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

function firefight() {
  const world = { chestOf: () => null, flashSoldier() {}, setEffectsTime() {} }
  const feedback = new Feedback(world)
  const game = {
    world, feedback, time: 0, player: { fovPunch: 0 }, controls: { rumble() {} },
    match: { session: true, myId: 'me', view: {} }, sound: { play() {} }
  }
  const events = new MatchEvents(game)
  return {
    feedback,
    shoot(sh) {
      const guess = feedback.predict.shot('target', { sh }, 10, { code: 'smg', now: game.time })
      events.yourHitNow('target', guess, { code: 'smg' })
    },
    confirm(data) {
      events.handle({ name: 'hit', data: { by: 'me', to: 'target', code: 'smg', ...data } })
    },
    advance(dt) {
      game.time += dt
      feedback.tick(dt)
    }
  }
}

test('automatic fire keeps break shards through health ticks without replaying the confirmed break', () => {
  const { feedback, shoot, confirm, advance } = firefight()
  shoot(5)
  advance(0.08)
  shoot(0)
  confirm({ broke: true })
  assert.equal(feedback.hit.kind, 'health')
  assert.equal(feedback.hitTail.kind, 'pop')
  assert.equal(feedback.hitTail.age, 0.08)
  advance(0.2)
  assert.equal(feedback.hit, null)
  assert.ok(feedback.hitTail.t > 0)
  advance(0.23)
  assert.equal(feedback.hitTail, null)
})

test('a delayed kill starts a fresh ring and it survives a new hit until reset', () => {
  const { feedback, shoot, confirm, advance } = firefight()
  shoot(0)
  advance(0.15)
  confirm({ kill: true, head: true })
  assert.equal(feedback.hit.age, 0)
  advance(0.08)
  shoot(0)
  assert.equal(feedback.hitTail.kind, 'kill')
  assert.equal(feedback.hitTail.head, true)
  assert.equal(feedback.hit.kind, 'health')
  feedback.reset()
  assert.equal(feedback.hitTail, null)
})

test('a break holds a bright silhouette across frames before the shell opens and clears', () => {
  const phase = seconds => breakProgress(seconds / TUNING.hitFeel.shell.popTime)
  assert.ok(phase(0) > 0 && phase(0) < 0.01)
  assert.equal(phase(2 / 30), phase(0))
  assert.ok(phase(0.16) > 0.3 && phase(0.16) < 0.5)
  assert.equal(phase(0.28), 1)
  assert.equal(phase(0.4), 1)
})

test('distant shield impacts gain contrast and stay below the peak break brightness', async () => {
  const { shieldImpact } = await import('../src/render/combat-feel.js')
  const floor = TUNING.hitFeel.shell.hitMin
  assert.equal(shieldImpact(1, 2, floor), floor)
  assert.ok(shieldImpact(1, 28, floor) > floor)
  assert.ok(shieldImpact(1, 100, floor) < shieldImpact(0.3, 28, floor))
  assert.equal(shieldImpact(0, 100, floor), 1)
})

test('personal kill notifications follow the medal chain and time out independently of the feed', async () => {
  const { Tally } = await import('../src/core/medals.js')
  const feedback = new Feedback({})
  const game = { feedback, tally: new Tally(), time: 0, match: { myId: 'me', session: true, view: {} } }
  const events = new MatchEvents(game)
  const kill = (by, to) => events.handle({ name: 'kill', data: { by, to, code: 'smg' } })
  kill('a', 'b')
  assert.equal(feedback.elimination, null)
  for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) {
    game.time += 1
    kill('me', id)
    assert.equal(feedback.elimination.chain, i + 1)
  }
  feedback.tick(1.4)
  assert.equal(feedback.elimination, null)
  assert.ok(feedback.feed.length > 0)
  kill('me', 'me')
  assert.equal(feedback.elimination, null)
})

test('automatic hits sustain the arm wave while the visor follows the newest hit', async () => {
  const { armEnergy } = await import('../src/render/first-person-feel.js')
  const world = { compactCombat: true, chestOf: () => null }
  const feedback = new Feedback(world)
  const events = new MatchEvents({
    world, feedback, player: { wasHit() {}, body: { x: 0, z: 0, yaw: 0 } },
    match: { myId: 'me', session: true, view: { p: { a: { x: 5, z: 0 }, b: { x: -5, z: 0 } } } },
    sound: { play() {} }, controls: { rumble() {} }
  })
  for (let i = 0; i < 12; i++) {
    events.handle({ name: 'hit', data: { by: i % 2 ? 'b' : 'a', to: 'me', hp: 0 } })
    assert.equal(feedback.fb.shield.angle, (i % 2 ? -1 : 1) * Math.PI / 2)
    if (i >= 4) {
      assert.ok(armEnergy(feedback.fb, true) > 0.5)
      assert.ok(armEnergy(feedback.fb, false) > 0.5)
    }
    feedback.tick(0.05)
  }
  feedback.tick(0.36)
  assert.equal(armEnergy(feedback.fb, true), 0)
  assert.equal(armEnergy(feedback.fb, false), 0)
})

test('a strike rotates with its wearer and a later armour hit leaves the fracture in place', () => {
  const wave = new ShieldWave()
  const root = { x: 4, y: 2, z: -1 }
  const point = [4.25, 3.5, -1]
  const out = []
  wave.hit(point, root, 0)
  wave.writeOrigin(out, { x: 7, y: 0, z: 3 }, Math.PI / 2, false)
  assert.deepEqual(out, [7, 1.5, 2.75])
  wave.breakAt(point, root, 0)
  wave.hit(null, root)
  wave.writeOrigin(out, { x: 7, y: 0, z: 3 }, Math.PI / 2, true)
  assert.deepEqual(out, [7, 1.5, 2.75])
})

test('a local break produces one directional flinch and one discharge through confirmation', () => {
  const point = [1.2, 1.45, 1], chest = [1, 1, 1]
  const bursts = [], flashes = []
  const world = {
    flashSoldier: (...args) => flashes.push(args), shieldPop: (...args) => bursts.push(args),
    chestOf: () => chest, setEffectsTime() {}
  }
  const feedback = new Feedback(world)
  const events = new MatchEvents({
    feedback, world, time: 0, match: { session: true, myId: 'me', view: {} },
    player: { fovPunch: 0 }, controls: { rumble() {} }, sound: { play() {} }
  })
  const guess = feedback.predict.shot('enemy', { sh: 4 }, 8, { code: 'carbine' })
  events.yourHitNow('enemy', guess, { code: 'carbine', point, dir: [0, 0, 1] })
  events.handle({ name: 'hit', data: { by: 'me', to: 'enemy', code: 'carbine', broke: true } })
  assert.deepEqual(flashes, [['enemy', 'pop', point, undefined, [0, 0, 1]]])
  assert.deepEqual(bursts, [[chest, point]])
})

test('exposed helmet and body hits use different debris and marker shapes', () => {
  const impacts = []
  const game = {
    world: { chestOf: () => null, flashSoldier() {}, impact: (p, kind) => impacts.push(kind) },
    match: { view: {} }, feedback: {}, sound: { play() {} }
  }
  const events = new MatchEvents(game)
  for (const flash of ['health', 'head']) {
    events.yourHitNow('target', { marker: 'health', flash }, { code: 'smg', point: [0, 1, 2], dir: [0, 0, 1] })
    assert.equal(game.feedback.hit.head, flash === 'head')
  }
  assert.deepEqual(impacts, ['flesh', 'head'])
})

test('low armour hits move the chest less and only head hits kick the helmet', () => {
  const hit = (kind, y) => {
    const pose = new ImpactLean()
    pose.hit(kind, [0, y + 3, 0], { x: 0, y: 3, z: 0 }, 0)
    pose.step(0.05)
    return pose
  }
  assert.ok(hit('health', 0.3).back < hit('health', 1.4).back)
  assert.equal(hit('shield', 1.7).helmet, 0)
  assert.ok(hit('head', 1.7).helmet > 0)
})

test('a simultaneous grenade triple plays one local multikill cue', async () => {
  const { Tally } = await import('../src/core/medals.js')
  const feedback = new Feedback({})
  const calls = []
  const sound = { play: (name, args) => calls.push([name, args]) }
  const match = { myId: 'me', session: true, view: { p: { c: { n: 'Sage', x: 1, y: 0, z: 0 } } } }
  const events = new MatchEvents({ feedback, sound, match, tally: new Tally(), time: 2 })
  for (const to of ['a', 'b', 'c']) events.handle({ name: 'kill', data: { by: 'me', to, code: 'frag' } })
  assert.equal(feedback.elimination.medal, 'triple')
  assert.equal(feedback.elimination.victim, 'Sage')
  feedback.tick(0.016, sound)
  feedback.tick(0.016, sound)
  assert.deepEqual(calls.filter(([name]) => name === 'multiKill'), [['multiKill', { chain: 3 }]])
})

test('torso recoil follows the shot through turns and recovers from a rear hit', () => {
  function strike(dir, yaw = 0) {
    const pose = new ImpactLean()
    pose.hit('pop', null, { x: 0, y: 0, z: 0 }, yaw, dir)
    pose.step(0.055)
    return pose
  }
  const front = strike([0, 0, -1])
  const rear = strike([0, 0, 1])
  const flank = strike([0, 0, -1], Math.PI / 2)
  assert.ok(front.back > 0 && rear.back === -front.back)
  assert.ok(flank.side > 0 && Math.abs(flank.back) < 1e-9)
  for (let i = 0; i < 60; i++) rear.step(1 / 60)
  assert.deepEqual(rear, new ImpactLean())
})
