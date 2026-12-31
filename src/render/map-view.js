// The map in 3D, from its plan (concept/maps/*.json): plain blocks merged by material, team trims,
// trenches, ramps and the weapon pads, swapped for the baked map (look.js) once it loads.
//
//   const view = new MapView(world)
//   view.show(name)        builds it (nothing if it's already showing)
//   view.setPads(on)       which pads have a gun on them (net.state.pads)
//   view.spin(t, light)    each frame: the pads' guns turn and bob, the Core (if the theme has one) turns
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder'
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Constants } from '@babylonjs/core/Engines/constants'
import { MAPS } from '../core/maps.js'
import { createMap, subtract } from '../core/map.js'
import { surfaceOf, PALETTE, PAD_LOOK } from './palette.js'
import { CoreCrystal } from './core-crystal.js'
import { fadeUp } from './textures.js'
import { buildBlockGun } from './block-art.js'
import { themeOf } from './themes.js'

const PAD_SPIN = 1.2 // radians a second the guns on pads turn

export class MapView {
  constructor(world) {
    this.world = world
    this.name = ''
    this.root = null
    this.pads = [] // the gun shown on each pad, in plan order
    this.columns = [] // each pad's column of gold light (off in the light tier)
    this.core = null // the Core crystal (core-crystal.js), on maps whose theme has one
    this.columnMaterial = null
    this.baked = null // the baked map (look.loadMap) once it has replaced the plain blocks
  }

  /** Build a map from its plan (skipped if it's already showing). */
  show(name) {
    if (name === this.name) return
    const { scene, materials, look } = this.world
    this.name = name
    this.core?.dispose()
    this.core = null
    this.root?.dispose(false, false)
    this.baked?.dispose()
    this.baked = null
    this.world.effects?.clearDecals()
    const root = (this.root = new TransformNode('map', scene))
    const plan = MAPS[name]
    const theme = themeOf(name)
    look.setTheme(theme)
    this.world.backdrop.show(theme)
    this.world.physics?.setMap(createMap(plan))
    const byMaterial = {}
    const add = (mesh, m) => (byMaterial[m] ??= []).push(mesh)
    this.#blocks(plan, add)
    this.#floors(plan, add)
    for (const r of plan.ramps) add(wedge(r, scene), 'grey')
    // a glowing team strip along each end wall
    for (const [team, sx] of [['red', -1], ['blue', 1]]) {
      const strip = CreateBox('trim', { width: 0.12, height: 0.25, depth: plan.size[1] - 2 }, scene)
      strip.position.set(sx * (plan.size[0] / 2 - 0.3), 5.6, 0)
      add(strip, team)
    }
    // the plan's lights: team strips, white lamps and the Core's violet (the bake makes them emitters)
    for (const l of plan.lights ?? []) {
      const box = CreateBox('light', { width: l.x1 - l.x0, height: l.y1 - l.y0, depth: l.z1 - l.z0 }, scene)
      box.position.set((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2, (l.z0 + l.z1) / 2)
      add(box, l.kind)
    }
    this.#points(plan, add, theme)
    const blocks = [] // the static pieces, replaced by the baked map once it loads
    for (const [material, meshes] of Object.entries(byMaterial)) {
      const merged = Mesh.MergeMeshes(meshes, true, true)
      merged.material = materials.forMap(material)
      merged.parent = root
      merged.freezeWorldMatrix()
      if (!material.endsWith('-goal') && material !== 'gold') blocks.push(merged)
    }
    this.loaded = look
      .loadMap(name, root)
      .then((baked) => {
        if (!baked) return
        if (root !== this.root) return baked.dispose() // another map was shown while this one loaded
        this.baked = baked
        for (const m of blocks) m.dispose()
      })
      .catch((e) => console.warn(`The baked ${name} didn't load; keeping the plain blocks.`, e))
  }

  /** Replace just the stand-ins. Keep the baked arena and any in-flight load. */
  upgradePads() {
    this.pads = this.pads.map((old) => {
      const gun = this.world.models.weapon(old.metadata.code, { gold: true })
      gun.parent = this.root
      gun.metadata = old.metadata
      gun.position.copyFrom(old.position)
      gun.rotation.copyFrom(old.rotation)
      gun.setEnabled(old.isEnabled())
      old.dispose()
      return gun
    })
  }

  setPads(on) {
    this.pads.forEach((n, i) => n.setEnabled(!!on?.[i]))
  }

  /** The guns on the pads turn slowly and bob; the Core turns. light: the light tier (no light columns or beam). */
  spin(t, light = false) {
    for (const n of this.pads) {
      n.rotation.y = t * PAD_SPIN
      n.position.y = n.metadata.y + Math.sin(t * PAD_LOOK.bobRate) * PAD_LOOK.bob
    }
    this.columns.forEach((c, i) => c.setEnabled(!light && this.pads[i].isEnabled()))
    this.core?.update(t, light)
  }

  #columnMaterial() {
    if (!this.columnMaterial) {
      const m = new StandardMaterial('pad-column', this.world.scene)
      m.disableLighting = true
      m.emissiveColor = Color3.FromHexString(PALETTE.gold)
      m.fogEnabled = false
      m.alphaMode = Constants.ALPHA_ADD
      m.backFaceCulling = false
      m.disableDepthWrite = true
      this.columnMaterial = m
    }
    return this.columnMaterial
  }

