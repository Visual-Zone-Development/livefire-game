// The frag grenade's look, shared by the one in your hand (viewmodel.js) and the ones in flight
// (world.js): a dark metal body, a top cap and lever, and a glowing band that blinks faster as the
// fuse runs down. Built from primitives (no model file), so it costs nothing to load.
//
//   const g = grenadeMesh(scene, { group, halo, bloom })   → { root, setFuse(left0to1, t), dispose() }
//   halo: a soft glow round it that pulses with the band, so one in flight reads from across the map
//   bloom: how strongly the band glows in the glow pass (1 in the world; the one in your hand is right
//          by the eye, where a full glow floods the screen orange)

import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { fuseBlink } from './grenade-look.js'
import { radialTexture } from './textures.js'

const shared = new WeakMap() // scene → materials

function materials(scene) {
  let m = shared.get(scene)
  if (m) return m
  const body = new StandardMaterial('nade-body', scene)
  body.diffuseColor = new Color3(0.16, 0.17, 0.16)
  body.specularColor = new Color3(0.35, 0.35, 0.35)
  body.specularPower = 48
  const metal = new StandardMaterial('nade-metal', scene)
  metal.diffuseColor = new Color3(0.42, 0.43, 0.44)
  metal.specularColor = new Color3(0.6, 0.6, 0.6)
  const haloTex = radialTexture(scene, 'nade-halo', 64, [[0, 'rgba(255,255,255,0.9)'], [0.3, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']])
  m = { body, metal, haloTex }
  shared.set(scene, m)
  return m
}

export function grenadeMesh(scene, { group = 0, size = 1, halo = false, bloom = 1 } = {}) {
  const { body, metal, haloTex } = materials(scene)
  const root = new TransformNode('nade', scene)
  const parts = []
  const add = (mesh, mat) => {
    mesh.material = mat
    mesh.parent = root
    mesh.isPickable = false
    mesh.renderingGroupId = group
    parts.push(mesh)
    return mesh
  }
  const s = 0.1 * size
  const shell = add(CreateSphere('nade-shell', { diameter: s, segments: 10 }, scene), body)
  shell.scaling.set(0.92, 1.1, 0.92)
  const cap = add(CreateCylinder('nade-cap', { diameter: s * 0.42, height: s * 0.22, tessellation: 10 }, scene), metal)
  cap.position.y = s * 0.58
  const lever = add(CreateBox('nade-lever', { width: s * 0.14, height: s * 0.75, depth: s * 0.06 }, scene), metal)
  lever.position.set(s * 0.47, s * 0.22, 0)
  lever.rotation.z = -0.18
  // the band glows on its own (its own material, so each grenade blinks on its own fuse)
  const glow = new StandardMaterial('nade-band', scene)
  glow.diffuseColor = new Color3(0, 0, 0)
  glow.emissiveColor = new Color3(1, 0.45, 0.15)
  glow.disableLighting = true
  glow.metadata = { halo: bloom } // look.js scales the glow pass by it
  const band = add(CreateTorus('nade-band', { diameter: s * 0.93, thickness: s * 0.11, tessellation: 18 }, scene), glow)
  band.position.y = s * 0.05
  // the halo: one camera-facing plane, unlit and additive (cheap enough for the light tier)
  let haloMat = null
  let haloMesh = null
  if (halo) {
    haloMat = new StandardMaterial('nade-halo', scene)
    haloMat.diffuseColor = new Color3(0, 0, 0)
    haloMat.specularColor = new Color3(0, 0, 0)
    haloMat.emissiveColor = new Color3(1, 0.45, 0.15)
    haloMat.opacityTexture = haloTex
    haloMat.disableLighting = true
    haloMat.alphaMode = 1 // additive
    haloMat.disableDepthWrite = true
    haloMat.metadata = { halo: 1 } // its bloom (look.js): the glow pass ignores alpha, so setFuse turns it down by hand
    haloMesh = add(CreatePlane('nade-halo', { size: s * 7 }, scene), haloMat)
    haloMesh.billboardMode = Mesh.BILLBOARDMODE_ALL
  }
  return {
    root,
    /** left: the share of the fuse still to burn (1 just thrown, 0 about to go). Blinks faster near the end. near: how much of its halo and glow shows (grenade-look.js nearFade). */
    setFuse(left, t, near = 1) {
      const b = fuseBlink(left, t)
      glow.emissiveColor.set(b.on ? 1 : 0.35, b.on ? 0.5 : 0.16, b.on ? 0.18 : 0.05)
      glow.metadata.halo = bloom * near // right by your eye, its bloom washed the whole screen orange
      if (haloMesh) {
        haloMat.alpha = b.halo * near
        haloMat.metadata.halo = near // just thrown, right by your eye, the halo's bloom filled the screen with orange
        haloMesh.scaling.setAll(b.size)
      }
    },
    dispose() {
      for (const p of parts) p.dispose()
      glow.dispose()
      haloMat?.dispose()
      root.dispose()
    }
  }
}
