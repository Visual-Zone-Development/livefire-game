// The art-direction palette (DESIGN.md) and a cache of plain materials made from it.
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { TEAM_COLORS } from '../core/teams.js'

export const PALETTE = {
  white: '#e9edf1', grey: '#c3cad3', steel: '#8a94a1', floor: '#4b535e', trench: '#3a424d',
  void: '#0d141d', red: TEAM_COLORS.red, blue: TEAM_COLORS.blue, gold: '#ffc845', core: '#b48cff', coreDeep: '#7a3cff', lamp: '#d8dce2',
  suit: '#23272e', graphite: '#30353d', visorRed: '#ffb347', visorBlue: '#7fe9ff', cyan: '#7fe9ff', shield: '#9fd8ff', flash: '#fff2c4'
}

/**
 * The Core at a map's middle, for looks only (a theme's "core": true; nothing in the rules reads it):
 * a violet crystal turning over a low pedestal, a ring of light round the pedestal and a faint beam.
 * Sizes in metres, rates per second.
 */
export const CORE_LOOK = {
  size: 0.28, // the crystal's half-width; it is stretched upright by `stretch`
  stretch: 1.6,
  lift: 1.2, // its middle, above the core point
  spin: 0.5,
  bob: 0.07,
  bobRate: 1.5,
  glow: 0.8, // its emissive strength, in the deeper violet (coreDeep), so it glows violet rather than white
  pedestal: { radius: 0.8, height: 0.1 },
  ring: 0.6, // the pedestal's violet rim, emissive strength
  beam: { radius: 0.28, height: 9, alpha: 0.12 } // High and Low only
}

/**
 * A weapon pad: the gun turning in gold over a lit gold disc, inside a soft column of gold light
 * (gold only ever means "pickup"). The gun's own gold finish is PICKUP_DISPLAY in gun-looks.js.
 */
export const PAD_LOOK = {
  lift: 1.1, // the gun's middle above the pad
  bob: 0.05,
  bobRate: 2,
  disc: { radius: 0.62, glow: 0.3 },
  column: { radius: 0.55, height: 1.6, alpha: 0.08 } // High and Low only
}

/** What a dead soldier dropped (drop-views.js): the gun on its side, the grenades in a short row. */
export const DROP_LOOK = {
  gunLift: 0.05, // the gun's middle above the floor
  nadeLift: 0.07, // a grenade's middle above the floor
  nadeApart: 0.16, // metres between one drop's grenades
  nadeSize: 1.2 // × the grenade's own size, as in flight
}

/** Which palette colour a map block of this kind is drawn in. */
export function surfaceOf(kind) {
  if (kind.includes('red')) return 'red'
  if (kind.includes('blue')) return 'blue'
  if (kind === 'floor') return 'floor'
  if (kind === 'trench') return 'trench'
  if (['railing', 'pillar', 'outer'].includes(kind)) return 'steel'
  if (['cover-waist', 'crate', 'wall', 'roof', 'ramp'].includes(kind)) return 'grey'
  return 'white'
}

/** Plain materials, made once per colour, glow and transparency. */
export class Materials {
  #cache = {}
  constructor(scene) {
    this.scene = scene
  }

  get(name, { emissive = 0, alpha = 1, colour = null } = {}) {
    const key = `${name}:${emissive}:${alpha}:${colour ?? ''}`
    if (this.#cache[key]) return this.#cache[key]
    const m = new StandardMaterial(key, this.scene)
    const c = Color3.FromHexString(colour ?? PALETTE[name])
    m.diffuseColor = c
    m.specularColor = new Color3(0.06, 0.06, 0.07)
    if (emissive) m.emissiveColor = c.scale(emissive)
    if (alpha < 1) {
      m.alpha = alpha
      m.disableLighting = true
      m.emissiveColor = c
    }
    if (name === 'grey') m.backFaceCulling = false // ramps are hand-built wedges: draw both sides
    this.#cache[key] = m
    return m
  }

  /** A map surface. Goal rings glow less than the team trims, so they don't bloom into huge arcs underfoot. */
  forMap(name) {
    if (name.endsWith('-goal')) return this.get(name.slice(0, -5), { emissive: 0.3 })
    return this.get(name, { emissive: ['red', 'blue', 'gold', 'core', 'lamp'].includes(name) ? 0.85 : 0 })
  }
}