  /** Solid blocks. Team structures are white like the rest; only a thin glowing strip along the top says whose. */
  #blocks(plan, add) {
    const { scene } = this.world
    for (const b of plan.boxes) {
      if (b.kind === 'trench' || b.kind === 'floor') continue // floors are drawn from the cut pieces
      const height = Math.max(b.y1 - b.y0, 0.02)
      const box = CreateBox('box', { width: b.x1 - b.x0, height, depth: b.z1 - b.z0 }, scene)
      box.position.set((b.x0 + b.x1) / 2, b.y0 + height / 2, (b.z0 + b.z1) / 2)
      const team = b.kind.includes('red') ? 'red' : b.kind.includes('blue') ? 'blue' : null
      add(box, team ? 'white' : surfaceOf(b.kind))
      if (team) {
        const strip = CreateBox('trim', { width: b.x1 - b.x0 + 0.04, height: 0.1, depth: b.z1 - b.z0 + 0.04 }, scene)
        strip.position.set((b.x0 + b.x1) / 2, b.y1 - 0.18, (b.z0 + b.z1) / 2)
        add(strip, team)
      }
    }
  }

  /** Floors, with trenches cut out of them, and trench floors and walls. */
  #floors(plan, add) {
    const { scene } = this.world
    const floor = plan.boxes.find((b) => b.kind === 'floor')
    const trenches = plan.boxes.filter((b) => b.kind === 'trench')
    for (const r of subtract(floor, trenches)) {
      const box = CreateBox('floor', { width: r.x1 - r.x0, height: 0.5, depth: r.z1 - r.z0 }, scene)
      box.position.set((r.x0 + r.x1) / 2, -0.25, (r.z0 + r.z1) / 2)
      add(box, 'floor')
    }
    for (const t of trenches) {
      const box = CreateBox('trench', { width: t.x1 - t.x0, height: 1.6, depth: t.z1 - t.z0 }, scene)
      box.position.set((t.x0 + t.x1) / 2, t.y1 - 0.8, (t.z0 + t.z1) / 2)
      add(box, 'trench')
      // trench walls, so the cut reads as a pit; none where one trench opens into another
      const others = trenches.filter((o) => o !== t)
      const sides = [[t.x0, t.x1, t.z0 - 0.02, t.z0], [t.x0, t.x1, t.z1, t.z1 + 0.02], [t.x0 - 0.02, t.x0, t.z0, t.z1], [t.x1, t.x1 + 0.02, t.z0, t.z1]]
      for (const { x0, x1, z0, z1 } of sides.flatMap(([x0, x1, z0, z1]) => subtract({ x0, x1, z0, z1 }, others))) {
        const wall = CreateBox('pit', { width: Math.max(0.02, x1 - x0), height: -t.y1, depth: Math.max(0.02, z1 - z0) }, scene)
        wall.position.set((x0 + x1) / 2, t.y1 / 2, (z0 + z1) / 2)
        add(wall, 'grey')
      }
    }
  }

  /**
   * Pads (a gold ring round a lit gold disc, the gun turning over it in polished gold, inside a soft
   * column of gold light: PAD_LOOK) and goal rings. The plans' 'core' point has no Core mode (owner's
   * call, 2026-11-20); on a map whose theme says so, a Core crystal stands there for looks (2026-12-04).
   */
  #points(plan, add, theme) {
    const { scene, materials } = this.world
    const models = this.world.models
    this.pads = []
    this.columns = []
    for (const p of plan.points) {
      if (p.kind === 'core' && theme.core) this.core = new CoreCrystal(scene, this.world.look.glow, p, this.root)
      if (p.kind.startsWith('pad-')) {
        const ring = CreateTorus('pad', { diameter: 1.4, thickness: 0.12, tessellation: 24 }, scene)
        ring.position.set(p.x, p.y + 0.08, p.z)
        add(ring, 'gold')
        const disc = CreateDisc('pad-disc', { radius: PAD_LOOK.disc.radius, tessellation: 32 }, scene)
        disc.rotation.x = Math.PI / 2
        disc.position.set(p.x, p.y + 0.03, p.z)
        disc.material = materials.get('gold', { emissive: PAD_LOOK.disc.glow })
        disc.parent = this.root
        disc.isPickable = false
        const column = CreateCylinder('pad-column', { diameter: PAD_LOOK.column.radius * 2, height: PAD_LOOK.column.height, tessellation: 24, subdivisions: 4, cap: 0 }, scene)
        fadeUp(column, [[0, PAD_LOOK.column.alpha], [0.3, PAD_LOOK.column.alpha * 0.45], [1, 0]])
        column.material = this.#columnMaterial()
        column.parent = this.root
        column.position.set(p.x, p.y + PAD_LOOK.column.height / 2, p.z)
        column.isPickable = false
        this.world.look.glow.addExcludedMesh(column) // it adds light; in the glow pass it would bloom into a pillar
        this.columns.push(column)
        const code = p.kind.slice(4)
        const gun = models ? models.weapon(code, { gold: true }) : buildBlockGun(scene, materials, code, true)
        gun.position.set(p.x, p.y + PAD_LOOK.lift, p.z)
        gun.parent = this.root
        gun.metadata = { code, y: p.y + PAD_LOOK.lift }
        this.pads.push(gun)
      } else if (p.kind === 'goal') {
        const ring = CreateTorus('goal', { diameter: p.r * 2, thickness: 0.06, tessellation: 40 }, scene)
        ring.position.set(p.x, p.y + 0.03, p.z)
        add(ring, `${p.team}-goal`)
      }
    }
  }
}

