// How far each aim pose is laid over a soldier (pure: no Babylon). The poses are made in Blender
// (tools/blender/actions.py → soldier_actions.glb): for a long gun ('rifle') and a pistol, the upper
// body aiming as far up, down, left and right as it goes, each measured from the rest pose.
// soldier-rig.js plays each as an additive layer over whatever clips are running, at these weights,
// so the chest and arms follow the aim; the IK then puts the hands on the gun.
//
//   aimLayers({ pitch, turn, hold: 'rifle' | 'pistol', on })
//   → { aim_rifle_up: 0..1, aim_rifle_down, aim_rifle_left, aim_rifle_right, aim_pistol_up, … }
//
// pitch: where the soldier aims up (+) or down (radians). turn: how far the chest turns from the legs
// (radians, + to the soldier's right: the twist, the rifleman's blade and a melee swing together).
// A layer's weight is the share of its pose's angle that is wanted, so a pose that aims AIM_POSES.pitch
// up, at weight 0.5, aims half that far: the weights are straight lines, and a turn comes out exact.
import POSES from '../../assets/models/aim-poses.json' with { type: 'json' }
import { clamp } from '../core/math.js'

/** How far the poses aim (radians), and which there are: written by tools/blender/actions.py. */
export const AIM_POSES = POSES

/** A layer's clip name in soldier_actions.glb. */
export const layerName = (hold, way) => `aim_${hold}_${way}`

/** Every layer's weight this frame. on: false for the dead and the limp, who aim at nothing. */
export function aimLayers({ pitch = 0, turn = 0, hold = 'rifle', on = true } = {}) {
  const out = {}
  for (const h of POSES.holds) for (const way of POSES.ways) out[layerName(h, way)] = 0
  if (!on || !POSES.holds.includes(hold)) return out
  const up = clamp(pitch / POSES.pitch, -1, 1)
  const right = clamp(turn / POSES.yaw, -1, 1)
  out[layerName(hold, 'up')] = Math.max(0, up)
  out[layerName(hold, 'down')] = Math.max(0, -up)
  out[layerName(hold, 'right')] = Math.max(0, right)
  out[layerName(hold, 'left')] = Math.max(0, -right)
  return out
}
