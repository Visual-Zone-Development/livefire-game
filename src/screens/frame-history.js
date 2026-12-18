// A rolling sample of actual gameplay frame intervals. Sort only when pausing.
export class FrameHistory {
  samples = new Float32Array(180)
  update = new Float32Array(this.samples.length)
  world = new Float32Array(this.samples.length)
  hud = new Float32Array(this.samples.length)
  count = 0

  add(seconds, updateMs = 0, worldMs = 0, hudMs = 0) {
    const i = this.count++ % this.samples.length
    this.samples[i] = seconds
    this.update[i] = updateMs
    this.world[i] = worldMs
    this.hud[i] = hudMs
  }

  // Main-thread time, including submission and any driver waits. GPU
  // execution is asynchronous and cannot be inferred from these numbers.
  breakdown(width, height) {
    const n = Math.min(this.count, this.samples.length)
    if (n < 30) return ''
    const p95 = data => data.slice(0, n).sort()[Math.ceil(n * 0.95) - 1].toFixed(1)
    return `${width} × ${height}   ·   Main thread P95 (ms)   ·   Update ${p95(this.update)}   ·   3D ${p95(this.world)}   ·   HUD ${p95(this.hud)}`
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
