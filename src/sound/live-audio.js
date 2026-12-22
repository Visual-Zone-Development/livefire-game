// The kit's audio (audio.js) with one thing added: it can move to a fresh audio session mid-game.
//
// Suspending and resuming a browser's AudioContext keeps the same output stream. When that stream is
// the part that has gone wrong, nothing short of a new one brings the sound back. So everything in
// the game holds this object, never the kit's own, and replace() swaps what is behind it.
//
//   const audio = new LiveAudio({ phone, open: (hint) => openSession(createAudio, settings, hint) })
//                                                        the same calls as createAudio's object
//   audio.onReplace(() => …)                            rebuild whatever was made on the old ctx
//   await audio.replace()                               true once a new session is really playing
//
// A session that can't start (the browser refuses it, the device is busy) is thrown away and the old
// one stays. Decoded sounds are kept, so a new session plays at once without fetching anything.

export const SESSION = {
  // How much sound the browser keeps ready (AudioContext's latencyHint). More of it rides out a busy
  // frame; less of it answers the trigger sooner. A phone starts with the middle setting, and a session
  // made because the sound failed takes the safest one.
  start: { phone: 'balanced', other: 'interactive' },
  replacement: 'playback',
  wait: 1.5, // seconds a new session has to start before we keep the old one
  poll: 0.05
}

/** createAudio, with the context's latencyHint chosen (the kit's file makes it with none). */
export function openSession(create, settings, latencyHint) {
  const key = globalThis.AudioContext ? 'AudioContext' : 'webkitAudioContext'
  const Native = globalThis[key]
  if (!Native) return create({ settings })
  globalThis[key] = class extends Native {
    constructor(options) {
      super({ latencyHint, ...options })
    }
  }
  try {
    return create({ settings })
  } finally {
    globalThis[key] = Native
  }
}

const sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000))

export class LiveAudio {
  #kit
  #open
  #muted = false
  #replacing = false
  #listeners = []
  #decoded = new Map() // url → Promise<AudioBuffer>

  /** safest: start on the largest buffer, on a device whose sound has failed before. */
  constructor({ phone = false, safest = false, open }) {
    this.#open = open
    this.#kit = open(safest ? SESSION.replacement : phone ? SESSION.start.phone : SESSION.start.other)
  }

  get ctx() { return this.#kit.ctx }
  get buses() { return this.#kit.buses }
  get unlocked() { return this.#kit.unlocked }
  get replacing() { return this.#replacing }

  unlock() { return this.#kit.unlock() }
  setVolume(bus, v) { this.#kit.setVolume(bus, v) }
  volume(bus) { return this.#kit.volume(bus) }
  mute() {
    this.#muted = true
    this.#kit.mute()
  }
  unmute() {
    this.#muted = false
    this.#kit.unmute()
  }
  tone(options) { this.#kit.tone(options) }
  noise(options) { this.#kit.noise(options) }
  play(buffer, options) { return this.#kit.play(buffer, options) }

  /** A decoded sound file, fetched and decoded once however many sessions play it. */
  load(url) {
    if (!this.#decoded.has(url)) {
      const sound = this.#kit.load(url)
      this.#decoded.set(url, sound)
      sound.catch(() => this.#decoded.delete(url)) // a failed one may be asked for again
    }
    return this.#decoded.get(url)
  }

  onReplace(listener) {
    this.#listeners.push(listener)
  }

  /** Move to a new session. False (and nothing changed) if it doesn't start playing in time. */
  async replace() {
    if (this.#replacing || !this.ctx) return false
    this.#replacing = true
    let next = null
    try {
      next = this.#open(SESSION.replacement)
      if (!(await starts(next))) {
        close(next)
        return false
      }
      const old = this.#kit
      this.#kit = next
      if (this.#muted) next.mute()
      for (const listener of this.#listeners) listener()
      close(old)
      return true
    } catch {
      if (next && next !== this.#kit) close(next)
      return false
    } finally {
      this.#replacing = false
    }
  }
}

/** Whether a session runs: "running" alone isn't enough, its clock has to move too. */
async function starts(kit) {
  if (!kit?.ctx) return false
  void kit.unlock() // may never settle where the browser wants a gesture first
  const giveUp = performance.now() + SESSION.wait * 1000 // by the clock: slow frames make each poll late
  while (true) {
    if (kit.ctx.state === 'running' && kit.ctx.currentTime > 0) return true
    if (performance.now() >= giveUp) return false
    await sleep(SESSION.poll)
  }
}

function close(kit) {
  try {
    kit.ctx?.close?.()?.catch?.(() => {})
  } catch { /* already closed */ }
}
