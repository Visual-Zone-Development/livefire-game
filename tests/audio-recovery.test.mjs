import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shouldUnmute, shouldResume } from '../src/sound/keep-alive.js'
import { VoiceBudget, SOUND_LIMITS } from '../src/sound/voices.js'

test('a pause that lands after the resume (a quick alt-tab) is undone once the page is back in focus', () => {
  // the kit muted the master after its resume had already run: visible, focused, not paused by the launcher
  assert.equal(shouldUnmute({ muted: true, hidden: false, focused: true, launcherPaused: false }), true)
})

test('the sound stays muted while the game really is away: hidden, unfocused or paused by the launcher', () => {
  assert.equal(shouldUnmute({ muted: true, hidden: true, focused: false, launcherPaused: false }), false)
  assert.equal(shouldUnmute({ muted: true, hidden: false, focused: false, launcherPaused: false }), false)
  assert.equal(shouldUnmute({ muted: true, hidden: false, focused: true, launcherPaused: true }), false)
  assert.equal(shouldUnmute({ muted: false, hidden: false, focused: true, launcherPaused: false }), false)
})

test('a suspended or interrupted context is asked to resume again, but not every frame', () => {
  for (const state of ['suspended', 'interrupted']) {
    assert.equal(shouldResume({ state, hidden: false, now: 10, lastTry: 0 }), true)
    assert.equal(shouldResume({ state, hidden: false, now: 10, lastTry: 9.5 }), false, 'within a second of the last try')
    assert.equal(shouldResume({ state, hidden: true, now: 10, lastTry: 0 }), false, 'not while the page is hidden')
  }
  assert.equal(shouldResume({ state: 'running', hidden: false, now: 10, lastTry: 0 }), false)
  assert.equal(shouldResume({ state: 'closed', hidden: false, now: 10, lastTry: 0 }), false)
})

test('at most 32 far sounds play at once; a sound close by always plays', () => {
  const v = new VoiceBudget()
  for (let i = 0; i < SOUND_LIMITS.voices; i++) assert.ok(v.take(0, 30) > 0)
  assert.equal(v.take(0, 30), -1, 'a far sound over the cap is dropped')
  assert.ok(v.take(0, 2) > 0, 'a sound right next to you still plays')
})

test('a voice frees its slot when its last layer ends, without any callback', () => {
  const v = new VoiceBudget(2)
  const a = v.take(0, 30)
  v.take(0, 30)
  v.hold(a, 1.5) // a long tail
  assert.equal(v.take(0.1, 30), -1, 'both still play')
  assert.equal(v.live(0.1), 2, 'the short one is still inside its minimum hold')
  assert.equal(v.live(1), 1, 'the short one has ended; the long tail still holds its slot')
  assert.ok(v.take(1, 30) > 0)
  assert.equal(v.live(2), 0, 'every voice ends on its own')
})

