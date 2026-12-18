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

// Fit the existing animation keys once per glove. Leave room for the grip
// inside the curled fingers and rest the index along the trigger guard.
export function fitGlove(poses, side) {
  if (side === 'left') return { ...poses, fore: blendPoses(poses, { fore: 0.65, grab: 0.35 }) }
  const wrap = blendPoses(poses, { grip: 0.48, grab: 0.52 })
  const ready = blendPoses(poses, { grip: 0.72, open: 0.28 })
  const grip = { ...poses.grip }, trigger = { ...poses.trigger }
  for (const bone of Object.keys(grip)) {
    if (bone.startsWith('f_index.')) grip[bone] = ready[bone]
    else if (bone.startsWith('f_')) grip[bone] = trigger[bone] = wrap[bone]
  }
  return { ...poses, grip, trigger }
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
    return { fore: (1 - t) ** 3 * (1 - f), open: 3 * t * (1 - t) * (1 - f) + f, grab: t ** 3 * (1 - f) }
  }
}

// Each glove owns its bones. When the grip holds steady, leave the last
// rotations in place instead of blending and dirtying every bone again.
export function fingerChanges(poses) {
  const names = Object.keys(poses)
  const last = new Float64Array(names.length).fill(NaN)
  return (weights) => {
    let changed = false
    for (let i = 0; i < names.length; i++) {
      const weight = weights[names[i]] ?? 0
      if (weight !== last[i]) {
        last[i] = weight
        changed = true
      }
    }
    return changed ? blendPoses(poses, weights) : null
  }
}
