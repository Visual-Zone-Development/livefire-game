// The Core at a map's middle, for looks only (STYLE.md: a theme's "core": true). Nothing in the
// rules reads it: shots and soldiers pass through it. A violet crystal turns and bobs over a low
// pedestal ringed in violet light, with a faint beam rising from it (High and Low only).
//
//   const core = new CoreCrystal(scene, glow, { x, y, z }, parent)
//   core.update(t, light)    each frame: t in seconds, light = the light tier (no beam)
//   core.dispose()
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Constants } from '@babylonjs/core/Engines/constants'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { CORE_LOOK, PALETTE } from './palette.js'
import { fadeUp } from './textures.js'

export class CoreCrystal {
  constructor(scene, glow, at, parent) {
    const L = CORE_LOOK
    const violet = Color3.FromHexString(PALETTE.core)
    const deep = Color3.FromHexString(PALETTE.coreDeep)
    this.root = new TransformNode('core', scene)
    this.root.parent = parent
    this.root.position.set(at.x, at.y, at.z)
    this.materials = []
    this.glow = glow

    // The crystal: an upright octahedron, lit so its facets read, glowing violet.
    this.crystal = CreatePolyhedron('core-crystal', { type: 1, size: L.size }, scene)
    this.crystal.scaling.y = L.stretch
    this.crystal.parent = this.root
    this.crystal.position.y = L.lift
    this.crystal.convertToFlatShadedMesh()
    const gem = this.#material(scene, 'core-gem')
    gem.diffuseColor = violet.scale(0.5) // violet facets, so the glow stays violet instead of washing to white
    gem.specularColor = new Color3(0.6, 0.5, 0.8)
    gem.specularPower = 32
    gem.emissiveColor = deep.scale(L.glow)
    this.crystal.material = gem

    // The pedestal it floats over, and the violet ring round its rim.
    const pedestal = CreateCylinder('core-pedestal', { diameter: L.pedestal.radius * 2, height: L.pedestal.height, tessellation: 32 }, scene)
    pedestal.parent = this.root
    pedestal.position.y = L.pedestal.height / 2
    const stone = this.#material(scene, 'core-pedestal')
    stone.diffuseColor = Color3.FromHexString(PALETTE.steel)
    stone.specularColor = new Color3(0.1, 0.1, 0.1)
    pedestal.material = stone
    const ring = CreateTorus('core-ring', { diameter: L.pedestal.radius * 2, thickness: 0.05, tessellation: 40 }, scene)
    ring.parent = this.root
    ring.position.y = L.pedestal.height
    const rim = this.#material(scene, 'core-ring')
    rim.disableLighting = true
    rim.emissiveColor = violet.scale(L.ring)
    ring.material = rim

    // A faint beam of violet light rising from the crystal, fading as it goes up. It adds light, so
    // it never darkens what is behind it, and it stays out of the glow pass (it would bloom into a pillar).
    this.beam = CreateCylinder('core-beam', { diameter: L.beam.radius * 2, height: L.beam.height, tessellation: 20, subdivisions: 4, cap: 0 }, scene)
    fadeUp(this.beam, [[0, L.beam.alpha], [0.15, L.beam.alpha * 0.5], [0.6, 0], [1, 0]])
    this.beam.parent = this.root
    this.beam.position.y = L.lift + L.beam.height / 2
    const light = this.#material(scene, 'core-beam')
    light.disableLighting = true
    light.emissiveColor = violet
    light.fogEnabled = false
    light.alphaMode = Constants.ALPHA_ADD
    light.backFaceCulling = false
    light.disableDepthWrite = true
    this.beam.material = light
    glow.addExcludedMesh(this.beam)

    for (const m of this.root.getChildMeshes()) {
      m.isPickable = false
    }
  }

  /** The crystal turns and bobs; the beam is off in the light tier. */
  update(t, light) {
    const L = CORE_LOOK
    this.crystal.rotation.y = t * L.spin
    this.crystal.position.y = L.lift + Math.sin(t * L.bobRate) * L.bob
    this.beam.setEnabled(!light)
  }

  dispose() {
    this.glow.removeExcludedMesh(this.beam)
    this.root.dispose(false, true)
  }

  #material(scene, name) {
    const m = new StandardMaterial(name, scene)
    this.materials.push(m)
    return m
  }
}
