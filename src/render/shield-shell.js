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
    this.stress = 0
    this.inflate = 0
    this.origin = [0, 0, 0, 0]
    this.wave = [0, 0, 0, 0]
    this._enable(true)
  }
  prepareDefines(defines) {
    defines.SHELL_INFLATE = true
  }
  getClassName() {
    return 'InflatePlugin'
  }
  getUniforms() {
    return { ubo: [{ name: 'shellStress', size: 1, type: 'float' }, { name: 'shellInflate', size: 1, type: 'float' }, { name: 'shellOrigin', size: 4, type: 'vec4' }, { name: 'shellWave', size: 4, type: 'vec4' }],
      fragment: 'uniform float shellStress;\nuniform vec4 shellOrigin;\nuniform vec4 shellWave;\n', vertex: '#ifdef SHELL_INFLATE\nuniform float shellInflate;\n#endif\n' }
  }
  bindForSubMesh(ubo) {
    ubo.updateFloat('shellStress', this.stress)
    ubo.updateFloat('shellInflate', this.inflate)
    ubo.updateFloat4('shellOrigin', ...this.origin)
    ubo.updateFloat4('shellWave', ...this.wave)
  }
  getCustomCode(type) {
    if (type === 'fragment') return { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
      // Wrap a honeycomb around the moving silhouette. Choose the nearest
      // centre of two interleaved grids for a stable cell ID and edge distance.
      vec3 localPos = vPositionW - shellOrigin.xyz;
      vec2 grid = vec2(atan(localPos.z, localPos.x) * 3.81972, localPos.y * 12.0);
      vec2 period = vec2(1.0, 1.73205);
      vec2 aHex = mod(grid, period) - period * 0.5;
      vec2 bHex = mod(grid + period * 0.5, period) - period * 0.5;
      vec2 cell = dot(aHex,aHex) < dot(bHex,bHex) ? aHex : bHex;
      vec2 idHex = grid - cell;
      float rnd = fract(52.982 * fract(dot(idHex, vec2(0.06711, 0.00584))));
      float edgeHex = max(abs(cell.x), dot(abs(cell), vec2(0.5, 0.866025)));
      float seam = smoothstep(0.395, 0.485, edgeHex);
      float energy = 0.0;
      float spark = 0.0;
      if (shellOrigin.w > 0.0) {
        // Light the whole silhouette briefly, then expose the individual cells.
        color.rgb += vec3(0.48, 0.53, 0.58) * (1.0 - smoothstep(0.02, 0.52, shellOrigin.w));
        // The last strike tears through nearby cells first, then the far side.
        float radius = distance(vPositionW, shellWave.xyz);
        float arrival = radius * 0.34 + rnd * 0.19;
        float age = shellOrigin.w - arrival;
        energy = 1.0 - smoothstep(0.0, 0.24, abs(age));
        spark = seam * (0.35 + energy);
        float arc = radius - shellOrigin.w * 2.55 + 0.045 * sin(grid.x * 3.6) + 0.035 * sin(grid.x * 7.0);
        spark += 1.5 * (1.0 - smoothstep(0.004, 0.03, abs(arc)));
        color.a *= 1.0 - smoothstep(0.01, 0.15, age);
      } else if (shellWave.w != 0.0) {
        float t = abs(shellWave.w);
        float d = shellWave.w > 0.0 ? distance(vPositionW, shellWave.xyz) - (0.055 + 0.87*t)
                                    : localPos.y - (2.45*t - 0.25);
        d += 0.065 * (rnd - 0.5);
        energy = 1.0 - smoothstep(0.015, 0.12, abs(d));
        spark = seam * (1.0 - smoothstep(0.02, 0.36, abs(d + 0.1)));
        if (shellWave.w > 0.0) {
          // Keep the first white flash on the struck plate. A second,
          // dimmer crest follows it out across the neighbouring cells.
          float radius = d + 0.055 + 0.87*t;
          float contact = 1.0 - smoothstep(0.03, 0.16, radius);
          float echo = 1.0 - smoothstep(0.0, 0.065, abs(d + 0.20));
          energy = (energy + echo * 0.48) * (1.0 - 0.62*t);
          spark += contact * 1.85 * (1.0 - smoothstep(0.0, 0.54, t));
          float reach = 1.0 - smoothstep(0.17, 0.52 + 0.4*shellStress, radius);
          color.rgb = color.rgb * (0.56 + 0.44*reach) + vEmissiveColor * reach * (0.62 - 0.48*t);
        }
      }
      if (shellOrigin.w == 0.0 && shellWave.w >= 0.0)
        spark += seam * shellStress * smoothstep(0.20, 1.0, shellStress + 0.42 * rnd) * 0.49;
      // Retain the team's hue in the moving wave. Only the cell seams
      // and the contact itself burn towards white.
      vec3 charge = vEmissiveColor * 1.65;
      color.rgb = color.rgb * 0.54 + charge * energy
                  + (charge + vec3(0.46)) * spark;
    ` }
    return { CUSTOM_VERTEX_UPDATE_POSITION: '\n#if defined(SHELL_INFLATE) && defined(NORMAL)\npositionUpdated += normalUpdated * shellInflate;\n#endif\n' }
  }
}

export class ShieldShell {
  constructor(rig, glow) {
    this.root = rig.root
    const scene = rig.scene
    const S = TUNING.hitFeel.shell
    const mat = (this.material = new StandardMaterial(`shield-shell-${rig.team}`, scene))
    mat.disableLighting = true
    mat.diffuseColor = Color3.Black()
    mat.specularColor = Color3.Black()
    mat.emissiveColor = Color3.White()
    mat.alpha = 0
    // A full-strength break still has transparent gaps between surviving cells.
    mat.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND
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
  set(level, { colour, swell = 0, near = true, wave }) {
    const S = TUNING.hitFeel.shell
    const on = level > 0.01
    this.meshes.forEach((m, i) => m.setEnabled(on && (this.meshes.length === 1 || (i === 0) === near)))
    this.level = level
    if (!on) return
    const p = this.root.position
    const origin = this.inflate.origin
    origin[0] = p.x
    origin[1] = p.y
    origin[2] = p.z
    origin[3] = swell
    const v = this.inflate.wave
    v[3] = 0
    this.inflate.stress = wave?.stress ?? 0
    if (swell > 0) {
      if (wave?.breakOffset) wave.writeOrigin(v, p, this.root.rotation.y, true)
      else {
        v[0] = p.x
        v[1] = p.y + 1.14
        v[2] = p.z
      }
    } else if (wave?.mode === 1) {
      wave.writeOrigin(v, p, this.root.rotation.y, false)
      v[3] = Math.max(0.001, wave.phase)
    } else if (wave?.mode === 2) {
      v[1] = p.y
      v[3] = -wave.phase
    }
    this.material.alpha = Math.min(1, level)
    this.material.emissiveColor.copyFrom(colour)
    this.inflate.inflate = S.inflate * 0.62 + S.swell * swell * 0.44
  }

  dispose() {
    for (const m of this.meshes) m.dispose()
    this.material.dispose()
  }
}
