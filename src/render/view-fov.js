// The first-person rig's own field of view. The world is drawn at the player's field of view
// (their setting, widened by a sprint, a slide or a kill's punch); the gun and arms are always drawn
// as they look in a view FEEL.viewFov wide, so they keep their size and shape on screen whatever the
// world's is. There is one camera: the rig, which hangs on it, is stretched across and up (not in
// depth) by gunStretch, which draws exactly what a second camera at the rig's own view would.
// Zooming narrows both views together, so a zoom still magnifies the gun as it does the world.
//
// Pure: no Babylon, no DOM.
import { TUNING } from '../core/tuning.js'

/** Extra degrees from running speed. Keep the view open through a running
 * jump and let it narrow as a slide loses momentum, before the slide ends. */
export function movementFov(body) {
  const slide = body.slideT > 0
  if (!slide && !body.sprinting && (body.ground || !body.fromSprint)) return 0
  const { walk, sprint, slideSpeed } = TUNING.move
  const { sprintFov, slideFov } = TUNING.look
  const speed = body.speed
  if (speed <= sprint) return sprintFov * Math.max(0, (speed - walk) / (sprint - walk))
  if (!slide) return sprintFov
  return sprintFov + (slideFov - sprintFov) * Math.min(1, (speed - sprint) / (slideSpeed - sprint))
}

/** A field of view (radians) narrowed by a zoom (2 = 2×; 1 or less leaves it alone). */
export function zoomedFov(fov, zoom) {
  return zoom > 1 ? 2 * Math.atan(Math.tan(fov / 2) / zoom) : fov
}

/**
 * How much to stretch the first-person rig across and up, in the camera's own space, so that in a
 * view `worldFov` wide it covers the screen it would in one `rigFov` wide (both radians, measured
 * the same way). 1 when they match; more than 1 when the world's view is the wider.
 */
export function gunStretch(worldFov, rigFov) {
  if (!(worldFov > 0) || !(rigFov > 0)) return 1
  return Math.tan(worldFov / 2) / Math.tan(rigFov / 2)
}
