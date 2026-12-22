// A side tap after the limiter. It can see the game's mix, never the device's speakers.
// Keep the last signal time so the pause menu's own clicks can't hide a dropout.
//
// gapping() says when the browser is failing to deliver that mix: the cutouts the owner heard had a
// healthy mix and hundreds of gaps after it, so nothing measured before the output could see them.
export const GAPS = {
  window: 3, // seconds looked back over
  limit: 0.15 // seconds of missing sound in that time that count as a cutout
}

export class AudioDiagnostics {
  next = 0
  shots = 0
  lastShot = -Infinity
  lastRepair = -Infinity
  lost = [] // { t, seconds }: the browser's running total of missing sound, over the last window

  // Only the player's own gun is guaranteed audible regardless of distance,
  // cover and the positional voice budget.
  shot(now) {
    if (now - this.lastShot > 0.6) this.shots = 0
    if (!this.shots) this.firstShot = now
    this.lastShot = now
    this.shots++
  }

  constructor(ctx, output) {
    this.ctx = ctx
    if (!output || !ctx.createAnalyser) return
    const meter = ctx.createAnalyser()
    meter.fftSize = 4096
    output.connect(meter)
    this.meter = meter
    this.samples = new Float32Array(meter.fftSize)
  }

  // A live mix does not guarantee delivery. Chromium can report missed
  // output buffers separately. Compare cumulative stats since entering play.
  delivery() {
    try {
      const stats = this.ctx.playbackStats
      if (Number.isFinite(stats?.underrunEvents) && Number.isFinite(stats.underrunDuration)) {
        return { count: stats.underrunEvents, seconds: stats.underrunDuration }
      }
    } catch { /* unsupported or restricted by the host */ }
    return null
  }

  /** Each frame, while a match should be heard: whether too much sound went missing just now. */
  gapping(now, audible) {
    if (!audible) {
      this.lost.length = 0
      return false
    }
    const last = this.lost.at(-1)
    if (last && now - last.t < 0.25) return false
    if (last && now - last.t > 1) this.lost.length = 0 // the frames stopped: what was lost then isn't news
    const total = this.delivery()
    if (!total) return false
    this.lost.push({ t: now, seconds: total.seconds })
    while (now - this.lost[0].t > GAPS.window) this.lost.shift()
    if (total.seconds - this.lost[0].seconds < GAPS.limit) return false
    this.lost.length = 0
    return true
  }

  tick(now, allowRepair = false) {
    if (allowRepair && !this.tracking) this.baseline = this.delivery()
    this.tracking = allowRepair
    if (!allowRepair) this.shots = 0
    if (!this.meter || now < this.next) return
    if (now - this.next > 0.2) this.shots = 0
    this.next = now + 0.1
    this.meter.getFloatTimeDomainData(this.samples)
    for (let i = 0; i < this.samples.length; i++) {
      if (Math.abs(this.samples[i]) > 0.0001) {
        this.signal = now
        this.shots = 0
        break
      }
    }
    // Require sustained fire, multiple silent samples and a recent shot.
    // Never act on a lone missed transient or a pause in the frame loop.
    if (this.shots >= 3 && now - this.firstShot >= 0.45 && now - this.lastShot < 0.2 &&
        now - this.lastRepair >= 10) {
      this.lastRepair = now
      this.shots = 0
      return true
    }
  }

  snapshot(now, audio, clock, muted) {
    const age = t => t == null ? 'None yet' : Math.max(0, now - t).toFixed(1) + 's ago'
    const level = bus => Math.round(audio.buses[bus].gain.value * 100) + '%'
    const current = this.delivery()
    const start = this.baseline
    const gaps = current && start && current.count >= start.count && current.seconds >= start.seconds
      ? (current.count - start.count) + ' / ' + Math.round((current.seconds - start.seconds) * 1000) + ' ms'
      : 'Unavailable'
    return [
      ['Playback', muted ? 'Muted' : audio.ctx.state],
      ['Master / effects', level('master') + ' / ' + level('sfx')],
      ['Sound requested', age(this.request)],
      ['Mix signal', this.meter ? age(this.signal) : 'Unavailable'],
      ['Output gaps', gaps],
      ['Last engine issue', clock.lastIssue || 'None detected'],
      ['Reset attempts', String(clock.attempts)]
    ]
  }
}
