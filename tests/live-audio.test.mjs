import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LiveAudio, SESSION, openSession } from '../src/sound/live-audio.js'
import { AudioClock } from '../src/sound/keep-alive.js'

/** A stand-in for the kit's audio on its own context. starts: whether the browser lets it play. */
function session({ starts = true, volumes = { master: 0.8, sfx: 1 } } = {}) {
  const ctx = {
    state: 'suspended',
    currentTime: 0,
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    async close() { ctx.state = 'closed' }
  }
  const kit = {
    ctx, buses: {}, loads: 0, muted: false, played: [],
    unlock() {
      if (!starts) return new Promise(() => {}) // a browser waiting for a gesture never settles this
      ctx.state = 'running'
      ctx.currentTime = 0.01
      return Promise.resolve()
    },
    mute() { kit.muted = true },
    unmute() { kit.muted = false },
    volume: (bus) => volumes[bus],
    setVolume: (bus, v) => (volumes[bus] = v),
    play: (b) => kit.played.push(b),
    async load(url) { kit.loads++; return { url, duration: 1 } }
  }
  return kit
}

function live(...kits) {
  const hints = []
  let n = 0
  const audio = new LiveAudio({ open: (hint) => (hints.push(hint), kits[n++]) })
  return { audio, hints }
}

test('a restart moves to a new session with the largest buffer and closes the old one', async () => {
  const [a, b] = [session(), session()]
  const { audio, hints } = live(a, b)
  await audio.unlock()
  let rebuilt = null
  audio.onReplace(() => (rebuilt = audio.ctx))
  assert.equal(await audio.replace(), true)
  assert.equal(audio.ctx, b.ctx)
  assert.equal(rebuilt, b.ctx, 'listeners run once the new session is in place')
  assert.equal(a.ctx.state, 'closed')
  assert.deepEqual(hints, [SESSION.start.other, SESSION.replacement])
})

test('a session the browser refuses to start is dropped, and the old one keeps playing', async (t) => {
  const wait = SESSION.wait
  SESSION.wait = 0.1
  t.after(() => (SESSION.wait = wait))
  const [a, b] = [session(), session({ starts: false })]
  const { audio } = live(a, b)
  await audio.unlock()
  audio.onReplace(() => assert.fail('nothing was replaced'))
  assert.equal(await audio.replace(), false)
  assert.equal(audio.ctx, a.ctx)
  assert.equal(a.ctx.state, 'running')
  assert.equal(b.ctx.state, 'closed')
})

test('a refused session is given up on time even while frames are slow', async (t) => {
  const { wait, poll } = SESSION
  Object.assign(SESSION, { wait: 0.1, poll: 0.001 })
  const busy = setInterval(() => { const end = performance.now() + 40; while (performance.now() < end); }, 0)
  t.after(() => (clearInterval(busy), Object.assign(SESSION, { wait, poll })))
  const { audio } = live(session(), session({ starts: false }))
  const start = performance.now()
  assert.equal(await audio.replace(), false)
  assert.ok(performance.now() - start < 600, 'a hundred late polls would take four seconds')
})

test('decoded sounds, the volume and a mute carry over to the new session', async () => {
  const [a, b] = [session(), session()]
  const { audio } = live(a, b)
  const before = await audio.load('audio/sfx/boom.ogg')
  audio.mute()
  await audio.replace()
  assert.equal(await audio.load('audio/sfx/boom.ogg'), before)
  assert.equal(a.loads, 1)
  assert.equal(b.loads, 0)
  assert.equal(b.muted, true)
  audio.unmute()
  assert.equal(b.muted, false)
})

test('a sound file that failed to load is asked for again', async () => {
  const kit = session()
  let fail = true
  kit.load = async () => { if (fail) throw new Error('offline'); return 'sound' }
  const { audio } = live(kit)
  await assert.rejects(audio.load('x.ogg'))
  fail = false
  assert.equal(await audio.load('x.ogg'), 'sound')
})

