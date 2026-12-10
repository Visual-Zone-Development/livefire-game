// A team-coloured rim light on soldiers: a faint glow along their edges (where the surface turns away
// from you), so they stand out from the white arena at a glance, as Halo keeps its Spartans readable.
// A material plugin for the soldiers' PBR materials (models.js); it adds to the emissive, so nothing
// else about the material changes. Off in the light tier (look.js): one pow() per pixel, but none needed.
//
//   const rim = addRim(material, [r, g, b], { power: 3 })   rim.isEnabled = false to switch it off
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase'

class RimPlugin extends MaterialPluginBase {
  constructor(material, color, power) {
    super(material, 'TeamRim', 200, { TEAM_RIM: false })
    this.color = color
    this.power = power
    this._on = false
    this.isEnabled = true
  }
  get isEnabled() {
    return this._on
  }
  set isEnabled(on) {
    if (this._on === on) return
    this._on = on
    this.markAllDefinesAsDirty()
    this._enable(on)
  }
  prepareDefines(defines) {
    defines.TEAM_RIM = this._on
  }
  getClassName() {
    return 'RimPlugin'
  }
  getUniforms() {
    return {
      ubo: [
        { name: 'teamRimColor', size: 3, type: 'vec3' },
        { name: 'teamRimPower', size: 1, type: 'float' }
      ],
      fragment: '#ifdef TEAM_RIM\nuniform vec3 teamRimColor;\nuniform float teamRimPower;\n#endif\n'
    }
  }
  bindForSubMesh(ubo) {
    if (!this._on) return
    ubo.updateFloat3('teamRimColor', this.color[0], this.color[1], this.color[2])
    ubo.updateFloat('teamRimPower', this.power)
  }
  getCustomCode(type) {
    if (type !== 'fragment') return null
    return {
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #ifdef TEAM_RIM
        finalEmissive += teamRimColor * pow(1.0 - clamp(dot(normalW, viewDirectionW), 0.0, 1.0), teamRimPower);
        #endif
      `
    }
  }
}

export function addRim(material, color, { power = 3 } = {}) {
  return new RimPlugin(material, color, power)
}
