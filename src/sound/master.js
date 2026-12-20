// The last stage before the speakers (SOUND.md, Loudness): a cut of the deep sub no small speaker can
// play, then a fast limiter, so the whole game stays under full scale however much goes off at once.
//
// Without it, a close grenade over gunfire peaked at 1.1 to 1.5 times full scale, heavy with 20 to 60 Hz
// (each shot's sub and the blast's drop). Handhelds and laptops protect their speakers from that by
// clamping all of the sound for a while, which plays as the sound going muffled, then cutting out, and
// coming back on its own a little later.
//
//   guardOutput(audio)     once, after createAudio (Sound does it): master → highpass → limiter → trim → speakers
//
// The kit's master gain (its volume slider and its mute) still comes first, so both work as before.

export const MASTER = {
  highpass: 30, // Hz: under this goes (a 2-pole Butterworth: Web Audio's Q is in dB here, -3 dB is 0.707)
  highpassQ: -3,
  threshold: -2, // dBFS: it only acts on the loudest moments (blasts, the Hammer), not on a normal mix
  knee: 0,
  ratio: 20,
  attack: 0.001, // s (the compressor also looks 6 ms ahead, so the front of a blast is caught)
  release: 0.12, // s: back to full level quickly, so nothing after a blast sounds ducked
  // A Web Audio compressor adds its own make-up gain: (1 / its level at full scale) ^ 0.6. Taking it
  // back off keeps everything under the threshold at exactly the level it had without the limiter.
  get trim() {
    const atFullScale = this.threshold - this.threshold / this.ratio // dB, with a hard knee
    return 10 ** ((0.6 * atFullScale) / 20)
  }
}

/** Put the high-pass and the limiter between the kit's master bus and the speakers. Returns the nodes. */
export function guardOutput(audio) {
  const ctx = audio.ctx
  const master = audio.buses?.master
  if (!ctx || !master || !ctx.createDynamicsCompressor) return null
  const highpass = ctx.createBiquadFilter()
  highpass.type = 'highpass'
  highpass.frequency.value = MASTER.highpass
  highpass.Q.value = MASTER.highpassQ
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = MASTER.threshold
  limiter.knee.value = MASTER.knee
  limiter.ratio.value = MASTER.ratio
  limiter.attack.value = MASTER.attack
  limiter.release.value = MASTER.release
  const trim = ctx.createGain()
  trim.gain.value = MASTER.trim
  master.disconnect()
  master.connect(highpass).connect(limiter).connect(trim).connect(ctx.destination)
  return { highpass, limiter, trim }
}
