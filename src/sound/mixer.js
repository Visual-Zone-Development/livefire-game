// The building blocks every sound is made of, on the Web Audio context the kit's audio.js owns:
// recorded samples, filtered noise bursts and tones, 3D placement (HRTF), the gun bus and the duck.
//
//   const m = new Mixer(audio, sampleIds)
//   const o = m.out(pos, { bus, max })     where a sound goes: a 3D panner at pos, or straight to a bus
//   m.sample(id, o, { gain, rate, delay, lowpass })   a recorded sample (nothing until it has loaded)
//   m.burst(o, { … }) / m.osc(o, { … })    filtered noise / a tone, with a quick envelope
//   const h = m.loop(pos, { … })           a looping hum that follows something (a rocket): h.move(pos), h.stop()
//
// Positioned sounds share a voice budget (voices.js, SOUND.md's 32 at once): when it's full, a far
// sound's out() returns null and its layers play nothing. Your own sounds and the UI always play.

import { enclosure, obstruction, reflections } from './acoustics.js'
import { VoiceBudget, SOUND_LIMITS } from './voices.js'

/** A value varied a little (±amt), so repeated sounds don't sound identical. */
export const jitter = (v, amt = 0.03) => v * (1 + (Math.random() * 2 - 1) * amt)

export class Mixer {
  #noise = null
  #gunBus = null
  #world
  #duckFilter = null
  #room = null
  #probe = null
  #blastBus = null

  listen(ear, map) {
    this.ear = ear
    if (this.phone) {
      this.map = map
      return
    }
    const last = this.#probe
    if (last && map === this.map && (this.ctx.currentTime - last.t < 0.1 ||
        Math.hypot(ear[0] - last.ear[0], ear[1] - last.ear[1], ear[2] - last.ear[2]) < 0.45)) return
    this.map = map
    this.#probe = { ear, t: this.ctx.currentTime, amount: enclosure(map, ear) }
    this.#room?.set(this.#probe.amount)
  }

  #send(bus) {
    if (this.phone) return // avoid building and running two stereo convolvers during combat
    if (!this.#room) {
      this.#room = reflections(this.ctx, this.#world)
      this.#room.set(this.#probe?.amount ?? 0)
    }
    bus.connect(this.#room.send)
  }

