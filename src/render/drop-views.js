// What dead soldiers dropped, in 3D: their gun lying on its side where they fell, and the grenades
// they had left standing beside it (net.state.dr, core/wire.js). Nothing here moves or glows like a
// pad's gun: a drop is just there until someone takes it or the round ends.
import { buildBlockGun } from './block-art.js'
import { grenadeMesh } from './grenade-mesh.js'
import { DROP_LOOK } from './palette.js'

export class DropViews {
  #shown = new Map() // id → { key, dispose() }

  /** world: the World (its scene, materials, and models once they load). */
  constructor(world) {
    this.world = world
  }

  /** Match the host's drops. */
  sync(drops) {
    const seen = new Set()
    for (const [id, d] of Object.entries(drops ?? {})) {
      seen.add(id)
      const key = d.w ?? `n${d.n}` // some of a drop's grenades can be taken: redraw what's left
      const have = this.#shown.get(id)
      if (have?.key === key) continue
      have?.dispose()
      this.#shown.set(id, { key, dispose: d.w ? this.#gun(id, d) : this.#grenades(id, d) })
    }
    for (const [id, v] of this.#shown) {
      if (seen.has(id)) continue
      v.dispose()
      this.#shown.delete(id)
    }
  }

  clear() {
    for (const v of this.#shown.values()) v.dispose()
    this.#shown.clear()
  }

  /** A gun on its side, turned some way of its own so a pile doesn't line up. */
  #gun(id, d) {
    const { scene, materials, models } = this.world
    const node = models ? models.weapon(d.w) : buildBlockGun(scene, materials, d.w)
    node.position.set(d.x, d.y + DROP_LOOK.gunLift, d.z)
    node.rotation.set(0, turnOf(id), Math.PI / 2)
    return () => node.dispose()
  }

  /** The grenades left, upright in a short row. */
  #grenades(id, d) {
    const yaw = turnOf(id)
    const meshes = []
    for (let i = 0; i < d.n; i++) {
      const m = grenadeMesh(this.world.scene, { size: DROP_LOOK.nadeSize })
      const off = (i - (d.n - 1) / 2) * DROP_LOOK.nadeApart
      m.root.position.set(d.x + Math.cos(yaw) * off, d.y + DROP_LOOK.nadeLift, d.z - Math.sin(yaw) * off)
      m.setFuse(1, 0.01) // the band lit and steady: nobody has pulled the pin
      meshes.push(m)
    }
    return () => meshes.forEach((m) => m.dispose())
  }
}

/** A steady angle from a drop's id (every copy lays it the same way). */
function turnOf(id) {
  let h = 0
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 628
  return h / 100
}