/** A ramp from the plan: a wedge whose top climbs toward r.rise. Flat-shaded. */
function wedge(r, scene) {
  const { x0, x1, z0, z1, y0: lo, y1: hi } = r
  const top = (x, z) => (({ '+x': x === x1, '-x': x === x0, '+z': z === z1, '-z': z === z0 })[r.rise] ? hi : lo)
  const base = Math.min(lo, hi)
  const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
  const B = c.map(([x, z]) => [x, base, z])
  const T = c.map(([x, z]) => [x, top(x, z), z])
  const quads = [[T[0], T[3], T[2], T[1]], [B[0], B[1], B[2], B[3]], [B[0], T[0], T[1], B[1]], [B[1], T[1], T[2], B[2]], [B[2], T[2], T[3], B[3]], [B[3], T[3], T[0], B[0]]]
  const positions = []
  const indices = []
  for (const q of quads) {
    const i0 = positions.length / 3
    for (const v of q) positions.push(...v)
    indices.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3)
  }
  const normals = []
  VertexData.ComputeNormals(positions, indices, normals)
  const data = new VertexData()
  data.positions = positions
  data.indices = indices
  data.normals = normals
  data.uvs = new Array((positions.length / 3) * 2).fill(0) // same attributes as the boxes, so they merge
  const mesh = new Mesh('ramp', scene)
  data.applyToMesh(mesh)
  return mesh
}
