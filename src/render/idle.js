// How other soldiers stand (pure: no Babylon). Standing, a soldier plays its ready stance (idle_ready,
// written in tools/blender/moves.py: it breathes, shifts its weight from foot to foot and settles its
// head over 8 s) in place of the stock look-around (owner, 2026-12-08: "the idle animation is really
// awkward for bots"). Each soldier plays it at its own pace and from its own point, so a team standing
// together never breathes or shifts in step.
//
//   idleVariety(Math.random)     → { pace, at }: a playback rate × and a start point (0..1) for one soldier

export const IDLE = {
  pace: 0.1 // each soldier plays it up to this much faster or slower (±)
}

/** One soldier's own pace and start point in the idle, from a random source (0..1). */
export function idleVariety(rand = Math.random) {
  return { pace: 1 + (rand() * 2 - 1) * IDLE.pace, at: rand() }
}
