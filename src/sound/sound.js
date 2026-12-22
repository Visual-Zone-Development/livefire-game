// Sound for every game event (SOUND.md's event table), placed in 3D with HRTF on the kit's buses.
//
// Most events play a sample cut from the Sonniss GDC 2024 bundle (public/audio/sfx, tools/cut_sfx.sh),
// layered with a little synthesis where it adds weight (your gun's sub). Until a sample has loaded, the
// synthesised placeholder plays instead, so nothing is ever silent. The announcer lines are the real test takes (public/audio/announcer/*.ogg).
//
//   const sound = createSound(audio)       a Sound (or a silent stand-in without Web Audio)
//   sound.listen(x, y, z, yaw, map)              each frame, from your eyes
//   sound.play('shot', { code, pos, own })  see events.js
//   sound.announce('round-1')               queued (announcer.js): lines never talk over each other
//   sound.tick()                            each frame, starts the next queued line
//   const h = sound.loop('rocket', pos)     a looping sound that follows something: h.move(pos), h.stop()

import { Announcer } from '../core/announcer.js'
import { AudioDiagnostics } from './diagnostics.js'
import { AudioClock, KEEP_ALIVE } from './keep-alive.js'
import { guardOutput } from './master.js'
import { Mixer } from './mixer.js'
import { EVENTS, LOOPS } from './events.js'

// Cut from the Sonniss GDC 2024 bundle by tools/cut_sfx.sh (the reload beats and boom by hand), the
// shield ones layered by tools/shield_sfx.py.
const SAMPLES = [
  'mag-out', 'mag-in', 'chamber', 'boom',
  'shield-hit', 'shield-ricochet', 'shield-break', 'heartbeat', 'heartbeat-heavy', 'recharge', 'recharge-lock',
  'shot-longshot', 'shot-real', 'shot-deagle', 'shot-ak', 'shot-saiga', 'shot-lynx',
  'step-m1', 'step-m2', 'step-m3', 'step-m4', 'step-m5', 'step-m6', 'step-m7', 'step-m8', 'land-boots', 'jump', 'slide',
  'melee-swing', 'melee-punch', 'melee-crunch', 'shrapnel-1', 'shrapnel-2', 'whiz-1', 'whiz-2', 'far-1', 'far-2', 'far-3', 'far-4', 'spawn-in',
  'melee-hit', 'melee-clang', 'tick-health', 'dry', 'swap', 'bounce', 'ui', 'pickup', 'tick', 'count', 'kill'
]

// The lines the game says (the Core's lines wait for a Core mode).
const ANNOUNCER = ['round-1', 'final-round', 'match-point', 'last-one-standing', 'one-enemy-remaining', 'round-won', 'round-lost', 'victory']

export function createSound(audio, phone = false) {
  return audio.ctx ? new Sound(audio, phone) : new Silence()
}

export class Sound {
  constructor(audio, phone = false) {
    this.audio = audio
    this.phone = phone
    this.clock = new AudioClock()
    this.voices = {}
    this.#build()
    // Announcer takes load in the background; a line that isn't ready yet is skipped and takes no time.
    for (const id of ANNOUNCER) audio.load(`audio/announcer/${id}.ogg`).then((b) => (this.voices[id] = b)).catch(() => {})
    audio.onReplace?.(() => this.#build())
  }

  /** Everything that lives on the audio context: made at the start, and again on a fresh session. */
  #build() {
    const { audio, phone } = this
    this.ctx = audio.ctx
    this.clock.forget()
    this.output = guardOutput(audio) // the limiter before the speakers: a close blast never goes past full scale
    this.diagnostics = new AudioDiagnostics(this.ctx, this.output?.trim)
    this.mixer = new Mixer(audio, SAMPLES, phone)
    this.announcer = new Announcer({ // its queue is timed by this context's clock
      play: (line) => {
        const b = this.voices[line]
        if (!b) return 0
        audio.play(b, { gain: 1.4 })
        return b.duration
      }
    })
  }

  /** Each frame, from your eyes: where you hear from. */
  listen(x, y, z, yaw, map) {
    // A bad camera value must never stop the frame (an AudioParam set to NaN throws).
    if (![x, y, z, yaw].every(Number.isFinite)) return
    try {
      this.#listen(x, y, z, yaw, map)
    } catch {
      // a sound must never break the game
    }
  }

  #listen(x, y, z, yaw, map) {
    this.mixer.listen([x, y, z], map)
    const l = this.ctx.listener
    const fx = Math.sin(yaw), fz = -Math.cos(yaw) // z flipped, as for every sound position
    if (l.positionX) {
      l.positionX.value = x
      l.positionY.value = y
      l.positionZ.value = -z
      l.forwardX.value = fx
      l.forwardY.value = 0
      l.forwardZ.value = fz
      l.upX.value = 0
      l.upY.value = 1
      l.upZ.value = 0
    } else {
      l.setPosition(x, y, -z)
      l.setOrientation(fx, 0, fz, 0, 1, 0)
    }
  }

  get blocked() {
    return this.clock.stalled || this.ctx.state !== 'running'
  }

  play(name, args = {}) {
    this.diagnostics.request = performance.now() / 1000
    if (this.blocked) return
    if (name === 'shot' && args.own) this.diagnostics.shot(this.diagnostics.request)
    try {
      EVENTS[name]?.(this.mixer, args)
    } catch {
      // a sound must never break the game
    }
  }

  /** Queue an announcer line (announcer.js: lines never talk over each other). */
  announce(line) {
    this.announcer.say(line, this.ctx.currentTime)
  }

  /** Each frame: start the next queued line once the last is done. */
  tick(now = performance.now() / 1000, active = true, playing = false) {
    const { audio } = this
    this.clock.tick(audio, now, active)
    const audible = active && playing && !this.blocked && audio.volume('master') > 0 && audio.volume('sfx') > 0
    if (this.diagnostics.tick(now, audible) && !this.clock.pending) {
      this.clock.lastIssue = 'Silent gunfire'
      // Restore the saved levels if a fade stuck at zero. A silent mix with
      // normal gains needs the same device restart as the pause button.
      if (audio.buses.master.gain.value === 0) audio.unmute()
      else void this.clock.repair(audio, now)
    }
    // The mix is fine but the browser isn't delivering it: only a new session clears that, so wait
    // for one to be due rather than stop and start the sound for nothing.
    if (this.diagnostics.gapping(now, audible) && !this.clock.pending && now - this.clock.lastFresh >= KEEP_ALIVE.fresh) {
      this.clock.lastIssue = 'Output gaps'
      void this.clock.repair(audio, now)
    }
    if (this.blocked) return
    try {
      this.announcer.update(this.ctx.currentTime)
    } catch {
      // a sound must never break the game
    }
  }

  /** A looping sound that follows something (a rocket's motor): see Mixer.loop. */
  loop(name, pos) {
    if (this.blocked) return NO_LOOP
    try {
      return LOOPS[name]?.(this.mixer, pos) ?? NO_LOOP
    } catch {
      return NO_LOOP
    }
  }
}

const NO_LOOP = { move() {}, stop() {} }

/** No Web Audio: every call does nothing. */
class Silence {
  listen() {}
  loop() {
    return NO_LOOP
  }
  play() {}
  announce() {}
  tick() {}
}
