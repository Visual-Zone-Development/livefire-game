// The glove fabric and sleeve share their textures with other soldiers. Only
// the local arms get a shield uniform, including the rigid plates over them.
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase'
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial'
import { SerializationHelper } from '@babylonjs/core/Misc/decorators.serialization'

class ArmShield extends MaterialPluginBase {
  constructor(material, pulse) {
    super(material, 'ArmShield', 215, {})
    this.pulse = pulse
    this.pbr = material instanceof PBRMaterial
    this._enable(true)
  }

  getUniforms() {
    return {
      ubo: [{ name: 'armPower', size: 1, type: 'float' }],
      fragment: 'uniform float armPower;\n'
    }
  }

  bindForSubMesh(ubo) {
    ubo.updateFloat('armPower', this.pulse.power)
  }

  getCustomCode(type) {
    // Use rest coordinates so the cells stay on the glove as the fingers bend.
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: 'varying vec2 vArmGrid;',
      CUSTOM_VERTEX_MAIN_BEGIN: 'vArmGrid = vec2(position.z + position.x * 0.36, position.y + position.x * 0.72) * 62.0;'
    }
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: 'varying vec2 vArmGrid;',
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
        if (armPower > 0.001) {
          vec2 period = vec2(1.0, 1.73205);
          vec2 a = mod(vArmGrid, period) - 0.5 * period;
          vec2 b = mod(vArmGrid + 0.5 * period, period) - 0.5 * period;
          vec2 cell = abs(dot(a,a) < dot(b,b) ? a : b);
          float edge = max(cell.x, dot(cell, vec2(0.5, 0.866025)));
          float line = smoothstep(0.36, 0.48, edge);
          vec3 arc = vec3(0.04, 0.42, 0.84) + line * vec3(0.46, 0.74, 0.86);
          ${this.pbr ? 'finalColor' : 'color'}.rgb += arc * armPower;
        }
      `
    }
  }
}

export function armSurface(scene, limbs, plate, wrist) {
  const pulse = { power: 0 }
  new ArmShield(plate, pulse)
  const copies = new Map()
  for (const limb of Object.values(limbs)) {
    const root = wrist ? limb.fore : limb.node
    for (const mesh of root.getChildMeshes()) {
      const source = mesh.material
      if (!(source instanceof PBRMaterial)) continue
      if (!copies.has(source)) {
        const name = 'fp-shield-' + source.name
        const copy = SerializationHelper.Instanciate(() => new PBRMaterial(name, scene), source)
        copy.id = copy.name = name
        new ArmShield(copy, pulse)
        copies.set(source, copy)
      }
      mesh.material = copies.get(source)
    }
  }
  return {
    pulse,
    dispose() {
      for (const copy of copies.values()) copy.dispose()
    }
  }
}
