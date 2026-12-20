// The guns' finish (gun-looks.js), as a plugin on each gun's PBR material: the texture's colour is
// lifted and tinted, the painted stripe (the gun's accent mask, tools/gun_masks.py) is recoloured to
// the gun's accent and glows, and a cool rim keeps a dark gun readable against a dark map.
// One texture sample and one pow() per pixel; the rim goes in the light tier.
//
//   const finish = addGunFinish(material, { mask, accent: [r, g, b], glow, tint, rim })
//   finish.rimOn = false
//
// mask is the painted guns' mask texture, or a number for a gun built from parts (tools/blender/gun_build.py),
// whose stripe is a material of its own: 1 on that material, 0 on the rest (no texture read, no UVs needed).
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase'

class GunFinishPlugin extends MaterialPluginBase {
  constructor(material, { mask, accent, glow, tint, rim }) {
    super(material, 'GunFinish', 210, { GUN_FINISH: false, GUN_MASK_MAP: false, FP_FINISH: false })
    this.mask = mask
    this.accent = accent
    this.glow = glow
    this.tint = tint
    this.rim = rim
    this.rimOn = true
    this._enable(true)
  }
  get #mapped() {
    return typeof this.mask !== 'number'
  }
  prepareDefines(defines, scene, mesh) {
    defines.FP_FINISH = mesh?.renderingGroupId === 1
    defines.GUN_FINISH = true
    defines.GUN_MASK_MAP = this.#mapped
  }
  getClassName() {
    return 'GunFinishPlugin'
  }
  isReadyForSubMesh() {
    return !this.#mapped || this.mask.isReadyOrNotBlocking()
  }
  getSamplers(samplers) {
    samplers.push('gunMaskSampler')
  }
  getActiveTextures(active) {
    if (this.#mapped) active.push(this.mask)
  }
  hasTexture(texture) {
    return texture === this.mask
  }
  getUniforms() {
    return {
      ubo: [
        { name: 'gunTint', size: 3, type: 'vec3' },
        { name: 'gunAccent', size: 4, type: 'vec4' }, // rgb, glow
        { name: 'gunRim', size: 4, type: 'vec4' }, // rgb, power
        { name: 'gunMaskFlat', size: 1, type: 'float' }
      ],
      fragment: '#ifdef GUN_FINISH\nuniform vec3 gunTint;\nuniform vec4 gunAccent;\nuniform vec4 gunRim;\nuniform float gunMaskFlat;\n#endif\n'
    }
  }
  bindForSubMesh(ubo) {
    const { tint, accent, rim } = this
    ubo.updateFloat3('gunTint', tint[0], tint[1], tint[2])
    ubo.updateFloat4('gunAccent', accent[0], accent[1], accent[2], this.glow)
    const k = this.rimOn ? 1 : 0
    ubo.updateFloat4('gunRim', rim.colour[0] * k, rim.colour[1] * k, rim.colour[2] * k, rim.power)
    if (this.#mapped) ubo.setTexture('gunMaskSampler', this.mask)
    else ubo.updateFloat('gunMaskFlat', this.mask)
  }
  getCustomCode(type) {
    if (type !== 'fragment') return null
    return {
      // the sampler is declared here: getUniforms' fragment text is only used without uniform buffers
      CUSTOM_FRAGMENT_DEFINITIONS: '#if defined(GUN_FINISH) && defined(GUN_MASK_MAP)\nuniform sampler2D gunMaskSampler;\n#endif\n',
      // right after the texture's colour is read: grade it, and paint the stripe in the accent
      '!vec3 surfaceAlbedo=albedoOpacityOut\\.surfaceAlbedo;': `vec3 surfaceAlbedo=albedoOpacityOut.surfaceAlbedo;
        #ifdef GUN_FINISH
        #ifdef GUN_MASK_MAP
        float gunMask = texture2D(gunMaskSampler, vMainUV1).r;
        #else
        float gunMask = gunMaskFlat;
        #endif
        surfaceAlbedo = mix(surfaceAlbedo * gunTint, gunAccent.rgb * 0.85, gunMask);
        #endif
      `,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #ifdef GUN_FINISH
        finalEmissive += gunAccent.rgb * gunAccent.a * gunMask;
        float edge = 1.0 - clamp(dot(normalW, viewDirectionW), 0.0, 1.0);
        #if defined(FP_FINISH) && defined(METALLICWORKFLOW)
        // A strip of overhead light travels across the receiver on turns
        // and reloads. Use the baked bevel wear to keep recessed seams dark.
        float metal = reflectivityOut.metallic * (1.0 - gunMask);
        float sky = clamp(0.5 + normalW.y * 0.5, 0.0, 1.0);
        float strip = 1.0 - smoothstep(0.04, 0.34, abs(reflect(-viewDirectionW, normalW).y - 0.56));
        float wear = 0.0;
        #ifdef VERTEXCOLOR
        wear = smoothstep(0.59, 0.94, vColor.r);
        metal *= smoothstep(0.06, 0.51, vColor.r);
        #endif
        finalEmissive += vec3(0.075, 0.095, 0.122) * metal *
          (0.46 * sky * sky + strip * (0.9 + wear) + wear * 1.4 + edge * edge * 0.48);
        finalEmissive += gunRim.rgb * edge * edge * edge * 0.55;
        #else
        finalEmissive += gunRim.rgb * pow(edge, gunRim.a);
        #endif
        #endif
      `
    }
  }
}

export function addGunFinish(material, options) {
  return new GunFinishPlugin(material, options)
}
