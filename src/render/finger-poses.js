// The hands' finger poses: each glove (tools/blender/fp_arms.py) carries named poses (grip, trigger,
// fore, open, grab) as one-frame animations, each a turn per finger bone. They're read once
// (posesOf) and blended here, so a hand can be partway from one pose to the next: the left hand
// opening as it leaves the fore-grip and closing round the magazine, the trigger finger squeezing.
// Pure: quaternions are [x, y, z, w] arrays.
//
//   const poses = posesOf(groups)                          // { grip: { 'f_index.01.R': [x, y, z, w], ... }, ... }
//   const turns = blendPoses(poses, { fore: 0.3, grab: 0.7 })  // { bone: [x, y, z, w] } for every bone of the poses used
//   const w = handWeights.left({ toMag: 0.5, holding: false })  // which poses the left hand is in, and how far

/**
 * The poses from a loaded glove's animation groups: each group's name is a pose, and its first key
 * of each rotation track is that bone's turn. groups: [{ name, tracks: [{ bone, property, keys: [[x, y, z, w], ...] }] }]
 */
export function posesOf(groups) {
  const poses = {}
  for (const g of groups) {
    const p = (poses[g.name] = {})
    for (const t of g.tracks) if (t.property === 'rotationQuaternion' && t.keys.length) p[t.bone] = [...t.keys[0]]
  }
  return poses
}

/** The weighted blend of named poses: each bone's turns averaged by weight (kept on one side of the sphere), then normalised. */
export function blendPoses(poses, weights) {
  const out = {}
  for (const [name, w] of Object.entries(weights)) {
    const pose = poses[name]
    if (!pose || !(w > 0)) continue
    for (const [bone, q] of Object.entries(pose)) {
      const acc = (out[bone] ??= [0, 0, 0, 0])
      const s = acc[0] * q[0] + acc[1] * q[1] + acc[2] * q[2] + acc[3] * q[3] < 0 ? -w : w
      for (let i = 0; i < 4; i++) acc[i] += q[i] * s
    }
  }
  for (const q of Object.values(out)) {
    const n = Math.hypot(...q) || 1
    for (let i = 0; i < 4; i++) q[i] /= n
  }
  return out
}

/**
 * Which poses each hand is in. The right hand holds the grip, its finger squeezing for a moment after
 * each shot (squeeze 0..1). The left hand wraps the fore-grip; on a reload it opens on the way to the
 * magazine and closes round it (toMag 0..1); throwing, it holds the grenade. flat 0..1 lays the hand
 * open over whatever else it is doing: a palm shoving a gun's clip home (fp-clips.js).
 */
export const handWeights = {
  right: ({ squeeze = 0 } = {}) => ({ grip: 1 - squeeze, trigger: squeeze }),
  left: ({ toMag = 0, holding = false, flat = 0 } = {}) => {
    if (holding) return { grab: 1 }
    const t = Math.min(1, Math.max(0, toMag)), f = Math.min(1, Math.max(0, flat))
    return { fore: (1 - t) * (1 - t) * (1 - f), open: 2 * t * (1 - t) * (1 - f) + f, grab: t * t * (1 - f) }
  }
}
