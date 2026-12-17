// Three static batches shared by both approaches, including the arena reflection pass.
import { bastionLayout } from './bastion-layout.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Constants } from '@babylonjs/core/Engines/constants'
import { Color3 } from '@babylonjs/core/Maths/math.color'

const INK = '#414957'
const PAINT = '#efe8d6'
const AMBER = '#dc9848'

// One mipmapped sheet. Leave a transparent gutter between strips.
function sheet(scene) {
  const texture = new DynamicTexture('bastion-print', 1024, scene, true)
  const c = texture.getContext()
  const rect = (colour, x, y, w, h) => {
    c.fillStyle = colour
    c.fillRect(x, y, w, h)
  }
  const ticks = (x, y, count, colour) => {
    c.save()
    c.translate(x, y)
    c.transform(1, 0, -0.55, 1, 0, 0)
    for (let i = 0; i < count; i++) rect(colour, i * 54, 0, 36, 38)
    c.restore()
  }
  for (let i = 0; i < 2; i++) {
    const x = 512 * i
    c.fillStyle = INK
    c.font = '900 270px sans-serif'
    c.fillText('0' + (i + 1), x + 44, 242, 405)
    rect(INK, x + 58, 271, 190, 38)
    ticks(x + 288, 271, 3, INK)
  }
  // Recess with a dark upper lip, a brushed lower edge and a separate luminous insert.
  rect('#697483', 16, 368, 992, 108)
  rect('#242935', 16, 368, 992, 94)
  rect('#10131a', 66, 385, 892, 60)
  rect('#aa896c', 86, 436, 852, 7)
  for (const x of [34, 970]) rect('#808893', x, 402, 20, 20)
  // Ramp edge and landing stripes.
  rect(INK, 6, 514, 1012, 94)
  rect(PAINT, 6, 546, 1012, 42)
  rect(PAINT, 6, 648, 1012, 42)
  rect(PAINT, 6, 710, 1012, 14)
  ticks(60, 774, 18, AMBER)
  // Split chevrons on the Core plinth.
  for (const sign of [-1, 1]) {
    c.save()
    c.translate(512, 862)
    c.scale(sign, 1)
    c.transform(1, 0.37, 0, 1, 0, 0)
    rect(INK, 10, 0, 204, 43)
    rect(INK, 10, 63, 204, 14)
    c.restore()
  }
  // Slotted service panel beside the approach.
  rect('#515961', 10, 869, 210, 123)
  rect('#303741', 14, 873, 202, 115)
  for (let y = 887; y < 980; y += 19) {
    rect('#737983', 27, y, 176, 5)
    rect('#161b24', 27, y + 5, 176, 9)
  }
  texture.hasAlpha = true
  texture.anisotropicFilteringLevel = 8
  texture.update(false)
  return texture
}

// A narrow linear source spreads out and fades away from its housing.
function spillTexture(scene) {
  const size = 128
  const tex = new DynamicTexture('bastion-spill-mask', size, scene, true)
  const ctx = tex.getContext()
  const pixels = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1)
    for (let x = 0; x < size; x++) {
      const u = Math.abs(2 * x / (size - 1) - 1)
      const edge = Math.min(1, (1 - u) / (0.25 + 0.7 * v))
      const a = edge * edge * (3 - 2 * edge) * (1 - v) ** 3
      pixels.data.set([255, 255, 255, Math.round(255 * a)], (y * size + x) * 4)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  tex.hasAlpha = true
  tex.wrapU = tex.wrapV = DynamicTexture.CLAMP_ADDRESSMODE
  tex.update(false)
  return tex
}

export function bastionDetails(scene, parent) {
  return bastionLayout().map((geometry, i) => {
    const name = ['bastion-markings', 'bastion-inserts', 'bastion-spill'][i]
    const mesh = new Mesh(name, scene)
    Object.assign(new VertexData(), geometry).applyToMesh(mesh)
    const mat = new StandardMaterial(name, scene)
    mesh.material = mat
    mat.disableLighting = true
    mat.backFaceCulling = false
    mat.zOffset = i ? -2 : -1
    if (i === 2) {
      mat.emissiveColor = new Color3(0.64, 0.49, 0.32)
      mat.diffuseTexture = spillTexture(scene)
      mat.useAlphaFromDiffuseTexture = true
      mat.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND
      mat.alphaMode = Constants.ALPHA_ADD
      mat.disableDepthWrite = true
      mat.fogEnabled = false
    } else if (i === 1) {
      mat.emissiveColor = new Color3(1.55, 1.2, 0.84)
      mat.metadata = { halo: 0.55 }
    } else {
      mat.emissiveColor = Color3.White()
      mat.diffuseTexture = sheet(scene)
      mat.useAlphaFromDiffuseTexture = true
      mat.transparencyMode = StandardMaterial.MATERIAL_ALPHATEST
    }
    mesh.parent = parent
    mesh.isPickable = false
    mesh.freezeWorldMatrix()
    return mesh
  })
}
