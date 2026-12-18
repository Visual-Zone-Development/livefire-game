// A rolling sample of actual gameplay frame intervals. Sort only when pausing.
export class FrameHistory {
  samples = new Float32Array(180)
  count = 0

  add(seconds) {
    this.samples[this.count++ % this.samples.length] = seconds
  }

  summary() {
    const n = Math.min(this.count, this.samples.length)
    if (n < 30) return ''
    const times = this.samples.slice(0, n).sort()
    const fps = n / times.reduce((total, dt) => total + dt, 0)
    const p95 = times[Math.ceil(n * 0.95) - 1]
    return `${Math.round(fps)} FPS   ·   P95 ${Math.round(p95 * 1000)} MS`
  }
}
