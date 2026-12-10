// The first-person rig's own field of view. The world is drawn at the player's field of view
// (their setting, widened by a sprint, a slide or a kill's punch); the gun and arms are always drawn
// as they look in a view FEEL.viewFov wide, so they keep their size and shape on screen whatever the
// world's is. There is one camera: the rig, which hangs on it, is stretched across and up (not in
// depth) by gunStretch, which draws exactly what a second camera at the rig's own view would.
// Zooming narrows both views together, so a zoom still magnifies the gun as it does the world.
//
// Pure: no Babylon, no DOM.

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
