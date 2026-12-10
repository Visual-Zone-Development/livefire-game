// Each map's environment style (STYLE.md): sky, haze, surface tints, grade, the far backdrop and
// the light it was baked under. One file, concept/maps/themes.json, read by the game and by
// tools/blender/bake_map.py (its "bake" part; tests/bake.test.mjs fails if that changes without a
// re-bake).
//
//   themeOf(name)   → the map's theme (Relay's for a map without one)
import THEMES from '../../concept/maps/themes.json'

export { THEMES }

export function themeOf(name) {
  return THEMES[name] ?? THEMES.relay
}
