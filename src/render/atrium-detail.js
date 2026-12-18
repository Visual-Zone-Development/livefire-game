import { atriumLayout } from './atrium-layout.js'
import { MAPS } from '../core/maps.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'

const sheet = new URL('../../assets/maps/atrium-panels.webp', import.meta.url).href

export function atriumDetails(scene, parent) {
  const mesh = new Mesh('atrium-panels', scene)
  mesh.parent = parent
  const data = Object.assign(new VertexData(), atriumLayout(MAPS.atrium))
  data.applyToMesh(mesh)
  const mat = (mesh.material = new StandardMaterial('Atrium paint', scene))
  mat.zOffset = -1
  mat.disableLighting = true
  mat.emissiveColor = Color3.White()
  mat.diffuseTexture = new Texture(sheet, scene)
  mat.backFaceCulling = false
  mesh.isPickable = false
  mesh.freezeWorldMatrix()
  return mesh
}