  #blasts() {
    if (!this.#blastBus) {
      this.#blastBus = this.ctx.createGain()
      this.#blastBus.gain.value = 0.88
      this.#blastBus.connect(this.#world)
      this.#send(this.#blastBus)
    }
    return this.#blastBus
  }

  constructor(audio, sampleIds, phone = false) {
    this.phone = phone
    this.audio = audio
    this.ctx = audio.ctx
    this.#world = this.ctx.createGain()
    // Set up the path once. A shield hit must never disconnect the world mix.
    if (phone) this.#world.connect(audio.buses.sfx)
    else {
      this.#duckFilter = this.ctx.createBiquadFilter()
      this.#duckFilter.type = 'lowpass'
      this.#duckFilter.frequency.value = Math.min(20000, this.ctx.sampleRate / 2)
      this.#world.connect(this.#duckFilter).connect(audio.buses.sfx)
    }
    this.samples = {}
    this.lastStep = -1 // the footstep take played last, so the next is another (events.js)
    this.farAt = -Infinity // when the last distant gunshot started (events.js farTail)
    this.whizAt = -Infinity // when the last near-miss whiz started (events.js whiz)
    this.ricochet = false // the last round on a shield whined off it, so the next one doesn't (events.js)
    this.voices = new VoiceBudget()
    this.ear = [0, 0, 0] // where you hear from (Sound.listen), for the budget and the panner's cost
    // Sampled one-shots (cut from the Sonniss GDC 2024 bundle, see incoming/MANIFEST.md): one that
    // isn't loaded yet just doesn't play.
    for (const id of sampleIds) audio.load(`audio/sfx/${id}.ogg`).then((b) => (this.samples[id] = b)).catch(() => {})
  }

  has(id) {
    return !!this.samples[id]
  }

  sample(id, o, { gain = 1, rate = 1, delay = 0, lowpass = 0 } = {}) {
    const b = this.samples[id]
    if (!b || !o) return
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = b
    src.playbackRate.value = rate
    const g = ctx.createGain()
    g.gain.value = gain
    if (lowpass) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = lowpass
      src.connect(f).connect(g).connect(o)
    } else src.connect(g).connect(o)
    src.start(ctx.currentTime + delay)
    this.#hold(o, ctx.currentTime + delay + b.duration / rate)
  }

  /** Where a sound goes: an HRTF panner at a position, or straight to the bus (your own sounds, UI). */
  out(pos, { bus = 'sfx', max = 80, lift = 0, spatial = false } = {}) {
    let dest = this.#world
    if (bus === 'gun') dest = this.#guns()
    else if (bus === 'blast') dest = this.#blasts()
    else if (bus !== 'sfx') dest = this.audio.buses[bus] ?? this.audio.buses.sfx
    if (!pos) return dest
    const dist = Math.hypot(pos[0] - this.ear[0], pos[1] - this.ear[1], pos[2] - this.ear[2])
    const voice = this.voices.take(this.ctx.currentTime, dist)
    if (voice < 0) return null
    const p = this.ctx.createPanner()
    p.voice = voice
    p.panningModel = !this.phone && dist < SOUND_LIMITS.hrtfWithin ? 'HRTF' : 'equalpower'
    p.distanceModel = 'inverse'
    p.refDistance = 3
    p.maxDistance = max
    p.rolloffFactor = 1.1
    // Web Audio is right-handed, the world (Babylon) left-handed: flip z so left stays left.
    if (p.positionX) {
      p.positionX.value = pos[0]
      p.positionY.value = pos[1]
      p.positionZ.value = -pos[2]
    } else p.setPosition(pos[0], pos[1], -pos[2])
    const wall = spatial && obstruction(this.map, this.ear, pos, lift)
    if (wall || (spatial && dist > 16)) {
      const filter = this.ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.Q.value = -3
      filter.frequency.value = wall ? wall.cutoff : Math.max(2400, 16000 / (1 + (dist - 16) * 0.065))
      const gain = this.ctx.createGain()
      gain.gain.value = wall ? wall.gain : 1
      p.connect(filter).connect(gain).connect(dest)
    } else p.connect(dest)
    return p
  }

  /** Briefly soften the world on a shield break. Keep the phone mix audible throughout. */
  duck(sec = 0.3, freq = 700) {
    const t = this.ctx.currentTime
    const param = this.phone ? this.#world.gain : this.#duckFilter.frequency
    const low = this.phone ? 0.72 : freq
    const open = this.phone ? 1 : Math.min(20000, this.ctx.sampleRate / 2)
    param.cancelScheduledValues(t)
    param.setValueAtTime(low, t)
    param.setValueAtTime(low, t + sec * 0.4)
    param.exponentialRampToValueAtTime(open, t + sec)
  }

  /** Filtered noise with a quick attack and a decay over dur. */
  burst(o, { dur = 0.2, gain = 0.3, type = 'lowpass', freq = 2000, freqEnd, q = 0.8, delay = 0, attack = 0.002 }) {
    if (!o) return
    const ctx = this.ctx
    const t = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = this.#noiseBuffer()
    src.loop = true // a long tail started late in the buffer would otherwise run off its end and stop short
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.setValueAtTime(freq, t)
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur)
    f.Q.value = q
    const env = this.#envelope(t, gain, attack, dur)
    src.connect(f).connect(env).connect(o)
    src.start(t, Math.random() * 1.5)
    src.stop(t + dur + 0.05)
    this.#hold(o, t + dur + 0.05)
  }

  /** A tone, optionally sliding to freqEnd, with a quick attack and a decay over dur. */
  osc(o, { freq = 440, freqEnd, dur = 0.1, type = 'sine', gain = 0.2, delay = 0, attack = 0.003 }) {
    if (!o) return
    const ctx = this.ctx
    const t = ctx.currentTime + delay
    const n = ctx.createOscillator()
    n.type = type
    n.frequency.setValueAtTime(freq, t)
    if (freqEnd) n.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur)
    n.connect(this.#envelope(t, gain, attack, dur)).connect(o)
    n.start(t)
    n.stop(t + dur + 0.05)
    this.#hold(o, t + dur + 0.05)
  }

  /**
   * A looping hum that follows something through the world: filtered noise (and an optional tone)
   * at pos, faded in. It holds one voice while it plays. Always stop() it: the handle also stops
   * itself if move() isn't called for `idle` seconds, so a forgotten one can't hum for ever.
   */
  loop(pos, { freq = 900, q = 1.2, gain = 0.3, tone = 0, toneGain = 0, fade = 0.08, max = 60, idle = 0.5 } = {}) {
    const ctx = this.ctx
    const o = this.out(pos, { max })
    if (!o) return { move() {}, stop() {} }
    const t = ctx.currentTime
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + fade)
    env.connect(o)
    const src = ctx.createBufferSource()
    src.buffer = this.#noiseBuffer()
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = q
    src.connect(f).connect(env)
    src.start(t, Math.random() * 1.5)
    const sources = [src]
    if (tone) {
      const n = ctx.createOscillator()
      n.type = 'sawtooth'
      n.frequency.value = tone
      const g = ctx.createGain()
      g.gain.value = toneGain
      n.connect(g).connect(env)
      n.start(t)
      sources.push(n)
    }
    let stopped = false
    const stop = () => {
      if (stopped) return
      stopped = true
      const now = ctx.currentTime
      env.gain.cancelScheduledValues(now)
      env.gain.setValueAtTime(Math.max(0.0002, env.gain.value), now)
      env.gain.exponentialRampToValueAtTime(0.0001, now + fade)
      for (const s of sources) s.stop(now + fade + 0.02)
    }
    const hold = () => this.voices.hold(o.voice, ctx.currentTime + idle + fade)
    hold()
    // the backstop: stop by itself once nothing has moved it for a while
    for (const s of sources) s.stop(t + 30)
    let lastMove = t
    const watch = setInterval(() => {
      if (stopped || ctx.currentTime - lastMove > idle) {
        clearInterval(watch)
        stop()
      }
    }, idle * 1000)
    return {
      move: (p) => {
        if (stopped) return
        lastMove = ctx.currentTime
        hold()
        if (o.positionX) {
          o.positionX.value = p[0]
          o.positionY.value = p[1]
          o.positionZ.value = -p[2]
        } else o.setPosition(p[0], p[1], -p[2])
      },
      stop() {
        clearInterval(watch)
        stop()
      },
      get stopped() {
        return stopped
      }
    }
  }

  #hold(o, until) {
    if (o?.voice) this.voices.hold(o.voice, until)
  }

  #envelope(t, gain, attack, dur) {
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    return env
  }

  #noiseBuffer() {
    if (!this.#noise) {
      const ctx = this.ctx
      this.#noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const d = this.#noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    return this.#noise
  }

  /**
   * The gun bus: every shot goes through a little saturation and a fast compressor on its way to the
   * sfx bus, so shots are loud and dense (punchy) without clipping when several land at once.
   */
  #guns() {
    if (this.#gunBus) return this.#gunBus
    const ctx = this.ctx
    const drive = ctx.createWaveShaper()
    const curve = new Float32Array(1024)
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1
      curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2)
    }
    drive.curve = curve
    drive.oversample = '2x'
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -20
    comp.knee.value = 6
    comp.ratio.value = 5
    comp.attack.value = 0.002
    comp.release.value = 0.14
    const makeup = ctx.createGain()
    makeup.gain.value = 1.35
    drive.connect(comp).connect(makeup).connect(this.#world)
    this.#send(makeup)
    this.#gunBus = drive
    return drive
  }
}
