// The Breacher has one baked material. Separate glass, paint and fabric
// before lighting, using the original paint and the unskinned helmet position.
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase'

export class BreacherFinish extends MaterialPluginBase {
  constructor(material, team, detail) {
    super(material, 'BreacherFinish', 202, { BREACHER_BLUE: false })
    this.detail = detail
    this.blue = team === 'blue'
    this._enable(true)
  }

  prepareDefines(defines) {
    defines.BREACHER_BLUE = this.blue
  }

  getAttributes(attributes) {
    if (!attributes.includes('uv2')) attributes.push('uv2')
  }
  getSamplers(samplers) {
    samplers.push('plateSampler')
  }
  isReadyForSubMesh() {
    return this.detail.isReadyOrNotBlocking()
  }
  getActiveTextures(active) {
    active.push(this.detail)
  }
  hasTexture(texture) {
    return texture === this.detail
  }
  bindForSubMesh(ubo) {
    ubo.setTexture('plateSampler', this.detail)
  }

  getCustomCode(type) {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: `
        #ifndef UV2
        attribute vec2 uv2;
        #endif
        varying vec2 vPlate;
        varying vec3 vSuitRest;
      `,
      CUSTOM_VERTEX_MAIN_BEGIN: 'vSuitRest = position; vPlate = uv2;'
    }
    if (type !== 'fragment') return null
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        varying vec3 vSuitRest;
        uniform sampler2D plateSampler;
        varying vec2 vPlate;
        vec3 plateDetail;
        float steel, grain;
        // Filter in screen space, but anchor the grain to the unposed suit.
        float threadBand(float t) {
          return sin(6.2831853*t)*(1.0-smoothstep(0.20,0.48,fwidth(t)));
        }
        float glassCoverage(vec3 paint) {
          float dark = 1.0 - smoothstep(0.009, 0.035, max(paint.r,max(paint.g,paint.b)));
          float front = smoothstep(0.055,0.088,vSuitRest.z) * (1.0-smoothstep(0.084,0.101,abs(vSuitRest.x)));
          // Sweep the gasket up at the cheeks, keeping the jaw hardware opaque.
          float chin = smoothstep(1.601,1.608,vSuitRest.y - 0.028*smoothstep(0.034,0.079,abs(vSuitRest.x)));
          return (1.0-step(-0.5,vPlate.x)) * dark * front * chin * (1.0-smoothstep(1.683,1.696,vSuitRest.y));
        }
      `,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
        float glass = glassCoverage(surfaceAlbedo);
        float paint = smoothstep(0.04,0.23,max(surfaceAlbedo.r,surfaceAlbedo.b) - surfaceAlbedo.g);
        float original = 1.0-step(-0.5,vPlate.x);
        float cloth = original*(1.0-paint)*(1.0-glass);
        float warp = threadBand(dot(vSuitRest,vec3(86.,145.,77.)));
        float weft = threadBand(dot(vSuitRest,vec3(-86.,145.,-77.)));
        // Pull the paint toward a cooler lacquer on the large planes.
        // Leave the textile, visor and stencilled hardware separate.
        float undercoat = dot(surfaceAlbedo,vec3(0.27,0.53,0.20));
        surfaceAlbedo = mix(surfaceAlbedo,undercoat*vec3(0.80,0.91,1.0),0.18*paint);
        surfaceAlbedo *= mix(0.94,0.69+0.09*warp+0.06*weft,cloth);
        // Keep the original suit at (-1,-1) neutral, including the last mip.
        // Use projected area so narrow bevels retain a glint up close.
        vec2 du = dFdx(vPlate), dv = dFdy(vPlate);
        float visible = 1.0 - smoothstep(0.0008,0.006,abs(du.x*dv.y-du.y*dv.x));
        plateDetail = texture2D(plateSampler, vPlate).rgb * step(0.001,vPlate.x) * visible;
        float hardware = (1.0-step(0.001,vPlate.x))*step(0.5,vPlate.y);
        steel = max(hardware,plateDetail.r);
        grain = threadBand(dot(vSuitRest,vec3(9.,231.,13.)));
        surfaceAlbedo = mix(surfaceAlbedo,vec3(0.38,0.42,0.46),plateDetail.r);
        surfaceAlbedo *= 1.0+steel*0.12*grain;
        surfaceAlbedo = mix(surfaceAlbedo,vec3(0.83,0.85,0.77),plateDetail.g);
        surfaceAlbedo *= 1.0-plateDetail.b;
      `,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
        float coating = smoothstep(0.04,0.23,max(surfaceAlbedo.r,surfaceAlbedo.b)-surfaceAlbedo.g);
        float lens = glassCoverage(surfaceAlbedo);
        metallicRoughness.g = mix(mix(0.88,clamp(metallicRoughness.g*0.64,0.34,0.54),coating),0.26,lens);
        metallicRoughness.r = mix(mix(0.02,0.31,coating),0.74,steel);
        metallicRoughness.g = mix(metallicRoughness.g,0.35+0.09*grain,steel);
      `,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        // A cool sky over a darker ground reflected in the curved faceplate.
        vec3 ray = reflect(-viewDirectionW,normalW);
        float edge = 1.0-clamp(dot(viewDirectionW,normalW),0.0,1.0);
        float key = max(0.0,dot(ray,normalize(vec3(-0.45,0.83,0.33))));
        float sky = smoothstep(-0.18,0.48,ray.y);
        float satin = (0.055+0.11*sky)*edge*edge+0.26*pow(key,28.0);
        float metal = 0.045+0.16*sky+0.27*pow(key,44.0)+0.11*edge*edge;
        finalEmissive += (1.0-glass)*vec3(0.68,0.81,1.0)*mix(satin*(1.0-0.75*cloth),metal,steel);
        // At range the paint and undersuit merge into the same dark pixels.
        // Recover the team colour on armour edges using existing lighting terms.
        float distant = 1.0 - smoothstep(0.035, 0.12, gl_FragCoord.w);
        #ifdef BREACHER_BLUE
          vec3 teamFill = vec3(0.035,0.27,0.70);
        #else
          vec3 teamFill = vec3(0.70,0.105,0.04);
        #endif
        finalEmissive += teamFill*distant*(1.0-glass)*(0.035 + 0.17*paint + 0.54*edge*edge);
        float horizon = (vSuitRest.y-1.636)*12.0 + 0.13*ray.y + 9.0*vSuitRest.x*vSuitRest.x;
        float skyBand = smoothstep(-0.12,0.25,horizon);
        float glint = 0.38*(1.0-smoothstep(0.0,0.115,abs(horizon-0.19)));
        float browShade = 1.0-0.64*smoothstep(1.663,1.688,vSuitRest.y);
        float reflection = pow(key,38.0) + 0.24*edge*edge;
        #ifdef BREACHER_BLUE
          vec3 tint = vec3(0.015,0.46,0.78);
        #else
          vec3 tint = vec3(0.92,0.34,0.032);
        #endif
        finalEmissive += glass*browShade*(tint*(0.12+0.84*skyBand)+vec3(0.36,0.41,0.47)*(glint+reflection));
      `
    }
  }
}
