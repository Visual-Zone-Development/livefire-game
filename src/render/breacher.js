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
        float glassCoverage(vec3 paint) {
          float dark = 1.0 - smoothstep(0.009, 0.035, max(paint.r,max(paint.g,paint.b)));
          float front = smoothstep(0.055,0.088,vSuitRest.z) * (1.0-smoothstep(0.084,0.101,abs(vSuitRest.x)));
          float chin = smoothstep(1.593,1.607,vSuitRest.y);
          return dark * front * chin * (1.0-smoothstep(1.683,1.696,vSuitRest.y));
        }
      `,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
        float glass = glassCoverage(surfaceAlbedo);
        float paint = smoothstep(0.04,0.23,max(surfaceAlbedo.r,surfaceAlbedo.b) - surfaceAlbedo.g);
        // Fine diagonal weave, fading before it can alias on distant figures.
        float thread = dot(vSuitRest,vec3(155.,260.,125.));
        float nearCloth = 1.0-smoothstep(0.23,0.5,fwidth(thread));
        float weave = nearCloth * sin(6.2831853*thread);
        surfaceAlbedo *= mix(0.74+0.13*weave,0.94,paint);
        // Keep the original suit at (0,0) neutral, including the last mip.
        // Use projected area so narrow bevels retain a glint up close.
        vec2 du = dFdx(vPlate), dv = dFdy(vPlate);
        float visible = 1.0 - smoothstep(0.0008,0.006,abs(du.x*dv.y-du.y*dv.x));
        plateDetail = texture2D(plateSampler, vPlate).rgb * step(0.001,vPlate.x) * visible;
        surfaceAlbedo = mix(surfaceAlbedo,vec3(0.38,0.42,0.46),plateDetail.r);
        surfaceAlbedo = mix(surfaceAlbedo,vec3(0.83,0.85,0.77),plateDetail.g);
        surfaceAlbedo *= 1.0-plateDetail.b;
      `,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
        float coating = smoothstep(0.04,0.23,max(surfaceAlbedo.r,surfaceAlbedo.b)-surfaceAlbedo.g);
        float lens = glassCoverage(surfaceAlbedo);
        metallicRoughness.g = mix(mix(0.88,clamp(metallicRoughness.g*0.72,0.38,0.63),coating),0.26,lens);
        metallicRoughness.r = mix(mix(0.02,0.21,coating),0.72,plateDetail.r);
        metallicRoughness.g = mix(metallicRoughness.g,0.36,plateDetail.r);
      `,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        // A cool sky over a darker ground reflected in the curved faceplate.
        vec3 ray = reflect(-viewDirectionW,normalW);
        float edge = 1.0-clamp(dot(viewDirectionW,normalW),0.0,1.0);
        float key = max(0.0,dot(ray,normalize(vec3(-0.45,0.83,0.33))));
        finalEmissive += (1.0-glass)*vec3(0.68,0.81,1.0)*(0.115*edge*edge+0.22*pow(key,22.0));
        finalEmissive += plateDetail.r * vec3(0.16,0.19,0.22) * (0.6+key);
        float horizon = (vSuitRest.y-1.636)*12.0 + 0.24*ray.y + 8.0*vSuitRest.x*vSuitRest.x;
        float skyBand = smoothstep(-0.12,0.25,horizon);
        float glint = 1.0-smoothstep(0.0,0.085,abs(horizon-0.19));
        #ifdef BREACHER_BLUE
          vec3 tint = vec3(0.015,0.46,0.78);
        #else
          vec3 tint = vec3(0.92,0.34,0.032);
        #endif
        finalEmissive += glass*(tint*(0.11+0.77*skyBand)+vec3(0.31,0.37,0.42)*glint);
      `
    }
  }
}
