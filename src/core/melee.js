// Melee, as Halo does it (pure: no Babylon). 70 damage, two kill, a hit from behind kills outright, and
// with a target close enough in your sights you lunge at them before the blow lands.
//
//   const t = meleeTarget(eye, yaw, targets, map, reach)  → { id, dist, dir: [x, z], behind } | null
//   meleeDamage(vitals, behind)                           → the damage the blow does
//
// targets: [{ id, x, y, z, yaw, crouch, slide }] (enemies, alive). reach: TUNING.melee.range for the blow
// itself, TUNING.melee.lungeReach when looking for something to lunge at.
import { TUNING } from './tuning.js'
import { wrapAngle } from './math.js'

const WALL_SLACK = 0.3 // metres: a wall this close to them doesn't block the blow (it's their own body against it)

export function meleeTarget(eye, yaw, targets, map, reach = TUNING.melee.range) {
  const M = TUNING.melee
  let best = null
  for (const t of targets) {
    const chest = [t.x, t.y + (t.crouch || t.slide ? TUNING.body.crouchChest : TUNING.body.chest), t.z]
    const dx = chest[0] - eye[0], dz = chest[2] - eye[2]
    const dist = Math.hypot(dx, dz)
    if (dist > reach || dist < 1e-3) continue
    // in front of you: within the cone, widened by how big their body looks from here
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw))
    if (off > M.cone + Math.atan2(TUNING.body.radius, dist)) continue
    // nothing solid between you
    if (map) {
      const v = [chest[0] - eye[0], chest[1] - eye[1], chest[2] - eye[2]]
      const len = Math.hypot(...v)
      if (map.ray(eye, v.map((c) => c / len), len) < len - WALL_SLACK) continue
    }
    if (best && dist >= best.dist) continue
    // from behind: you're within 60° either side of the direction they face away from
    const back = Math.abs(wrapAngle(Math.atan2(eye[0] - t.x, eye[2] - t.z) - (t.yaw ?? 0)))
    best = { id: t.id, dist, dir: [dx / dist, dz / dist], behind: back > Math.PI - M.backArc / 2 }
  }
  return best
}

/** The blow's damage: TUNING.melee.damage, or whatever kills them if it came from behind. */
export function meleeDamage(vitals, behind) {
  return behind ? vitals.shield + vitals.health + 1 : TUNING.melee.damage
}
