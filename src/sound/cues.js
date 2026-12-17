// When the cues added on 2026-12-13 play (pure: no Web Audio). The owner's picks from the free-sounds
// options page: bullets passing close, distant gunfire, the respawn count and takes that never repeat.
//
//   nextTake(count, last, r)              which of a sound's takes plays: never the last one again
//   nearMiss(from, dir, len, ear)         where a shot passes you, if it came close: { at, dist } or null
//   farShare(dist)                        how much of a shot is its distant recording (0 near, 1 far)
//   respawnCount(rs, last, first)         the count to sound as your respawn nears (3, 2, 1) or null

export const CUES = {
  whizWithin: 2.5, // metres: a round passing this close to your head is heard going by
  whizFrom: 4, // metres: and only once it is this far from the gun (not the shooter's own muzzle)
  whizEvery: 0.12, // seconds: at most one whiz this often (an SMG fires 15 a second)
  farFrom: 25, // metres: past this a shot starts to be heard as recorded from a distance
  farFull: 45, // metres: and from here on it is all distant recording
  farEvery: 0.09, // seconds: at most one distant recording this often (an SMG fires 15 a second)
  countFrom: 3 // the respawn count starts at "Back in 3", as the round start's does
}

/** Which of count takes plays next: any but the last one, so two in a row never match. */
export function nextTake(count, last = -1, r = Math.random()) {
  if (count <= 1) return 0
  if (last < 0 || last >= count) return Math.floor(r * count)
  const pick = Math.floor(r * (count - 1))
  return pick >= last ? pick + 1 : pick
}

/**
 * Where a shot passes your head, if it came close. from: where it left the gun; dir: its unit direction;
 * len: how far it went before stopping; ear: your head. Null when it passed far off, stopped short of
 * you or was still leaving the gun. A copy only knows where others aim, not where each round's spread
 * took it, so a shot aimed right at you whizzes too (if it hit, the hit sounds over it).
 */
export function nearMiss(from, dir, len, ear, C = CUES) {
  const rel = [ear[0] - from[0], ear[1] - from[1], ear[2] - from[2]]
  const t = rel[0] * dir[0] + rel[1] * dir[1] + rel[2] * dir[2]
  if (t < C.whizFrom || t > len) return null
  const at = [from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t]
  const dist = Math.hypot(ear[0] - at[0], ear[1] - at[1], ear[2] - at[2])
  if (dist > C.whizWithin) return null
  return { at, dist }
}

/** How much of a shot at this distance is its distant recording: 0 up close, rising to 1 far off. */
export function farShare(dist, C = CUES) {
  return Math.min(1, Math.max(0, (dist - C.farFrom) / (C.farFull - C.farFrom)))
}

/**
 * The count to sound as your respawn nears: 3, 2, 1 as "Back in" (rs, whole seconds) reaches each, once
 * each; otherwise null. first: rs when you went down. That second stays quiet, so a 3-second wait
 * doesn't count over your death.
 */
export function respawnCount(rs, last, first, C = CUES) {
  return rs >= 1 && rs <= C.countFrom && rs < first && rs !== last ? rs : null
}
