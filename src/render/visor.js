// The glow on a soldier's visor (soldier-looks.js): a brow line and two side lines drawn on the
// black visor glass in the team's visor colour, over a fainter glow across the whole glass. A plugin on the soldiers' PBR materials; it works
// in the model's rest space (the vertex position before the skeleton moves it), so the lines stay
// on the glass however the head turns. A few multiplies per pixel: it stays on in the light tier.
//
//   addVisor(material, [r, g, b], VISOR, { ...CHEST_LIGHT, rgb })   // also draws the chest light
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase'

class VisorPlugin extends MaterialPluginBase {
  constructor(material, colour, shape, chest) {
    super(material, 'Visor', 205, { VISOR_GLOW: false })
    this.colour = colour
    this.shape = shape
    this.chest = chest // { y, r, front, glow, rgb }
    this._enable(true)
  }
  prepareDefines(defines) {
    defines.VISOR_GLOW = true
  }
  getClassName() {
    return 'VisorPlugin'
  }
  getUniforms() {
    return {
      ubo: [
        { name: 'visorColour', size: 4, type: 'vec4' }, // rgb, glow
        { name: 'visorShape', size: 4, type: 'vec4' }, // brow, chin, half, taper
        { name: 'visorEdge', size: 4, type: 'vec4' }, // width, halo, front, dark
        { name: 'visorFill', size: 1, type: 'float' },
        { name: 'visorBox', size: 4, type: 'vec4' }, // above, below, past the ends
        { name: 'chestLight', size: 4, type: 'vec4' }, // y, radius, front, glow
        { name: 'chestColour', size: 4, type: 'vec4' }
      ],
      fragment: '#ifdef VISOR_GLOW\nuniform vec4 visorColour;\nuniform vec4 visorShape;\nuniform vec4 visorEdge;\nuniform float visorFill;\nuniform vec4 visorBox;\nuniform vec4 chestLight;\nuniform vec4 chestColour;\n#endif\n'
    }
  }
  bindForSubMesh(ubo) {
    const { colour: c, shape: s } = this
    ubo.updateFloat4('visorColour', c[0], c[1], c[2], s.glow)
    ubo.updateFloat4('visorShape', s.brow, s.chin, s.half, s.taper)
    ubo.updateFloat4('visorEdge', s.width, s.halo, s.front, s.dark)
    ubo.updateFloat('visorFill', s.fill)
    ubo.updateFloat4('visorBox', s.top, s.below, s.side, 0)
    const ch = this.chest
    ubo.updateFloat4('chestLight', ch.y, ch.r, ch.front, ch.glow)
    ubo.updateFloat4('chestColour', ch.rgb[0], ch.rgb[1], ch.rgb[2], 0)
  }
  getCustomCode(type) {
    if (type === 'vertex') {
      return {
        CUSTOM_VERTEX_DEFINITIONS: '#ifdef VISOR_GLOW\nvarying vec3 vVisorRest;\n#endif\n',
        CUSTOM_VERTEX_MAIN_BEGIN: '#ifdef VISOR_GLOW\nvVisorRest = position;\n#endif\n'
      }
    }
    if (type !== 'fragment') return null
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: '#ifdef VISOR_GLOW\nvarying vec3 vVisorRest;\n#endif\n',
      // is this texel visor glass? (read before the lighting changes the colour)
      '!vec3 surfaceAlbedo=albedoOpacityOut\\.surfaceAlbedo;': `vec3 surfaceAlbedo=albedoOpacityOut.surfaceAlbedo;
        #ifdef VISOR_GLOW
        float visorGlass = (1.0 - smoothstep(visorEdge.w * 0.6, visorEdge.w, dot(surfaceAlbedo, vec3(0.333)))) * step(visorEdge.z, vVisorRest.z);
        #endif
      `,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #ifdef VISOR_GLOW
        {
          float vy = vVisorRest.y;
          float vx = abs(vVisorRest.x);
          // the brow line, and a side line that leans in as it drops
          float brow = max(abs(vy - visorShape.x), vx - visorShape.z);
          float sideX = visorShape.z - (visorShape.x - vy) * visorShape.w;
          float side = max(abs(vx - sideX), max(vy - visorShape.x, visorShape.y - vy));
          float d = min(brow, side);
          // only the visor: the helmet's dark crown patch and neck are glass-dark too
          float inBox = step(visorShape.y - visorBox.y, vy) * step(vy, visorShape.x + visorBox.x) * step(vx, visorShape.z + visorBox.z);
          float line = 1.0 - smoothstep(visorEdge.x, visorEdge.x * 1.8, d);
          float halo = 0.35 * (1.0 - smoothstep(0.0, visorEdge.y, d));
          finalEmissive += visorColour.rgb * visorColour.a * visorGlass * inBox * (line + halo + visorFill);
          // the chest light: a disc on the front of the chest plate
          float disc = 1.0 - smoothstep(chestLight.y * 0.75, chestLight.y, length(vec2(vVisorRest.x, vy - chestLight.x)));
          finalEmissive += chestColour.rgb * chestLight.w * disc * step(chestLight.z, vVisorRest.z);
        }
        #endif
      `
    }
  }
}

export function addVisor(material, colour, shape, chest) {
  return new VisorPlugin(material, colour, shape, chest)
}
