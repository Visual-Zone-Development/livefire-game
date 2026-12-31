// How the world looks: image-based light and reflections, the baked map, post-processing, quality.
//
//   const look = new Look(scene, cameras, glow)
//   look.setQuality('high' | 'low')       post-processing on or pared down (Steam Deck: low)
//   look.frame(dt)                        each frame: drops to the light tier if frames stay slow
//   look.setTheme(theme)                  a map's environment style (themes.js): haze, grade, surface tints
//   look.loadMap(name, parent)            → Promise<{ meshes, dispose } | null>: the baked map, if there is one
//   look.blob(parent)                     a soft contact shadow to sit under a soldier
//
// The baked maps come from tools/blender/bake_map.py: one mesh per surface (surf_<surface>), UV 0
// in panel tiles and UV 1 into a lightmap holding light / 4, gamma-encoded. Map surfaces take no
// real-time light: colour = tint × panel texture × lightmap, plus a little reflection of the
// environment (more on the floor), or, on a map whose theme lists what reflects, of the arena itself
// (a cube captured once from its middle). The tints, panel set, gloss and bloom are the map's theme's.
// Emissive trims, lamps and the Core's strips glow at full strength.
import { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture'
import '@babylonjs/core/Materials/Textures/Loaders/envTextureLoader'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { TEAM_COLORS } from '../core/teams.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters'
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration'
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline'
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader'
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { isSoftwareRenderer, createSlowWatch, EASE, PhoneBudget, phoneBuffer, phoneWatch } from './quality.js'
import { radialTexture } from './textures.js'
import { themeOf } from './themes.js'
import { mapPanels } from './map-panels.js'
import { bastionDetails } from './bastion-detail.js'
import { PALETTE } from './palette.js'
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe'
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'

const ENV_URL = new URL('../../assets/env/studio_small_08.env', import.meta.url).href
const TEX = (n) => new URL(`../../assets/textures/${n}.webp`, import.meta.url).href
// Every baked map: its model and lightmap. A map missing here keeps the plain blocks.
const BAKED = {
  bastion: { glb: new URL('../../assets/maps/bastion.glb', import.meta.url).href, lightmap: new URL('../../assets/maps/bastion_lightmap.webp', import.meta.url).href },
  atrium: { glb: new URL('../../assets/maps/atrium.glb', import.meta.url).href, lightmap: new URL('../../assets/maps/atrium_lightmap.webp', import.meta.url).href },
  drillyard: { glb: new URL('../../assets/maps/drillyard.glb', import.meta.url).href, lightmap: new URL('../../assets/maps/drillyard_lightmap.webp', import.meta.url).href },
  circuit: { glb: new URL('../../assets/maps/circuit.glb', import.meta.url).href, lightmap: new URL('../../assets/maps/circuit_lightmap.webp', import.meta.url).href },
  grid: { glb: new URL('../../assets/maps/grid.glb', import.meta.url).href, lightmap: new URL('../../assets/maps/grid_lightmap.webp', import.meta.url).href },
  relay: { glb: new URL('../../assets/maps/relay.glb', import.meta.url).href, lightmap: new URL('../../assets/maps/relay_lightmap.webp', import.meta.url).href },
  range: { glb: new URL('../../assets/maps/range.glb', import.meta.url).href, lightmap: new URL('../../assets/maps/range_lightmap.webp', import.meta.url).href }
}
/**
 * Per surface: which panel texture, how much the environment reflects in it. The tint comes from
 * the map's theme (theme.surfaces), and so does the lightmap's level: the lightmap stores
 * (light / 4) ^ (1 / 2.2), and theme.grade.level brings it back (it is the exposure knob).
 * 'dark' is the kit's frame: the skirt, end posts and cap of a block; 'deck' is what you walk on
 * above the floor (platform and catwalk tops, ramp slopes); 'outer' is the arena's outer wall.
 */
const SURFACES = {
  white: { panel: 'wall', reflect: 0.15 },
  grey: { panel: 'wall', reflect: 0.15 },
  outer: { panel: 'wall', reflect: 0.12 },
  deck: { panel: 'floor', reflect: 0.25 },
  steel: { panel: 'trim', reflect: 0.3 },
  dark: { panel: 'trim', reflect: 0.3 },
  floor: { panel: 'floor', reflect: 0.3 }, // 0.5 left pale smears of the studio light on the floor at your feet
  trench: { panel: 'floor', reflect: 0.35 },
  red: { glow: TEAM_COLORS.red },
  blue: { glow: TEAM_COLORS.blue },
  lamp: { glow: PALETTE.lamp, halo: 0.3 }, // the white ceiling panels of a plan's lights: a small halo, or they bloom into white discs
  core: { glow: PALETTE.core } // the Core's violet strips
}
/**
 * The panel textures a theme can pick (theme.panels, tools/make_panels.py): 'small' is the 1 m grid,
 * 'large' the big clean plates of the high-key arena (2 × 1 m wall panels, 2 m floor tiles).
 */
export const PANEL_SETS = {
  small: {},
  fortress: { wall: 'wall_fortress', floor: 'floor_fortress' },
  large: { wall: 'wall_large', floor: 'floor_large' }
}
// Bloom when a theme's grade doesn't set it: only the brightest things.
const BLOOM = { threshold: 0.95, weight: 0.15 }
// The arena's own reflection (High and Low): one capture of the map from above its middle, box-projected
// so the gloss lines up with the walls and strips around it. Cube face size in pixels, capture height.
const PROBE = { size: 256, height: 2 }

export class Look {
  constructor(scene, cameras, glow, phone = false) {
    this.phone = phone
    this.width = scene.getEngine().getRenderWidth()
    this.height = scene.getEngine().getRenderHeight()
    Object.assign(this, { scene, cameras, glow })
    this.engine = scene.getEngine()
    this.unlit = new Set() // map meshes drawn black in the glow pass
    // Only real trims glow; the rest are drawn black in the glow pass (not left out of it), so a
    // wall hides the glow of what's behind it.
    glow.customEmissiveColorSelector = (mesh, subMesh, material, result) => {
      // a soldier whose shield is lit (soldiers.js): the whole body glows in the shield's colour
      const sg = mesh.metadata?.shieldGlow
      if (sg) return result.set(sg.colour.r * sg.k, sg.colour.g * sg.k, sg.colour.b * sg.k, 1)
      const e = this.unlit.has(mesh) ? null : material.emissiveColor
      const k = material?.metadata?.halo ?? 1
      result.set(e ? e.r * k : 0, e ? e.g * k : 0, e ? e.b * k : 0, 1)
    }
    // Light from the environment (the soldier and guns are PBR).
    scene.environmentTexture = CubeTexture.CreateFromPrefilteredData(ENV_URL, scene)
    scene.environmentIntensity = 0.75
    // The map reflects the same studio, but faintly: it's HDR, and full strength floods the walls.
    this.mapEnv = CubeTexture.CreateFromPrefilteredData(ENV_URL, scene)
    this.mapEnv.level = 0.06
    this.pipeline = this.#buildPipeline()

    // Quality tiers. 'high' and 'low' are the Settings choice; 'light' is forced when there's no real
    // GPU (a software renderer such as SwiftShader or llvmpipe) or frames stay slow for a few
    // seconds: no post-processing passes, no glow layer, and the 3D view drawn at half resolution
    // (the HUD stays crisp). Without it, machines without a GPU get seconds per frame.
    this.forcedLight = isSoftwareRenderer(String(this.engine.getGlInfo?.().renderer ?? ''))
    this.quality = ''
    this.tier = ''
    this.mapMaterials = new Set() // lit map surfaces, so a tier change can reach them
    this.theme = themeOf('')
    this.textures = {}
    this.watch = createSlowWatch()
    // High that can't hold a smooth frame rate (a tablet, an older laptop) is eased to Low for the
    // session: the same look without bloom, grain and chromatic aberration. Choosing High again in
    // Settings gives it another go.
    this.eased = false
    this.easeWatch = createSlowWatch(EASE)
    this.blobMaterial = this.#buildBlobMaterial()
    this.setQuality(phone ? 'low' : 'high')
  }

  /** 'high' or 'low' (Settings → Graphics). */
  setQuality(q) {
    const next = q === 'low' ? 'low' : 'high'
    if (next !== this.quality) {
      // A new choice starts over: High gets a fresh chance to keep up.
      if (this.phone) this.budget = new PhoneBudget()
      this.eased = false
      this.easeWatch = this.phone ? phoneWatch() : createSlowWatch(EASE)
    }
    this.quality = next
    this.#apply()
  }

  /**
   * Each frame: High that stays under a smooth frame rate for a few seconds is eased to Low, and
   * frames that stay very slow go light, both for the rest of the session.
   */
  frame(dt) {
    if (this.forcedLight || !(dt > 0)) return
    if (this.phone) {
      if (this.tier === 'high') {
        if (!this.easeWatch.frame(dt)) return
        this.eased = true
      } else if (!this.budget.frame(dt)) return
      this.#apply()
      return
    }
    if (this.watch.frame(dt)) this.forcedLight = true
    else if (this.quality === 'high' && !this.eased && this.easeWatch.frame(dt)) this.eased = true
    else return
    this.#apply()
  }

  /** A map's environment style: the haze the distance fades into, the grade, and (at its next loadMap) its surface tints. */
  setTheme(theme) {
    this.theme = theme
    const { scene } = this
    const haze = Color3.FromHexString(theme.fog.color)
    scene.fogColor = haze
    scene.fogDensity = theme.fog.density
    scene.clearColor.set(haze.r, haze.g, haze.b, 1)
    const ip = scene.imageProcessingConfiguration
    ip.exposure = theme.grade.exposure
    ip.contrast = theme.grade.contrast
    const v = Color3.FromHexString(theme.grade.vignette)
    ip.vignetteColor.set(v.r, v.g, v.b, 0)
    const bloom = { ...BLOOM, ...theme.grade.bloom }
    this.pipeline.bloomThreshold = bloom.threshold
    this.pipeline.bloomWeight = bloom.weight
  }

  /**
   * The baked map, if there is one: { meshes (under parent), dispose() }, or null. dispose drops the
   * meshes, their materials and the lightmap: call it when the map is replaced, or was replaced
   * while this one was still loading.
   */
  async loadMap(name, parent) {
    const b = BAKED[name]
    if (!b) return null
    const theme = themeOf(name)
    const container = await LoadAssetContainerAsync(b.glb, this.scene)
    const lightmap = new Texture(b.lightmap, this.scene, false, false)
    lightmap.coordinatesIndex = 1
    lightmap.level = theme.grade.level
    const owned = [lightmap]
    const mats = {}
    container.addAllToScene()
    for (const n of container.rootNodes) n.parent = parent
    const meshes = container.meshes.filter((m) => m.getTotalVertices() > 0)
    for (const mesh of meshes) {
      const surface = (mesh.name.match(/^surf_([a-z]+)/) ?? [])[1] ?? 'white'
      mesh.material = mats[surface] ??= this.#surfaceMaterial(surface, lightmap, theme, owned)
      // The tint rides on the emissive channel; only the real trims should glow.
      if (!SURFACES[surface]?.glow) this.unlit.add(mesh)
      mesh.isPickable = false
      mesh.freezeWorldMatrix()
    }
    for (const m of container.materials) if (!Object.values(mats).includes(m)) m.dispose()
    const textures = [lightmap, ...Object.values(this.textures)]
    const paint = mapPanels(this.scene, parent, name)
    if (paint) {
      meshes.push(paint)
      this.unlit.add(paint)
      textures.push(paint.material.diffuseTexture)
      owned.push(paint.material.diffuseTexture, paint.material)
    }
    if (name === 'bastion') {
      const [paint, lamps, spill] = bastionDetails(this.scene, parent)
      meshes.push(paint, lamps, spill)
      this.unlit.add(paint)
      this.unlit.add(spill)
      owned.push(paint.material.diffuseTexture, paint.material, lamps.material, spill.material.diffuseTexture, spill.material)
    }
    const probe = this.#probe(name, theme, meshes, Object.values(mats), textures)
    if (probe) owned.push(probe)
    const dispose = () => {
      for (const mesh of meshes) {
        this.unlit.delete(mesh)
        mesh.dispose()
      }
      for (const o of owned) {
        this.mapMaterials.delete(o)
        o.dispose()
      }
    }
    return { meshes, dispose }
  }

  /** A soft contact shadow: a dark disc to sit under a soldier. */
  blob(parent) {
    const g = CreateGround('blob', { width: 1.3, height: 1.3 }, this.scene)
    g.material = this.blobMaterial
    g.parent = parent
    g.position.y = 0.02
    g.isPickable = false
    return g
  }

  #buildPipeline() {
    const { scene, cameras } = this
    const pp = new DefaultRenderingPipeline('look', true, scene, cameras)
    const ip = scene.imageProcessingConfiguration
    ip.toneMappingEnabled = true
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES
    ip.exposure = 1.3
    ip.contrast = 1.12
    ip.vignetteEnabled = true
    ip.vignetteWeight = 1.6
    ip.vignetteColor.set(0.02, 0.04, 0.07, 0)
    ip.vignetteCameraFov = 0.6
    pp.fxaaEnabled = true
    pp.bloomThreshold = 0.95
    pp.bloomWeight = 0.15
    pp.bloomKernel = 48
    pp.bloomScale = 0.5
    pp.chromaticAberration.aberrationAmount = 6
    pp.chromaticAberration.radialIntensity = 0.8
    pp.grain.intensity = 5
    pp.grain.animated = true
    return pp
  }

  resize(w, h) {
    this.width = w
    this.height = h
    if (this.phone) this.engine.setSize(...phoneBuffer(w, h, this.tier, this.budget.reduced))
    else this.engine.setSize(w, h)
  }

  #resizePhone() {
    this.lastReduced = this.budget.reduced
    this.resize(this.width, this.height)
  }

  // Keep the baked shading and colour textures on phones. Low skips the
  // per-pixel reflection and normal sampling across the arena.
  #shadeSurface(m) {
    const simple = this.tier === 'light' || (this.phone && this.tier === 'low')
    m.reflectionTexture = simple ? null : m.metadata.reflection
    m.bumpTexture = simple ? null : m.metadata.bump
  }

  #apply() {
    const next = this.forcedLight || this.budget?.light ? 'light' : this.eased ? 'low' : this.quality
    if (next === this.tier) {
      if (this.phone && this.lastReduced !== this.budget.reduced) this.#resizePhone()
      return
    }
    const wasLight = this.tier === 'light'
    this.tier = next
    const { scene, cameras, pipeline: pp, glow } = this
    const light = next === 'light'
    const high = next === 'high'
    pp.bloomEnabled = high
    pp.chromaticAberrationEnabled = high
    pp.grainEnabled = high
    // DefaultRenderingPipeline attaches its own cameras. Only reattach after leaving Light.
    if (light) scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline('look', cameras)
    else if (wasLight && !pp.cameras.length) scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline('look', cameras)
    glow.isEnabled = !light && (!this.phone || high)
    glow.blurKernelSize = high ? 40 : 24
    if (this.phone) this.#resizePhone()
    else this.engine.setHardwareScalingLevel(light ? 2 : 1)
    for (const m of this.mapMaterials) this.#shadeSurface(m)
  }

  #texture(name) {
    if (!this.textures[name]) {
      const t = new Texture(TEX(name), this.scene, false, false)
      t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE
      this.textures[name] = t
    }
    return this.textures[name]
  }

  /** A baked map surface: colour = tint × panel texture × lightmap, plus a little reflection. */
  #surfaceMaterial(surface, lightmap, theme, owned) {
    const s = SURFACES[surface] ?? SURFACES.white
    const m = new StandardMaterial(`map-${surface}`, this.scene)
    owned.push(m)
    m.disableLighting = true
    m.specularColor = Color3.Black()
    if (s.glow) {
      m.diffuseColor = Color3.Black()
      m.emissiveColor = Color3.FromHexString(surface === 'lamp' && theme.lamp ? theme.lamp : s.glow)
      m.metadata = { halo: s.halo ?? 1 }
      return m
    }
    // with no lights, the emissive tint is the diffuse term
    m.emissiveColor = Color3.FromHexString(theme.finish?.[surface] ?? theme.surfaces[surface] ?? theme.surfaces.white)
    const panel = PANEL_SETS[theme.panels]?.[s.panel] ?? s.panel
    m.diffuseTexture = this.#texture(`panel_${panel}_albedo`)
    m.metadata = { bump: this.#texture(`panel_${panel}_normal`) }
    m.metadata.bump.level = 0.7
    m.lightmapTexture = lightmap
    m.useLightmapAsShadowmap = true
    m.metadata.reflection = this.mapEnv
    this.#shadeSurface(m)
    this.mapMaterials.add(m)
    m.roughness = surface === 'floor' ? (theme.panels === 'fortress' ? 1.6 : 2.5) : 4
    // Faint face-on, stronger at glancing angles (a glossy floor shines toward the horizon).
    const reflect = theme.reflect?.[surface] ?? s.reflect
    const r = new Color3(reflect, reflect, reflect)
    m.reflectionFresnelParameters = new FresnelParameters({ bias: 0, power: 2.5, leftColor: r.scale(0.3), rightColor: r.scale(3) })
    return m
  }

  /**
   * The map's own reflection for its glossy surfaces (the theme's reflect list): a cube captured once
   * from above the arena's middle and box-projected onto the arena's bounds, so the floor shows the
   * walls and light strips around it. Static: only the map and the sky are in it, and it renders
   * again once the map's textures have loaded. None in the light tier, which has no reflections.
   */
  #probe(name, theme, meshes, materials, textures) {
    if (!theme.reflect || this.forcedLight || this.phone) return null
    const probe = new ReflectionProbe(`probe-${name}`, PROBE.size, this.scene, true, true)
    probe.position.set(0, PROBE.height, 0)
    for (const m of meshes) probe.renderList.push(m)
    for (const m of this.scene.meshes) {
      if (!m.material?.name.startsWith('backdrop-')) continue
      probe.renderList.push(m)
      // The sky can still be streaming when the arena finishes loading.
      if (m.material.diffuseTexture) textures.push(m.material.diffuseTexture)
    }
    const cube = probe.cubeTexture
    cube.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE
    let lo = new Vector3(Infinity, Infinity, Infinity)
    let hi = lo.scale(-1)
    for (const m of meshes) {
      m.computeWorldMatrix(true)
      const b = m.getBoundingInfo().boundingBox
      lo = Vector3.Minimize(lo, b.minimumWorld)
      hi = Vector3.Maximize(hi, b.maximumWorld)
    }
    // The projection assumes the box is centred on the capture point: as wide and deep as the arena,
    // reaching as far below the capture point as the walls reach above it.
    const half = Vector3.Maximize(lo.scale(-1), hi)
    cube.boundingBoxPosition = probe.position.clone()
    cube.boundingBoxSize = new Vector3(half.x * 2, Math.max(1, hi.y - PROBE.height) * 2, half.z * 2)
    const glossy = materials.filter((m) => this.mapMaterials.has(m) && theme.reflect[m.name.slice(4)] > 0)
    for (const m of glossy) m.metadata.reflection = cube
    // While the cube renders, the glossy surfaces in it reflect the studio instead of the cube itself.
    cube.onBeforeRenderObservable.add(() => { for (const m of glossy) m.reflectionTexture = this.mapEnv })
    cube.onAfterRenderObservable.add(() => { for (const m of glossy) m.reflectionTexture = this.tier === 'light' ? null : cube })
    if (this.tier !== 'light') for (const m of glossy) m.reflectionTexture = cube
    let live = true
    Texture.WhenAllReady(textures, () => live && cube.resetRefreshCounter())
    return { dispose: () => { live = false; probe.dispose() } }
  }

  #buildBlobMaterial() {
    const tex = radialTexture(this.scene, 'blob', 128, [[0, 'rgba(0,0,0,0.55)'], [0.6, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0)']], 4)
    const mat = new StandardMaterial('blob', this.scene)
    mat.diffuseTexture = tex
    mat.useAlphaFromDiffuseTexture = true
    mat.disableLighting = true
    mat.emissiveColor = Color3.Black()
    mat.zOffset = -2
    return mat
  }
}
