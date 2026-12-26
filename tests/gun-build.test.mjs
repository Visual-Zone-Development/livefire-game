// Guns built from parts (tools/blender/gun_build.py): the model must be built from its parts list as
// it stands, and the game's points for the gun (GRIPS) must be the model's own.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { GRIPS } from '../src/core/tuning.js'

const BUILT = ['hammer', 'smg', 'sidearm', 'carbine', 'scattergun', 'longshot', 'ranger', 'anvil']
const root = new URL('../', import.meta.url)

/** The JSON part of a .glb file. */
function glbJson(file) {
  const buf = readFileSync(new URL(file, root))
  assert.equal(buf.toString('ascii', 0, 4), 'glTF')
  const len = buf.readUInt32LE(12)
  return JSON.parse(buf.toString('utf8', 20, 20 + len))
}

/** A point in the parts list's axes (muzzle -Y, up +Z, +X right) in the game's (muzzle +Z, up +Y, +X right). */
const toGame = ([x, y, z]) => [x, z, -y]

for (const code of BUILT) {
  const raw = readFileSync(new URL(`concept/guns/${code}.json`, root))
  const spec = JSON.parse(raw)
  const gltf = glbJson(`assets/models/gun_${code}.glb`)

  test(`the exported ${code} fits its triangle budget`, () => {
    let triangles = 0
    for (const mesh of gltf.meshes) {
      for (const primitive of mesh.primitives) {
        assert.equal(primitive.mode ?? 4, 4)
        triangles += gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3
      }
    }
    assert.ok(triangles > 0 && triangles <= spec.budget_tris, `${triangles} / ${spec.budget_tris}`)
  })

  test(`the ${code} model is built from its parts list as it stands (re-run gun_build.py ${code} if not)`, () => {
    const top = gltf.nodes.find((n) => n.name === `gun_${code}`)
    assert.ok(top, 'the model has its root node')
    assert.equal(top.extras?.spec, createHash('sha256').update(raw).digest('hex').slice(0, 16))
  })

  test(`the ${code} model has a node for each moving part and its stripe as a material of its own`, () => {
    const names = new Set(gltf.nodes.map((n) => n.name))
    for (const node of Object.keys(spec.nodes)) assert.ok(names.has(node), `node ${node}`)
    assert.ok(gltf.materials.some((m) => m.name === 'stripe'))
  })

  if (spec.bake_contacts) {
    test(`the ${code} model carries contact shading on solid parts only`, () => {
      for (const mesh of gltf.meshes) {
        for (const { attributes, material } of mesh.primitives) {
          const name = gltf.materials[material].name
          const solid = !['stripe', 'glass', 'counter'].includes(name)
          assert.equal('COLOR_0' in attributes, solid, mesh.name)
        }
      }
    })
  }

  test(`the game holds the ${code} by its model's own points`, () => {
    const points = ['grip', 'fore', 'sight', 'muzzle', 'mag']
    if (code === 'sidearm') assert.equal(GRIPS[code].butt, undefined, 'a pistol uses the two-handed stance')
    else points.push('butt')
    for (const key of points) {
      const want = toGame(spec.points[key])
      const got = GRIPS[code][key]
      assert.ok(got, `GRIPS.${code}.${key}`)
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(got[i] - want[i]) < 1e-3, `GRIPS.${code}.${key} is ${got}, the model's is ${want}`)
    }
  })

  test(`the ${code} model's point empties sit where its parts list says, in the game's axes`, () => {
    // glTF is Y-up and right-handed; Babylon turns it left-handed by flipping x, so the game reads (-x, y, z).
    for (const [key, at] of Object.entries(spec.points)) {
      const node = gltf.nodes.find((n) => n.name === `pt_${key}`)
      assert.ok(node, `pt_${key}`)
      const t = node.translation ?? [0, 0, 0]
      const game = [-t[0], t[1], t[2]]
      const want = toGame(at)
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(game[i] - want[i]) < 1e-4, `pt_${key} at ${game}, want ${want}`)
    }
  })
}
