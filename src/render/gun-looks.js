// How each gun looks (STYLE.md → Weapon style): one finish for all five, and an accent per gun.
// Pure data: gun-finish.js applies it to the guns' materials, tests/gun-looks.test.mjs holds the rules.
//
// The models' own textures are near-black with heavy edge wear, which reads as scratched chrome under
// the studio light. Each gun is repainted by tools/blender/gun_paint.py: satin gunmetal above, black
// polymer grips and furniture below (owner, 2026-12-05). The finish here sits on that paint. The accent
// recolours the painted stripe (tools/gun_masks.py finds it) and gives it a faint glow.

/** The finish every gun shares. */
export const GUN_FINISH = {
  tint: [1, 1, 1], // × the paint's colour: as painted
  roughness: 1, // × the paint's roughness map: satin metal, matte polymer
  environment: 0.7, // how much of the studio light it takes: less, so the stock doesn't shine up close
  metallic: 1, // × the paint's metal map: the gunmetal is half metal, the furniture none
  bump: 0.55, // the normal map's strength (1 = as made): calmer, so highlights don't speckle
  rim: { colour: [0.07, 0.08, 0.1], power: 3.5 } // a cool edge light, so a dark gun reads against a dark map
}

// Not the sheet's orange-red: that is the Red team's colour, and a Blue soldier would carry an enemy-coloured line.
// Not white either: the painted edge wear is pale, and a pale stripe is one more scratch. Mint is no team's colour.
const STARTER = { accent: '#7dffb4', glow: 0.5 }
const PICKUP = { accent: '#ffc845', glow: 0.6 } // pickup-gold: gold only ever means "pickup" (DESIGN.md)

/**
 * Per gun: the stripe's colour and how hard it glows. Starting guns have a mint stripe; pickups
 * are gold. The glow stays low: more bleaches the stripe to cream under bloom, and the hue is the point.
 */
export const GUN_LOOKS = {
  smg: { ...STARTER },
  sidearm: { ...STARTER },
  carbine: { ...PICKUP },
  scattergun: { ...PICKUP },
  longshot: { ...PICKUP, glow: 0.8 }, // the power weapon: the brightest band
  hammer: { ...PICKUP, glow: 0.8 } // a power weapon too
}

/**
 * The guns made by Meshy and tools/blender/guns.py, repainted by tools/blender/gun_paint.py with their stripe found
 * by tools/gun_masks.py. A gun built from parts (tools/blender/gun_build.py, from the Hammer on) carries its own
 * paint and a stripe material of its own, so it needs neither.
 */
export const MESHY_GUNS = ['smg', 'sidearm', 'carbine', 'scattergun', 'longshot']

export function gunLook(code) {
  return GUN_LOOKS[code] ?? GUN_LOOKS.smg
}

/**
 * A pickup gun waiting on its pad (concept/fp-view.png): the whole gun in polished gold, so it reads
 * as "take me" from across the map. Only on the pad: in your hands and a soldier's it wears the
 * matte finish above. Gold only ever means "pickup" (DESIGN.md), and the glow stays faint so bloom
 * doesn't bleach it to cream: the shine comes from the metal reflecting the studio light.
 */
export const PICKUP_DISPLAY = {
  colour: PICKUP.accent,
  metallic: 1,
  roughness: 0.28,
  environment: 1.1,
  glow: 0.04, // a little emissive gold, so the gun's shaded side never goes brown
  bump: 1 // the model's own surface detail at full strength: it breaks the gold into panels
}
