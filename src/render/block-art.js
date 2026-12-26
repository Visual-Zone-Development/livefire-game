// Placeholder art from simple blocks: guns and soldiers drawn until the real models load (models.js),
// or for good if they can't.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder'
import { PALETTE } from './palette.js'

const GUN_SHAPES = {
  smg: { len: 0.5, h: 0.14, barrel: 0.12, mag: [0.06, 0.2], scope: 0.05 },
  sidearm: { len: 0.32, h: 0.13, barrel: 0.04, mag: [0.06, 0.12], scope: 0.06 },
  carbine: { len: 0.78, h: 0.14, barrel: 0.16, mag: [0.06, 0.18], scope: 0.09, band: true },
  ranger: { len: 1.05, h: 0.13, barrel: 0.2, mag: [0.06, 0.14], scope: 0.11, band: true },
  anvil: { len: 1.1, h: 0.17, barrel: 0.2, mag: [0.12, 0.15], scope: 0.06, band: true },
  scattergun: { len: 0.72, h: 0.2, barrel: 0.1, mag: [0.1, 0.08], scope: 0, band: true },
  longshot: { len: 1.25, h: 0.13, barrel: 0.35, mag: [0.07, 0.14], scope: 0.12, band: true, band2: true },
  hammer: { len: 1.05, h: 0.24, barrel: 0.06, mag: [0.12, 0.1], scope: 0.08, band: true, band2: true }
}
/** Where a block soldier holds its gun. */
export const BLOCK_GUN_AT = [0.22, 1.2, 0.35]

/** A weapon from simple blocks: white body, graphite parts, cyan sight, gold band for pickups. */
export function buildBlockGun(scene, materials, code, pickup = false, group = 0) {
  const s = GUN_SHAPES[code] ?? GUN_SHAPES.smg
  const root = new TransformNode(`gun-${code}`, scene)
  const parts = { white: [], graphite: [], gold: [], cyan: [] }
  const box = (wd, ht, dp, x, y, z, m) => {
    const b = CreateBox('g', { width: wd, height: ht, depth: dp }, scene)
    b.position.set(x, y, z)
    parts[m].push(b)
  }
  box(0.07, s.h, s.len, 0, 0, 0, 'white')
  box(0.05, 0.05, s.barrel + 0.05, 0, 0.02, s.len / 2 + s.barrel / 2, 'graphite')
  box(0.05, s.mag[1], s.mag[0], 0, -s.h / 2 - s.mag[1] / 2, s.len * 0.12, 'graphite')
  box(0.05, 0.12, 0.05, 0, -s.h / 2 - 0.05, -s.len * 0.15, 'graphite')
  if (s.scope) box(0.045, 0.045, s.scope + 0.04, 0, s.h / 2 + 0.035, -0.02, 'graphite')
  box(0.072, 0.012, s.len * 0.5, 0, 0.0, 0.0, 'cyan')
  if (s.band || pickup) box(0.074, s.h + 0.004, 0.05, 0, 0, s.len * 0.15, s.band ? 'gold' : 'white')
  if (s.band2) box(0.06, 0.06, 0.05, 0, 0.02, s.len / 2 + s.barrel * 0.7, 'gold')
  const glow = { cyan: 1, gold: 0.6 }
  for (const [m, list] of Object.entries(parts)) {
    if (!list.length) continue
    const merged = Mesh.MergeMeshes(list, true, true)
    merged.material = materials.get(m, { emissive: glow[m] ?? 0, colour: m === 'graphite' ? PALETTE.graphite : null })
    merged.parent = root
    merged.renderingGroupId = group
  }
  return root
}

/** The see-through shield shell around a soldier, shown for a moment when it's hit. */
export function buildShieldShell(scene, materials, parent) {
  const shell = CreateCapsule('shield', { radius: 0.48, height: 2.05 }, scene)
  shell.position.y = 0.95
  shell.material = materials.get('shield', { alpha: 0.28 })
  shell.parent = parent
  shell.isVisible = false
  return shell
}

/** A soldier from simple blocks, in a team's colour, holding a block SMG. */
export function buildBlockSoldier(scene, materials, team) {
  const root = new TransformNode('soldier', scene)
  const teamColour = team === 'red' ? PALETTE.red : PALETTE.blue
  const visor = team === 'red' ? PALETTE.visorRed : PALETTE.visorBlue
  const parts = { white: [], team: [], suit: [], visor: [] }
  const add = (m, mesh, x, y, z) => {
    mesh.position.set(x, y, z)
    parts[m].push(mesh)
  }
  add('suit', CreateCapsule('legs', { radius: 0.17, height: 0.95 }, scene), 0, 0.5, 0)
  add('white', CreateBox('torso', { width: 0.56, height: 0.6, depth: 0.32 }, scene), 0, 1.25, 0)
  add('white', CreateBox('hips', { width: 0.44, height: 0.2, depth: 0.28 }, scene), 0, 0.92, 0)
  add('white', CreateSphere('helmet', { diameter: 0.34, segments: 10 }, scene), 0, 1.68, 0)
  add('visor', CreateBox('visor', { width: 0.26, height: 0.06, depth: 0.08 }, scene), 0, 1.69, 0.14)
  add('team', CreateBox('stripe', { width: 0.04, height: 0.08, depth: 0.3 }, scene), 0, 1.84, 0)
  for (const sx of [-1, 1]) {
    add('team', CreateSphere('shoulder', { diameter: 0.24, segments: 8 }, scene), sx * 0.33, 1.47, 0)
    add('white', CreateBox('arm', { width: 0.12, height: 0.5, depth: 0.12 }, scene), sx * 0.36, 1.15, 0.06)
    add('white', CreateBox('shin', { width: 0.16, height: 0.42, depth: 0.18 }, scene), sx * 0.12, 0.24, 0.02)
  }
  add('team', CreateBox('chest', { width: 0.08, height: 0.08, depth: 0.04 }, scene), 0, 1.32, 0.17)
  const material = {
    white: () => materials.get('white'),
    suit: () => materials.get('suit'),
    team: () => materials.get(team, { emissive: 0.35, colour: teamColour }),
    visor: () => materials.get(`visor-${team}`, { emissive: 1, colour: visor })
  }
  for (const [m, list] of Object.entries(parts)) {
    const merged = Mesh.MergeMeshes(list, true, true)
    merged.material = material[m]()
    merged.parent = root
  }
  return root
}
