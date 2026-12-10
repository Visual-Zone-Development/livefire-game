// The shield shell on a soldier, Halo-style: a copy of their body drawn a few centimetres out along its
// normals in light, brightest at the edges (fresnel), that flares when a shot lands on their shield,
// burns white and swells as it breaks, and isn't there at all once the shield is down. It shares the
// soldier's skeleton, so it follows every pose and a ragdoll. Not built in the light tier (soldiers.js
// falls back to the overlay flash there); built the first time it's needed, then kept.
//
//   const shell = new ShieldShell(rig, glow)   rig: a SoldierRig; glow: the scene's glow layer
//   shell.set(level, { colour, swell, near })  each frame: level 0..1 (0 hides it), swell 0..1 for a pop
//   shell.dispose()
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase'
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters'
import { Constants } from '@babylonjs/core/Engines/constants'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { TUNING } from '../core/tuning.js'

/** Pushes every vertex out along its normal before the skin moves it: the shell stands off the body. */
class InflatePlugin extends MaterialPluginBase {
  constructor(material) {
    super(material, 'ShellInflate', 210, { SHELL_INFLATE: false })
    this.inflate = 0
    this._enable(true)
  }
  prepareDefines(defines) {
    defines.SHELL_INFLATE = true
  }
  getClassName() {
    return 'InflatePlugin'
  }
  getUniforms() {
    return { ubo: [{ name: 'shellInflate', size: 1, type: 'float' }], vertex: '#ifdef SHELL_INFLATE\nuniform float shellInflate;\n#endif\n' }
  }
  bindForSubMesh(ubo) {
    ubo.updateFloat('shellInflate', this.inflate)
  }
  getCustomCode(type) {
    if (type !== 'vertex') return null
    return { CUSTOM_VERTEX_UPDATE_POSITION: '\n#if defined(SHELL_INFLATE) && defined(NORMAL)\npositionUpdated += normalUpdated * shellInflate;\n#endif\n' }
  }
}

export class ShieldShell {
  constructor(rig, glow) {
    const scene = rig.scene
    const S = TUNING.hitFeel.shell
    const mat = (this.material = new StandardMaterial(`shield-shell-${rig.team}`, scene))
    mat.disableLighting = true
    mat.diffuseColor = Color3.Black()
    mat.specularColor = Color3.Black()
    mat.emissiveColor = Color3.White()
    mat.alpha = 0
    mat.alphaMode = Constants.ALPHA_ADD
    mat.disableDepthWrite = true
    mat.backFaceCulling = true
    // bright at the silhouette, a faint film where it faces you: reads as a skin of light, not a tint
    mat.emissiveFresnelParameters = new FresnelParameters({ leftColor: Color3.White(), rightColor: new Color3(S.face, S.face, S.face), power: S.edgePower, bias: 0.05 })
    this.inflate = new InflatePlugin(mat)
    this.meshes = [rig.lod0, rig.lod1].filter(Boolean).map((src, i) => {
      const m = src.clone(`shield-shell-${i}`, src.parent)
      for (const l of m.getLODLevels?.() ?? []) m.removeLODLevel(l.mesh)
      m.material = mat
      m.isPickable = false
      m.setEnabled(false)
      glow?.addExcludedMesh(m) // the glow pass would draw it uninflated, over the body
      return m
    })
    this.level = 0
  }

  /** Show it at level 0..1 (0 hides it), in colour; swell 0..1 pushes it further out (a pop); near: use the close-up body. */
  set(level, { colour, swell = 0, near = true }) {
    const S = TUNING.hitFeel.shell
    const on = level > 0.01
    this.meshes.forEach((m, i) => m.setEnabled(on && (this.meshes.length === 1 || (i === 0) === near)))
    this.level = level
    if (!on) return
    this.material.alpha = Math.min(1, level)
    this.material.emissiveColor.copyFrom(colour)
    this.inflate.inflate = S.inflate + S.swell * swell
  }

  dispose() {
    for (const m of this.meshes) m.dispose()
    this.material.dispose()
  }
}
