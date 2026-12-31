// Each map transition owns its promises. Completing an old load cannot reveal
// the current map. A slow machine gets a fresh deadline as downloads progress.
const STALL_MS = 20000

export class SceneLoad {
  assets = false
  frames = 0

  constructor(tasks) {
    this.lastProgress = performance.now()
    Promise.allSettled(tasks).then(() => {
      this.assets = true
      this.lastProgress = performance.now()
    })
  }

  waiting(scene, now) {
    const pending = scene.getWaitingItemsCount()
    if (this.pending !== pending) {
      this.pending = pending
      this.lastProgress = now
    }
    this.stalled = now - this.lastProgress >= STALL_MS
    return !this.assets && !this.stalled
  }

  // Always render at least one frame, even if we're falling back to block art.
  rendered(scene) {
    // Scene.isReady also compiles hidden meshes like unused effect pools.
    // Check the shaders requested by actual frames and outstanding textures.
    const ready = !scene.getWaitingItemsCount() && scene.getEngine().areAllEffectsReady()
    this.frames = ready ? this.frames + 1 : 0
    return this.stalled || this.frames >= 2
  }
}
