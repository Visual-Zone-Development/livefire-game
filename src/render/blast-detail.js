import '@babylonjs/core/Meshes/instancedMesh'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Effect } from '@babylonjs/core/Materials/effect'
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess'
import { moveFragment } from './combat-feel.js'

Effect.ShadersStore.livefireHeatFragmentShader = `
  precision highp float;
  varying vec2 vUV;
  uniform sampler2D textureSampler;
  uniform vec4 plume;
  uniform float age;
  void main() {
    vec2 p = (vUV - plume.xy) / plume.zw;
    float mask = 1.0 - smoothstep(0.05, 1.0, dot(p,p));
    float drift = p.y * 26.0 - age * 32.0;
    vec2 bend = vec2(sin(drift + 2.0 * sin(p.x * 14.0)), cos(p.x * 19.0 + drift));
    vec2 uv = vUV + plume.zw * bend * (0.012 * mask * (1.0 - age));
    gl_FragColor = texture2D(textureSampler, clamp(uv, 0.0, 1.0));
  }`

// High only. Reuse the geometry across blasts and attach the screen pass only
// during the brief heat pulse of the most recent visible detonation.
export class BlastDetail {
  chips = []
  age = 1
  attached = null

  constructor(scene, map, high) {
    this.scene = scene
    this.map = map
    this.high = high
  }

  burst(pos, scale) {
    if (!this.high()) return
    this.center = pos.clone()
    this.scale = scale
    this.age = 0
    const offset = Math.random() * 6.28
    for (let i = 0; i < 14; i++) {
      if (!this.chips[i]) {
        if (!this.base) {
          this.base = CreateBox('blast-chip', { size: 1 }, this.scene)
          this.base.material = new StandardMaterial('blast-chip', this.scene)
          this.base.material.diffuseColor.set(0.18, 0.14, 0.11)
          this.base.material.specularColor.set(0.12, 0.1, 0.08)
        }
        const mesh = i ? this.base.createInstance('blast-chip') : this.base
        mesh.isPickable = false
        this.chips.push({ mesh })
      }
      const chip = this.chips[i]
      const a = offset + i * 2.4
      const speed = (2 + Math.random() * 5) * scale
      chip.p = pos.asArray()
      chip.v = [Math.sin(a) * speed, 2 + Math.random() * 5, Math.cos(a) * speed]
      chip.bounces = 0
      chip.size = (0.035 + Math.random() * 0.06) * scale
      chip.life = 0.8 + Math.random() * 0.5
      chip.mesh.setEnabled(true)
    }
  }

  clear() {
    this.center = null
    this.age = 1
    for (const c of this.chips) {
      c.life = 0
      c.mesh.setEnabled(false)
    }
    this.detach()
  }

  detach() {
    this.attached?.detachPostProcess(this.heat)
    this.attached = null
  }

  update(dt) {
    if (!this.center) return
    const map = this.map()
    if (!map || !this.high()) return this.clear()
    let active = false
    for (const c of this.chips) {
      if (c.life <= 0) continue
      c.life -= dt
      if (c.life <= 0) {
        c.mesh.setEnabled(false)
        continue
      }
      active = true
      moveFragment(c, map, dt)
      const size = c.size * Math.min(1, c.life / 0.15)
      c.mesh.position.set(...c.p)
      c.mesh.scaling.set(size, size * 0.44, size * 0.68)
      c.mesh.rotation.x += dt * 13
      c.mesh.rotation.z += dt * c.v[0] * 3
    }
    this.age = Math.min(1, this.age + dt / 0.58)
    if (this.age >= 1) {
      if (!active) this.center = null
      return this.detach()
    }
    const camera = this.scene.activeCamera
    const source = this.center.add(new Vector3(0, 0.42 + this.age * 1.25, 0))
    const view = Vector3.TransformCoordinates(source, camera.getViewMatrix())
    if (view.z < 2 || !map.clear(camera.position.asArray(), source.asArray())) return this.detach()
    const projection = camera.getProjectionMatrix()
    const ndc = Vector3.TransformCoordinates(view, projection)
    if (Math.abs(ndc.x) > 1.3 || Math.abs(ndc.y) > 1.3) return this.detach()
    if (!this.heat) {
      this.heat = new PostProcess('blast-heat', 'livefireHeat', ['plume', 'age'], null, 1, null, 2, this.scene.getEngine())
      this.heat.onApply = effect => {
        effect.setFloat4('plume', ...this.plume)
        effect.setFloat('age', this.age)
      }
    }
    const radius = this.scale * 0.95 / view.z
    this.plume = [(ndc.x + 1) / 2, (ndc.y + 1) / 2, radius * projection.m[0], radius * projection.m[5]]
    if (this.attached !== camera) {
      this.detach()
      camera.attachPostProcess(this.heat)
      this.attached = camera
    }
  }
}