test('a frozen phone audio clock drops stale cues, retries at a limited rate and recovers on progress', async () => {
  const { Sound } = await import('../src/sound/sound.js')
  const previous = globalThis.document
  globalThis.document = { hidden: false }
  try {
    let restarts = 0, wakes = 0
    const ctx = {
      state: 'running', currentTime: 1,
      createGain: () => ({ connect() {} }),
      async suspend() { restarts++ }
    }
    const sound = new Sound({ ctx, buses: {}, load: async () => null, unlock() { wakes++ } }, true)
    sound.tick(0)
    sound.tick(0.1)
    assert.equal(sound.blocked, false)
    sound.tick(0.3)
    assert.equal(sound.blocked, true)
    assert.equal(restarts, 0)
    sound.tick(1.1)
    await Promise.resolve()
    await Promise.resolve()
    sound.tick(3)
    assert.equal(restarts, 1)
    sound.tick(14)
    await Promise.resolve()
    assert.equal(restarts, 2)
    assert.equal(wakes, 2)
    ctx.currentTime += 0.1
    sound.tick(15)
    assert.equal(sound.blocked, false)
    sound.tick(17, false)
    sound.tick(23, true)
    assert.equal(restarts, 2)
    ctx.state = 'suspended'
    sound.tick(26)
    assert.equal(sound.blocked, true)
    assert.equal(restarts, 2)
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})

test('a stopped device clock with an advancing render clock recovers without suppressing cues', async () => {
  const { AudioClock } = await import('../src/sound/keep-alive.js')
  const clock = new AudioClock()
  let output = 0, attempts = 0
  const audio = { ctx: { state: 'running', getOutputTimestamp: () => ({ contextTime: output }),
    suspend() { attempts++; throw new Error('device busy') } } }
  const tick = t => {
    audio.ctx.currentTime = t
    clock.tick(audio, t, true)
    assert.equal(clock.stalled, false)
  }
  tick(1)
  tick(5)
  output = 1
  tick(5.5)
  output = 2
  tick(6)
  tick(7)
  assert.equal(attempts, 0)
  tick(7.6)
  tick(9)
  assert.equal(attempts, 1)
  output = 9
  tick(19)
  assert.equal(attempts, 1)
})

test('a constant output timestamp never interrupts a healthy render clock', async () => {
  const { AudioClock } = await import('../src/sound/keep-alive.js')
  const clock = new AudioClock()
  const ctx = { state: 'running', getOutputTimestamp: () => ({ contextTime: 1 }), suspend() {} }
  for (let t = 1; t <= 30; t += 0.25) {
    ctx.currentTime = t
    clock.tick({ ctx }, t, true)
  }
  assert.equal(clock.attempts, 0)
  assert.equal(clock.stalled, false)
})

test('a second freeze on desktop retries promptly, without overlapping pending resets', async () => {
  const { Sound } = await import('../src/sound/sound.js')
  let finish
  const ctx = {
    state: 'running', currentTime: 1, createGain: () => ({ connect() {} }),
    suspend: () => new Promise(resolve => { finish = resolve })
  }
  const sound = new Sound({ ctx, buses: {}, load: async () => null, unlock() {} })
  sound.tick(0)
  sound.tick(0.6)
  assert.equal(sound.clock.attempts, 1)
  sound.tick(3)
  assert.equal(sound.clock.attempts, 1)
  finish()
  await new Promise(resolve => setImmediate(resolve))
  ctx.currentTime++
  sound.tick(3.1)
  assert.equal(sound.blocked, false)
  sound.tick(3.7)
  assert.equal(sound.clock.attempts, 2)
  finish()
})

test('pause shows requests and actual mix signal independently even when both clocks run', async () => {
  const { AudioDiagnostics } = await import('../src/sound/diagnostics.js')
  let level = 0.25
  const ctx = { state: 'running', createAnalyser: () => ({ getFloatTimeDomainData(data) { data.fill(level) } }) }
  const audio = { ctx, buses: { master: { gain: { value: 1 } }, sfx: { gain: { value: 0.8 } } } }
  const monitor = new AudioDiagnostics(ctx, { connect() {} })
  monitor.tick(1)
  level = 0
  monitor.request = 4
  monitor.tick(4)
  const snapshot = Object.fromEntries(monitor.snapshot(4.5, audio, { attempts: 0 }, false))
  level = 1
  monitor.tick(5)
  assert.equal(snapshot.Playback, 'running')
  assert.equal(snapshot['Master / effects'], '100% / 80%')
  assert.equal(snapshot['Sound requested'], '0.5s ago')
  assert.equal(snapshot['Mix signal'], '3.5s ago')
  assert.equal(snapshot['Last engine issue'], 'None detected')
})

test('manual audio restart resumes a stopped context directly and leaves a closed one alone', async () => {
  const { AudioClock } = await import('../src/sound/keep-alive.js')
  const clock = new AudioClock()
  const ctx = { state: 'suspended' }
  const audio = { ctx, unlock() { ctx.state = 'running' } }
  assert.equal(await clock.restart(audio), true)
  ctx.state = 'closed'
  assert.equal(await clock.restart(audio), false)
  assert.equal(clock.attempts, 1)
})

test('only sustained silent local fire triggers repair, with a cooldown and mute protection', async () => {
  const { AudioDiagnostics } = await import('../src/sound/diagnostics.js')
  let level = 0
  const ctx = { createAnalyser: () => ({ getFloatTimeDomainData(data) { data.fill(level) } }) }
  const monitor = new AudioDiagnostics(ctx, { connect() {} })
  const fire = (start, enabled) => {
    let repairs = 0
    for (let i = 0; i < 15; i++) {
      const t = start + i * 0.11
      monitor.shot(t)
      if (monitor.tick(t, enabled)) repairs++
    }
    return repairs
  }
  assert.equal(fire(1, false), 0)
  level = 0.2
  assert.equal(fire(3, true), 0)
  level = 0
  assert.equal(fire(5, true), 1)
  assert.equal(fire(7, true), 0)
  monitor.shot(20)
  assert.ok(!monitor.tick(20.6, true))
})

test('crossfire leaves room for close opponents and non-gun cues even at point blank range', () => {
  const budget = new VoiceBudget()
  for (let i = 0; i < 20; i++) assert.ok(budget.takeGun(1, 16) > 0)
  assert.equal(budget.takeGun(1, 16), -1)
  for (let i = 0; i < 6; i++) assert.ok(budget.takeGun(1, 2) > 0)
  assert.equal(budget.takeGun(1, 0), -1)
  for (let i = 0; i < 6; i++) assert.ok(budget.take(1, 20) > 0)
  assert.equal(budget.live(1), 32)
  assert.ok(budget.takeGun(2, 16) > 0)
})

test('output gaps appear even with a running audio clock and exclude earlier sessions', async () => {
  const { AudioDiagnostics } = await import('../src/sound/diagnostics.js')
  const stats = { underrunEvents: 5, underrunDuration: 1 }
  const ctx = { state: 'running', playbackStats: stats }
  const monitor = new AudioDiagnostics(ctx)
  const bus = { gain: { value: 1 } }
  const audio = { ctx, buses: { master: bus, sfx: bus } }
  const gaps = () => Object.fromEntries(monitor.snapshot(5, audio, { attempts: 0 }, false))['Output gaps']
  monitor.tick(1, true)
  stats.underrunEvents += 3
  stats.underrunDuration += 0.03
  assert.equal(gaps(), '3 / 30 ms')
  monitor.tick(2, false)
  monitor.tick(3, true)
  assert.equal(gaps(), '0 / 0 ms')
  delete ctx.playbackStats
  assert.equal(gaps(), 'Unavailable')
})
