// When to fall back to the light graphics tier (look.js). Pure, so tests can run it.
//
//   isSoftwareRenderer(glRendererString)   true for SwiftShader, llvmpipe and other CPU renderers
//   const watch = createSlowWatch()        watch.frame(dt) → true once frames have stayed slow
//   createSlowWatch(EASE)                  the gentler watch: High isn't holding a smooth frame rate
//   plantsFeet({ tier, distance, lod })    do a soldier's feet get planted on ramps and steps (foot IK)?

/** A WebGL renderer that runs on the CPU: every frame costs seconds at full quality. */
export function isSoftwareRenderer(renderer = '') {
  return /swiftshader|llvmpipe|software|softpipe/i.test(renderer)
}

/**
 * Frames slower than `slow` seconds on average for `holdFor` seconds (after `settle` seconds of
 * loading) mean the machine can't keep up. A single hitch doesn't count.
 */
export function createSlowWatch({ slow = 1 / 14, holdFor = 3, settle = 4 } = {}) {
  let avg = 1 / 60
  let slowT = 0
  let t = 0
  return {
    frame(dt) {
      if (!(dt > 0) || dt > 0.5) return false // suspended tab or a long loading stall
      t += dt
      if (t < settle) return false
      avg += (Math.min(dt, 0.5) - avg) * 0.1
      slowT = avg > slow ? slowT + dt : 0
      return slowT > holdFor
    }
  }
}

/** High is eased to Low when frames average under 45 a second for three seconds (look.js). */
export const EASE = { slow: 1 / 45, holdFor: 3, settle: 4 }

/**
 * Foot IK (foot-plant.js) is a few matrix turns per leg per frame and only shows up close: it runs on
 * the High tier alone (not Low, not the light tier), for soldiers nearer than the LOD distance.
 */
export function plantsFeet({ tier = '', distance = Infinity, lod = 0 } = {}) {
  return tier === 'high' && distance < lod
}

// Keep the phone's GPU budget independent of orientation, HUD density and CSS zoom.
// Only lower the budget during play. A manual graphics change retries the initial size.
export function phoneBuffer(w, h, tier, reduced = false) {
  const short = tier === 'light' ? 320 : tier === 'high' ? 600 : reduced ? 390 : 480
  const scale = Math.min(1, short / Math.min(w, h), 1344 / Math.max(w, h))
  return [Math.round(w * scale), Math.round(h * scale)]
}

export class PhoneBudget {
  reduced = false
  light = false
  watch = createSlowWatch({ slow: 1 / 50, settle: 2, holdFor: 2 })

  frame(seconds) {
    if (this.light || !this.watch.frame(seconds)) return false
    if (this.reduced) this.light = true
    else {
      this.reduced = true
      this.watch = createSlowWatch({ slow: 1 / 35, settle: 1, holdFor: 2 })
    }
    return true
  }
}
