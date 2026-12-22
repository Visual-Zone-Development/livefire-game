// Keeps the game's sound alive through the ways a browser can silence it mid-match.
//
// 1. A late pause: the kit (input.js) queues a window pause on a timer but resumes at once, so a quick
//    alt-tab, a notification or an overlay can run the resume first and the pause after it. The kit's
//    audio.js then mutes the master bus and nothing unmutes it (the game's own Resume doesn't), so the
//    whole game goes silent until the next focus change. While the page is visible, focused and not
//    paused by the launcher, we unmute it again.
// 2. A suspended or interrupted context (a phone call, Siri, headphones switching, an output device
//    change): the kit only resumes it on a key or a click, and a controller press isn't a gesture the
//    browser accepts. We try again when the page comes back, on any tap, and now and then from the frame.
//
//   const keep = new AudioKeepAlive(audio, input)   once, after createAudio
//   keep.tick(now)                                   each frame (now in seconds)
//   keep.state()                                     { state, gain, muted } for ?debug
//
// The rules (shouldUnmute, shouldResume) are pure so they're tested in node; the class touches the DOM
// only when it's made.

/** Whether the master bus should be unmuted again: it's muted, and nothing that should mute it still holds. */
export function shouldUnmute({ muted, hidden, focused, launcherPaused }) {
  return !!muted && !hidden && !!focused && !launcherPaused
}

/** Whether to ask the context to resume: it isn't running, the page is visible, and we haven't just asked. */
export function shouldResume({ state, hidden, now, lastTry, every = KEEP_ALIVE.retry }) {
  if (!state || state === 'running' || state === 'closed' || hidden) return false
  return now - lastTry >= every
}

export const KEEP_ALIVE = {
  retry: 1, // seconds between tries to resume a stopped context from the frame loop
  fresh: 15 // seconds between new sessions the game opens by itself
}

export class AudioKeepAlive {
  constructor(audio, input) {
    this.audio = audio
    this.input = input
    this.muted = false // what the kit's mute() last did, as far as we can tell (it doesn't say)
    this.lastTry = -Infinity
    const ctx = audio.ctx
    if (!ctx) return
    // Registered after audio.js's own listeners, so this sees the mute it just made.
    input.onPause(() => (this.muted = true))
    input.onResume(() => {
      if (!document.hidden && !input.paused) this.muted = false // audio.js unmuted it
    })
    const wake = () => this.#resume(true)
    const watch = () => this.audio.ctx.addEventListener?.('statechange', () => this.#resume(false))
    watch()
    audio.onReplace?.(watch)
    document.addEventListener('visibilitychange', wake)
    addEventListener('focus', wake)
    addEventListener('pageshow', wake)
    // iOS only accepts these as gestures that may start audio (not pointerdown on touch).
    addEventListener('touchend', wake, { passive: true })
    addEventListener('click', wake)
  }

  /** Each frame: unmute after a late pause, and retry a stopped context once a second. */
  tick(now) {
    if (!this.audio.ctx) return
    const hidden = document.hidden
    if (shouldUnmute({ muted: this.muted, hidden, focused: document.hasFocus(), launcherPaused: this.input.paused })) {
      this.muted = false
      this.audio.unmute()
    }
    if (shouldResume({ state: this.audio.ctx.state, hidden, now, lastTry: this.lastTry })) {
      this.lastTry = now
      this.audio.unlock()
    }
  }

  /** What the sound is doing, for the ?debug overlay and for checking a silent game by hand. */
  state() {
    const ctx = this.audio.ctx
    return { state: ctx?.state ?? 'none', gain: this.audio.buses.master?.gain.value ?? 0, muted: this.muted }
  }

  #resume(always) {
    const ctx = this.audio.ctx
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed' || document.hidden) return
    if (always || shouldResume({ state: ctx.state, hidden: false, now: performance.now() / 1000, lastTry: this.lastTry })) this.audio.unlock()
  }
}

// A phone can report "running" while the output clock has stopped. Ignore
// startup, backgrounding and single long frames. Stop scheduling stale hits
// first, then retry suspend/resume at a limited rate while frozen.
export class AudioClock {
  stalled = false
  lastTime = null
  lastRestart = -Infinity
  lastFresh = -Infinity // the last try at a new session
  attempts = 0
  lastIssue = ''
  pending = false

  /** A new context: its clocks start over. The count and the last issue stay, for the pause panel. */
  forget() {
    this.stalled = false
    this.lastTime = this.outputTime = null
    this.outputAdvanced = false
  }

  tick(audio, now, active) {
    const ctx = audio.ctx
    const time = ctx.currentTime
    if (!active || ctx.state !== 'running') {
      if (active && this.lastTime != null) this.lastIssue = ctx.state
      this.forget()
      return
    }
    if (time !== this.lastTime) {
      this.lastTime = time
      this.since = now
    }
    const age = now - this.since
    if (!this.stalled && age >= 0.25) this.lastIssue = 'render stall'
    this.stalled = age >= 0.25

    // Android can keep rendering while the output device stops consuming
    // buffers. Sample the device clock at 4 Hz. Ignore unsupported/zero
    // timestamps and never block sound scheduling on this estimate alone.
    let frozenOutput = false
    if (ctx.getOutputTimestamp && (this.outputTime == null || now >= this.nextProbe)) {
      this.nextProbe = now + 0.25
      let stamp
      try { stamp = ctx.getOutputTimestamp().contextTime } catch { /* device switching */ }
      // Some drivers return the same positive placeholder forever. Establish
      // real progress before trusting this clock enough to interrupt playback.
      if (!Number.isFinite(stamp) || stamp <= 0) {
        this.outputAdvanced = false
        this.outputTime = 0
      } else {
        if (stamp !== this.outputTime) {
          this.outputAdvanced = this.outputTime > 0 && stamp > this.outputTime
          this.outputSince = now
        } else if (this.outputAdvanced && now - this.outputSince >= 1.5) {
          frozenOutput = true
        }
        this.outputTime = stamp
      }
    }
    // A stopped render clock blocks every cue. Retry it promptly even
    // after a recent device reset. Keep speculative output resets rare.
    const renderFrozen = age >= 0.5
    if (!renderFrozen && !frozenOutput) return
    if (this.pending || now - this.lastRestart < (renderFrozen ? 2 : 10) || !ctx.suspend) return
    this.lastIssue = renderFrozen ? 'render stall' : 'output stall'
    this.repair(audio, now)
  }

  /**
   * The game's own repair. A fresh session is what brings the sound back (owner, 2026-12-22), but not
   * over and over: soon after one, stop and start the session there is.
   */
  repair(audio, now) {
    return this.restart(audio, now, now - this.lastFresh >= KEEP_ALIVE.fresh)
  }

  /**
   * Restart the sound. fresh: on a new session (live-audio.js); if that can't start, or without it,
   * stop and start the session there is.
   */
  async restart(audio, now = performance.now() / 1000, fresh = false) {
    if (this.pending || globalThis.document?.hidden || (!fresh && audio.ctx.state === 'closed')) return false
    this.lastRestart = now
    if (fresh) this.lastFresh = now
    this.attempts++
    this.outputAdvanced = false
    this.pending = true
    try {
      if (fresh && audio.replace && (await audio.replace())) return true
      if (audio.ctx.state === 'running') await audio.ctx.suspend()
      if (!globalThis.document?.hidden) await audio.unlock()
      return audio.ctx.state === 'running'
    } catch {
      return false // The normal resume path remains active.
    } finally {
      this.pending = false
    }
  }
}
