import { drillyardLayout } from './drillyard-layout.js'
import { atriumLayout } from './atrium-layout.js'
import { MAPS } from '../core/maps.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'

const sheets = {
  atrium: new URL('../../assets/maps/atrium-panels.webp', import.meta.url).href,
  drillyard: new URL('../../assets/maps/drillyard-panels.webp', import.meta.url).href
}

// A single static draw for all painted details on a map.
export function mapPanels(scene, parent, name) {
  if (!sheets[name]) return null
  const layout = name === 'atrium' ? atriumLayout(MAPS.atrium) : drillyardLayout()
  const mesh = new Mesh(name + '-panels', scene)
  mesh.parent = parent
  const data = Object.assign(new VertexData(), layout)
  data.applyToMesh(mesh)
  const mat = (mesh.material = new StandardMaterial(name + ' paint', scene))
  mat.zOffset = -1
  mat.disableLighting = true
  mat.emissiveColor = Color3.White()
  mat.diffuseTexture = new Texture(sheets[name], scene)
  mat.backFaceCulling = false
  mesh.isPickable = false
  mesh.freezeWorldMatrix()
  return mesh
}
