// How the soldiers look beyond their textures (STYLE.md → Soldier style). Pure data: models.js and
// visor.js apply it, tests/soldier-looks.test.mjs holds the rules.
//
// The soldier is the Breacher again (owner, 2026-12-10): breacher.js tints its dark visor amber on Red and cyan on
// Blue in its own texture, and it has no chest light, so the glows below are off (SOLDIER_GLOWS).
// They were drawn for the key-art soldier (concept/soldier4-sheet.png, 0.23.0 to 0.45.0), whose visor
// is one narrow slit of plain black glass: one band across it with a short tick down at each end, in
// the model's rest space (metres, y up, the face toward +z). Kept for that model, should it return.

/** Whether the visor glow and chest light below are drawn: only for the soldier4 model. */
export const SOLDIER_GLOWS = false

/** The finish both teams share: painted metal, not plastic. */
// environment: how much of the studio light it takes (1 = all): less, so the helmet's crown has no wet highlight.
// flatArms: your first-person arms take the roughness alone, not times the model's map, which is glossy
// on the Breacher's dark undersuit (the key-art soldier's map was lifted to matte in process.py instead).
export const SOLDIER_FINISH = { metallic: 0.08, roughness: 1, directIntensity: 1.15, environment: 0.8, flatArms: true }

/** The glow on the visor glass: the whole slit is lit, hottest along a band through its middle. */
export const VISOR = {
  brow: 1.636, // height of the hot band (the slit runs from about 1.59 to 1.67 m)
  chin: 1.636, // no end ticks: the band is all there is
  half: 0.07, // half the band's width
  taper: 0,
  width: 0.006, // half the band's thickness
  halo: 0.03, // how far the soft glow reaches past the band
  fill: 0.5, // the glow across the rest of the glass: the key art's slit is lit from edge to edge
  top: 0.04, // how far above the band the glass can be (the slit curves up at its ends)
  below: 0.05, // and how far below
  side: 0.03, // and past its ends
  front: 0.05, // only glass further forward than this (rest-space z)
  dark: 0.1, // only texels darker than this are glass
  glow: 0.95, // low enough that bloom leaves it amber or cyan, not white
  colours: { red: '#ff8418', blue: '#4fd8ff' } // amber and cyan: a second team read, and it shows which way a soldier faces
}

/** The light in the middle of the chest plate: a small cool-white disc, the same for both teams. */
export const CHEST_LIGHT = {
  y: 1.335, // its height on a 1.8 m soldier
  r: 0.026, // its radius
  front: 0.08, // only the chest's front (rest-space z)
  glow: 0.9,
  colour: '#bfe6ff'
}
