// Upper-body actions other players see (pure: no Babylon). The clips are from Meshy's animation library,
// made on the soldier's own rig (tools/blender/actions.py → soldier_actions.glb); soldier-rig.js plays
// their spine and arms over whatever the legs are doing.
//
//   const fired = triggers(prev, p)            → ['reload', 'fire', …] from one player's state change
//   const a = actionFor('reload', 'sidearm')   → { clip, seg, dur, fadeIn, fadeOut, weight, loop, hold }
//   envelope(t, a)                             → the overlay's weight at t seconds into the action
//   posed({ alive, limp })                     → which of the aim's touches go on over the clip
//
// prev and p are a player's shared state (sim.js write()): fs counts shots, rl is 1 while reloading,
// tw counts throws wound up (tn the grenades let go), ml melee swings, w is the gun in hand, al is 1 while alive.

import { WEAPONS } from '../core/tuning.js'
import { drawTime } from '../core/weapons.js'

/** Higher wins: an action only replaces one of the same or lower rank. */
export const RANK = { fire: 1, flinch: 2, draw: 3, reload: 4, throw: 5, melee: 6 }

/**
 * Each action: which clip, which part of it (seg, as fractions of the clip), how long it plays in
 * seconds, its fades and weight. hold: the action keeps going while it is re-triggered (firing).
 */
export function actionFor(name, code = 'smg') {
  switch (name) {
    case 'reload':
      return { clip: 'up_reload', seg: [0, 1], dur: WEAPONS[code]?.reload ?? 1.6, fadeIn: 0.12, fadeOut: 0.2, weight: 1, loop: false, hold: 0 }
    case 'fire':
      // The combat stance, gun up, held while the shots keep coming.
      return { clip: 'up_aim', seg: [0, 1], dur: 1.6, fadeIn: 0.1, fadeOut: 0.35, weight: 0.9, loop: true, hold: 0.6 }
    case 'throw':
      return { clip: 'up_throw', seg: [0, 0.5], dur: 0.9, fadeIn: 0.08, fadeOut: 0.2, weight: 1, loop: false, hold: 0 }
    case 'flinch':
      // the soldier's own Meshy hit reaction, partly, over whatever they're doing
      return { clip: 'up_flinch', seg: [0, 0.6], dur: 0.45, fadeIn: 0.04, fadeOut: 0.22, weight: 0.6, loop: false, hold: 0 }
    case 'melee':
      // the combat stance under it; models.js drives the swing itself (chest, lean and gun) from FEEL.melee
      return { clip: 'up_aim', seg: [0, 0.2], dur: 0.35, fadeIn: 0.04, fadeOut: 0.1, weight: 1, loop: false, hold: 0 }
    case 'draw':
      return { clip: 'up_draw', seg: [0, 0.3], dur: drawTime(code), fadeIn: 0.045, fadeOut: 0.1, weight: 0.9, loop: false, hold: 0 }
    default:
      return null
  }
}

/** The actions one player's state change starts, highest rank first. A death or respawn starts none. */
export function triggers(prev, p) {
  if (!prev || !p?.al || !prev.al) return []
  const out = []
  if ((p.ml ?? 0) > (prev.ml ?? 0)) out.push('melee')
  // the throw starts as the arm goes back (tw); a copy that doesn't report wind-ups throws on the release (tn)
  if (p.tw !== undefined ? p.tw > (prev.tw ?? 0) : (p.tn ?? 0) > (prev.tn ?? 0)) out.push('throw')
  // A single snapshot can already show the incoming weapon reloading.
  if (p.rl && (!prev.rl || p.w !== prev.w)) out.push('reload')
  else if (p.w !== prev.w) out.push('draw')
  if ((p.fs ?? 0) > (prev.fs ?? 0)) out.push('fire')
  return out
}

/**
 * The overlay's weight t seconds into an action: fades in, holds at the action's weight, fades out
 * over the last fadeOut seconds. A held action (firing) lasts dur + hold after its last trigger.
 */
export function envelope(t, a) {
  const end = a.dur + (a.hold ?? 0)
  if (t <= 0 || t >= end) return 0
  const up = a.fadeIn > 0 ? Math.min(1, t / a.fadeIn) : 1
  const down = a.fadeOut > 0 ? Math.min(1, (end - t) / a.fadeOut) : 1
  return a.weight * Math.min(up, down)
}

/** Whether a new action may replace the one playing (same or higher rank, or nothing left of it). */
export function replaces(next, playing, t) {
  if (!playing) return true
  // A new weapon cancels the old reload. Keep taking impacts through
  // ImpactLean without rewinding the flinch clip for every SMG round.
  if (next === 'draw' && playing.name === 'reload') return true
  if (next === 'flinch' && playing.name === 'flinch' && t < 0.24) return false
  const a = actionFor(playing.name, playing.code)
  if (!a || t >= a.dur + (a.hold ?? 0)) return true
  return RANK[next] >= RANK[playing.name]
}

/**
 * What soldier-rig.js adds over the clips each frame: the chest twisted and leaned to the aim (the aim
 * poses, aim-pose.js), the head turned to look along it, both hands on the gun. The dead get none of it (issue #1): their body is
 * the death clip's or the ragdoll's alone. Twist and lean turn bones by an amount each frame, which
 * only holds while a clip sets them first; on a ragdoll's spine, or after the death clip ends, they
 * piled up frame after frame, and the head and hands kept aiming as if the soldier were alive.
 * limp: a ragdoll has the bones.
 */
export function posed({ alive, limp = false }) {
  const on = !!alive && !limp
  return { twist: on, lean: on, look: on, hold: on }
}
