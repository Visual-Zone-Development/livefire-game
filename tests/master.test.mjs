import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guardOutput, MASTER } from '../src/sound/master.js'

/** Just enough of an AudioContext to see what is wired to what. */
function fakeAudio() {
  const param = (value = 0) => ({ value })
  const node = (kind, params = {}) => {
    const n = { kind, to: [], ...params }
    n.connect = (dest) => (n.to.push(dest), dest)
    n.disconnect = () => (n.to = [])
    return n
  }
  const destination = node('destination')
  const ctx = {
    destination,
    createBiquadFilter: () => node('biquad', { type: 'lowpass', frequency: param(350), Q: param(1) }),
    createDynamicsCompressor: () => node('compressor', { threshold: param(-24), knee: param(30), ratio: param(12), attack: param(0.003), release: param(0.25) }),
    createGain: () => node('gain', { gain: param(1) })
  }
  const master = node('gain', { gain: param(1) })
  master.connect(destination)
  return { ctx, buses: { master } }
}

/** The chain of nodes from one node to the speakers. */
function path(from) {
  const chain = []
  for (let n = from; n; n = n.to[0]) {
    assert.ok(n.to.length <= 1, `${n.kind} feeds more than one node`)
    chain.push(n)
  }
  return chain
}

test('the master volume reaches the speakers only through the sub cut and the limiter', () => {
  const audio = fakeAudio()
  guardOutput(audio)
  const [master, highpass, limiter, trim, speakers] = path(audio.buses.master)
  assert.equal(master, audio.buses.master)
  assert.equal(highpass.type, 'highpass')
  assert.equal(highpass.frequency.value, MASTER.highpass)
  assert.equal(limiter.kind, 'compressor')
  assert.equal(limiter.threshold.value, MASTER.threshold)
  assert.equal(limiter.ratio.value, MASTER.ratio)
  assert.equal(trim.gain.value, MASTER.trim)
  assert.equal(speakers, audio.ctx.destination)
})

test('the limiter stays clear of the speakers’ full scale and leaves normal levels alone', () => {
  assert.ok(MASTER.threshold <= -1, 'the ceiling is at least 1 dB under full scale')
  assert.ok(MASTER.ratio >= 20 && MASTER.attack <= 0.002, 'a limiter, not a gentle compressor')
  // The compressor's own make-up gain, (1 / its level at full scale) ^ 0.6, times the trim, is unity.
  const atFullScale = MASTER.threshold + (0 - MASTER.threshold) / MASTER.ratio
  const makeup = (1 / 10 ** (atFullScale / 20)) ** 0.6
  assert.ok(Math.abs(makeup * MASTER.trim - 1) < 1e-9)
})

test('without Web Audio there is nothing to guard', () => {
  assert.equal(guardOutput({ ctx: null, buses: {} }), null)
})