test('the announcer and the mix play on the new session after a restart', async () => {
  const previous = globalThis.document
  globalThis.document = { hidden: false }
  try {
    const { Sound } = await import('../src/sound/sound.js')
    const [a, b] = [session(), session()]
    const { audio } = live(a, b)
    await audio.unlock()
    const sound = new Sound(audio, true)
    await new Promise((done) => setImmediate(done))
    a.ctx.currentTime = 500 // an old match: the first line leaves the queue busy until 501.25
    sound.announce('round-1')
    sound.tick(0)
    assert.equal(a.played.length, 1)
    assert.equal(await sound.clock.restart(audio, 1, true), true)
    assert.equal(sound.mixer.ctx, b.ctx)
    sound.announce('victory')
    sound.tick(2)
    assert.equal(b.played.length, 1, 'the old clock no longer holds the queue')
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})

test('Restart audio falls back to stopping and starting the session when no new one can start', async () => {
  const calls = []
  const ctx = { state: 'running', async suspend() { calls.push('suspend'); ctx.state = 'suspended' } }
  const audio = { ctx, async replace() { calls.push('replace'); return false }, async unlock() { calls.push('resume'); ctx.state = 'running' } }
  const clock = new AudioClock()
  assert.equal(await clock.restart(audio, 1, true), true)
  assert.deepEqual(calls, ['replace', 'suspend', 'resume'])
  calls.length = 0
  await clock.repair(audio, 5)
  assert.deepEqual(calls, ['suspend', 'resume'], 'too soon after the last new session')
  calls.length = 0
  await clock.repair(audio, 17)
  assert.equal(calls[0], 'replace', 'the game opens a new one by itself once it is due')
})

test('the latency hint reaches the browser and the global constructor is put back', () => {
  const previous = globalThis.AudioContext
  class Native { constructor(options) { this.options = options } }
  globalThis.AudioContext = Native
  try {
    const kit = openSession(() => ({ ctx: new globalThis.AudioContext() }), {}, 'playback')
    assert.equal(kit.ctx.options.latencyHint, 'playback')
    assert.equal(globalThis.AudioContext, Native)
    assert.throws(() => openSession(() => { throw new Error('no device') }, {}, 'playback'))
    assert.equal(globalThis.AudioContext, Native)
  } finally {
    if (previous === undefined) delete globalThis.AudioContext
    else globalThis.AudioContext = previous
  }
})

test('a device whose sound has failed before starts on the largest buffer', () => {
  const hints = []
  const open = (hint) => (hints.push(hint), session())
  new LiveAudio({ phone: true, open })
  new LiveAudio({ phone: true, safest: true, open })
  assert.deepEqual(hints, [SESSION.start.phone, SESSION.replacement])
})

/** Plays `seconds` of a match at 60 frames a second, losing `loss` of each second of sound. */
async function match(sound, stats, from, seconds, loss, playing = true) {
  for (let t = from; t < from + seconds; t += 1 / 60) {
    stats.underrunEvents++
    stats.underrunDuration += loss / 60
    sound.mixer.ctx.currentTime = t
    sound.tick(t, true, playing)
    await null
  }
}

test('sound lost after a healthy mix moves the match to a new session by itself', async () => {
  const previous = globalThis.document
  globalThis.document = { hidden: false }
  try {
    const { Sound } = await import('../src/sound/sound.js')
    const make = async () => {
      const [a, b] = [session(), session()]
      const stats = (a.ctx.playbackStats = { underrunEvents: 0, underrunDuration: 0 })
      const { audio } = live(a, b)
      await audio.unlock()
      return { a, b, stats, audio, sound: new Sound(audio, true) }
    }
    const bad = await make()
    await match(bad.sound, bad.stats, 100, 4, 0.2)
    await new Promise((done) => setTimeout(done, 20))
    assert.equal(bad.audio.ctx, bad.b.ctx)
    assert.equal(bad.sound.clock.lastIssue, 'Output gaps')
    assert.equal(bad.sound.clock.attempts, 1)

    const few = await make()
    await match(few.sound, few.stats, 100, 10, 0.02)
    assert.equal(few.audio.ctx, few.a.ctx, 'the odd gap is left alone')

    const menu = await make()
    await match(menu.sound, menu.stats, 100, 4, 0.2, false)
    assert.equal(menu.audio.ctx, menu.a.ctx, 'nothing is restarted outside play')
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})
