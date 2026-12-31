// The game's 3D models (made with Meshy from the concept sheets, cleaned up in Blender by
// tools/blender/process.py): the rigged soldier with its clips, the five weapons, and the first-person arms.
//
//   const models = await loadModels(scene)        → a ModelLibrary
//   models.soldier('red' | 'blue')                → a SoldierRig (soldier-rig.js)
//   models.weapon('smg', { group })               → a TransformNode holding that gun (centred, muzzle +Z)
//   models.fpArm('right' | 'left', team)          → a first-person arm, palm at its origin
//
// Clips: idle run sprint run_back strafe_left strafe_right crouch_walk jump slide hit death, and the
// soldier's own ready stance and braking step, idle_ready and stop (tools/blender/moves.py →
// soldier_moves.glb: full-body clips on the same bones; the rig plays idle_ready for 'idle').
// Actions (actions.js): reload fire throw draw, from Meshy's animation library on the soldier's own rig
// (tools/blender/actions.py → soldier_actions.glb). They move only the spine and arms, over
// whatever the legs are playing, and fade in and out by weight.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader'
import '@babylonjs/loaders/glTF/glTFFileLoader'
import '@babylonjs/loaders/glTF/2.0'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { addRim } from './rim.js'
import { surfaces, surfacePixels } from './gun-surfaces.js'
import { addGunFinish } from './gun-finish.js'
import { addVisor } from './visor.js'
import { BreacherFinish } from './breacher.js'
import { fitPlates } from './breacher-plates.js'
import { SOLDIER_FINISH, SOLDIER_GLOWS, VISOR, CHEST_LIGHT } from './soldier-looks.js'
import { GUN_FINISH, PICKUP_DISPLAY, gunLook } from './gun-looks.js'
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Quaternion } from '@babylonjs/core/Maths/math.vector'
import { hexRgb } from './skyline.js'
import { SoldierRig } from './soldier-rig.js'
import { buildBlockGun } from './block-art.js'
import { fitFingerPads } from './glove-pads.js'
import { posesOf, fingerChanges, fitGlove } from './finger-poses.js'
import { Materials } from './palette.js'

const url = (file) => new URL(`../../assets/models/${file}`, import.meta.url).href
const SOLDIER_URL = url('soldier.glb')
const ACTIONS_URL = url('soldier_actions.glb')
const MOVES_URL = url('soldier_moves.glb')
const BLUE_URL = url('soldier_blue.webp')
const WEAPON_URLS = {
  smg: url('gun_smg.glb'),
  sidearm: url('gun_sidearm.glb'),
  carbine: url('gun_carbine.glb'),
  ranger: url('gun_ranger.glb'),
  anvil: url('gun_anvil.glb'),
  scattergun: url('gun_scattergun.glb'),
  longshot: url('gun_longshot.glb'),
  hammer: url('gun_hammer.glb')
}
const ARM_URLS = { right: url('fp_arm_right.glb'), left: url('fp_arm_left.glb') }

/** Real lengths (metres) the Blender step scaled each gun to. */
export const GUN_LENGTH = { smg: 0.62, sidearm: 0.3, carbine: 0.86, ranger: 1.13, anvil: 1.11, scattergun: 0.82, longshot: 1.3 }

/**
 * Keep Meshy's PBR materials close to the matte concept art (the studio environment map in look.js
 * gives them soft reflections; this stops them going glossy or metallic). Numbers: soldier-looks.js.
 */
function matte(container, { flat = false } = {}) {
  for (const m of container.materials) {
    if ('metallic' in m) {
      m.metallic = SOLDIER_FINISH.metallic
      m.roughness = SOLDIER_FINISH.roughness
      // flat: the roughness alone, not times the model's map (the Breacher's map is glossy on its dark
      // undersuit, which shines at the elbow up close in first person)
      if (flat) m.useRoughnessFromMetallicTextureGreen = false
      m.directIntensity = SOLDIER_FINISH.directIntensity
      m.environmentIntensity = SOLDIER_FINISH.environment
    }
  }
}

// Both skinned gloves share a tile. Mipmaps turn the fine weave into a smooth
// charcoal tone at a distance. Keep the forearm's matte undersuit separate.
function finishArms(scene, arms) {
  const weave = new DynamicTexture('glove-weave', 64, scene, true)
  const ctx = weave.getContext()
  ctx.fillStyle = '#989ca4'
  ctx.fillRect(0, 0, 64, 64)
  for (let y = 0; y < 64; y += 4) {
    for (let x = 0; x < 64; x += 4) {
      const across = (x + y) % 8 === 0
      ctx.fillStyle = across ? '#e4e6eb' : '#c1c5cc'
      ctx.fillRect(x, y, across ? 4 : 3, across ? 3 : 4)
    }
  }
  weave.uScale = weave.vScale = 4
  weave.update()
  for (const arm of arms) {
    fitFingerPads(arm.meshes.find(mesh => mesh.name === 'hand'))
    matte(arm, { flat: SOLDIER_FINISH.flatArms })
    // The donor sleeve flares asymmetrically. Fit it inside the octagonal
    // cuff once before instancing, easing back to full size at the elbow.
    const sleeve = arm.meshes.find(mesh => mesh.name === 'forearm')
    const vertices = sleeve?.getVerticesData('position', true, true)
    if (vertices) {
      for (let i = 0; i < vertices.length; i += 3) {
        const depth = -vertices[i + 2]
        const radius = 0.032 + Math.max(0, depth - 0.025) * 0.13 + Math.max(0, depth - 0.16)
        const scale = Math.min(1, radius / Math.hypot(vertices[i], vertices[i + 1]))
        vertices[i] *= scale
        vertices[i + 1] *= scale
      }
      sleeve.setVerticesData('position', vertices)
    }
    for (const m of arm.materials) {
      if (!('metallic' in m)) continue
      if (m.name === 'glove') {
        m.albedoColor.set(0.112, 0.127, 0.145)
        m.albedoTexture = weave
        m.metallic = 0
        m.roughness = 0.9
      } else {
        m.roughness = 0.79
        m.metallic = 0.16
      }
    }
  }
}

export const FP_LIGHT_MASK = 0x10000000 // extra bit outside the default camera mask

export async function loadModels(scene) {
  // The actions and moves are a bonus: if they fail to load, soldiers play the stock clips.
  const [soldier, actionClips, moveClips, armR, armL] = await Promise.all([
    LoadAssetContainerAsync(SOLDIER_URL, scene),
    LoadAssetContainerAsync(ACTIONS_URL, scene).catch(() => null),
    LoadAssetContainerAsync(MOVES_URL, scene).catch(() => null),
    LoadAssetContainerAsync(ARM_URLS.right, scene),
    LoadAssetContainerAsync(ARM_URLS.left, scene)
  ])
  matte(soldier)
  if (!SOLDIER_GLOWS) fitPlates(soldier)
  finishArms(scene, [armR, armL])
  return new ModelLibrary(scene, { soldier, actionClips, moveClips, arms: { right: armR, left: armL } })
}

export class ModelLibrary {
  #surfaces = new Map()
  #guns = {} // code → loaded container
  #loading = {} // code → promise
  #allowed = false
  #release = null
  #ready = new Promise((r) => (this.#release = r))
  #armBlue = {} // side → the Blue forearm material
  #finishes = [] // each loaded gun's finish (gun-finish.js)
  #gold = new Map() // a gun's material → its polished gold copy, for the pads (PICKUP_DISPLAY)
  #rimOn = true

  constructor(scene, { soldier, actionClips, moveClips = null, arms }) {
    this.scene = scene
    this.soldierContainer = soldier
    this.actionClips = actionClips
    this.moveClips = moveClips
    this.arms = arms
    // each glove's finger poses (fp_arms.py), read once from its animations: the gloves blend them by hand (fingers.set)
    this.fingerPoses = {}
    for (const [side, c] of Object.entries(arms)) {
      for (const g of c.animationGroups) g.stop()
      const poses = posesOf(c.animationGroups.map((g) => ({
        name: g.name,
        tracks: g.targetedAnimations.map((t) => ({ bone: t.target.name, property: t.animation.targetProperty, keys: t.animation.getKeys().map((k) => k.value.asArray?.() ?? k.value) }))
      })))
      this.fingerPoses[side] = fitGlove(poses, side)
    }
    this.blockMaterials = null // for guns drawn in blocks (no model yet), made on first use
    const red = soldier.materials[0]
    this.blueMaterial = red.clone('soldier-blue')
    this.blueMaterial.albedoTexture = new Texture(BLUE_URL, scene, false, false)
    // A faint rim of team colour on each soldier's edges (rim.js), so they read against the white arena.
    // The visor's glow in each team's visor colour (visor.js), for a model with a plain black visor slit.
    if (SOLDIER_GLOWS) {
      const chest = { ...CHEST_LIGHT, rgb: hexRgb(CHEST_LIGHT.colour) }
      addVisor(red, hexRgb(VISOR.colours.red), VISOR, chest)
      addVisor(this.blueMaterial, hexRgb(VISOR.colours.blue), VISOR, chest)
    } else {
      const detail = new Texture(new URL('../../assets/textures/breacher_finish.webp', import.meta.url).href, scene, false, false)
      detail.wrapU = detail.wrapV = Texture.CLAMP_ADDRESSMODE
      detail.gammaSpace = false
      new BreacherFinish(red, 'red', detail)
      new BreacherFinish(this.blueMaterial, 'blue', detail)
    }
    this.rims = [addRim(red, [0.55, 0.12, 0.05], { power: 2.6 }), addRim(this.blueMaterial, [0.08, 0.2, 0.6], { power: 2.6 })]
  }

  soldier(team) {
    return new SoldierRig(this, team)
  }

  /** The rim light on or off (it costs a little per pixel: off without a GPU). */
  rim(on) {
    for (const r of this.rims) r.isEnabled = on
    this.#rimOn = on
    for (const f of this.#finishes) f.rimOn = on
  }

  /**
   * Guns load the first time one is wanted (about 1 MB each), so the start of the game stays light:
   * the title only needs two of them. They also wait until the game says it needs them (a match or
   * the title squad), so the menus behind a second copy loading (the online check, two Decks) stay light.
   */
  allowGuns() {
    if (this.#allowed) return
    this.#allowed = true
    this.#release()
  }

  /** Fetch every gun now (when a match starts), so a pickup never pops in late. */
  prefetchGuns() {
    return Promise.allSettled(Object.keys(WEAPON_URLS).map((code) => this.#loadGun(code)))
  }

  /**
   * A gun: the node comes back at once and fills in when the model arrives. gold: in polished gold,
   * as it waits on a pad (PICKUP_DISPLAY).
   */
  weapon(code, { group = 0, onReady = null, gold = false } = {}) {
    // A gun with no model yet (the Lance, until it's built from parts) is drawn in blocks, not as another gun.
    if (!WEAPON_URLS[code]) {
      this.blockMaterials ??= new Materials(this.scene)
      const node = buildBlockGun(this.scene, this.blockMaterials, code, gold, group)
      onReady?.(node)
      return node
    }
    const node = new TransformNode(`gun-${code}`, this.scene)
    const fill = (c) => {
      if (node.isDisposed()) return
      const inst = c.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true })
      for (const r of inst.rootNodes) r.parent = node
      for (const m of node.getChildMeshes()) {
        m.renderingGroupId = group
        if (group === 1) m.layerMask |= FP_LIGHT_MASK
        m.isPickable = false
        if (gold && m.material) m.material = this.#goldOf(m.material)
      }
      onReady?.(node)
    }
    if (this.#guns[code]) fill(this.#guns[code])
    else this.#loadGun(code).then(fill).catch(() => {})
    return node
  }

  /**
   * A first-person arm (tools/blender/fp_arms.py): the soldier's own forearm with a glove hand on its
   * finger bones, the palm at the node's origin, holding `pose` (a grip on the right, a fore-grip on the
   * left). The forearm uses the soldier's texture (Blue swaps it, as on the body); the 'glove' material
   * stays black. node.metadata.fingers.set({ grip: 0.4, trigger: 0.6 }) moves the fingers (finger-poses.js).
   */
  fpArm(side, team, { group = 1, pose = side === 'right' ? 'grip' : 'fore' } = {}) {
    const inst = this.arms[side].instantiateModelsToScene((n) => n, false, { doNotInstantiate: true })
    for (const g of inst.animationGroups) g.dispose() // the poses are read once, in the constructor
    const node = new TransformNode(`fp-arm-${side}`, this.scene)
    for (const r of inst.rootNodes) r.parent = node
    const poses = this.fingerPoses[side]
    const named = new Set(Object.values(poses).flatMap((p) => Object.keys(p)))
    const bones = node.getDescendants(false).filter((n) => named.has(n.name))
    const changes = fingerChanges(poses)
    const fingers = {
      set(weights) {
        const turns = changes(weights)
        if (!turns) return
        for (const b of bones) {
          const q = turns[b.name]
          if (!q) continue
          b.rotationQuaternion ??= new Quaternion()
          b.rotationQuaternion.set(q[0], q[1], q[2], q[3])
        }
      }
    }
    fingers.set({ [pose]: 1 })
    node.metadata = { fingers }
    for (const m of node.getChildMeshes()) {
      m.renderingGroupId = group
      if (group === 1) m.layerMask |= FP_LIGHT_MASK
      m.isPickable = false
      m.alwaysSelectAsActiveMesh = true
      if (team === 'blue' && m.material && m.material.name !== 'glove') {
        this.#armBlue[side] ??= m.material.clone(`fp-arm-${side}-blue`)
        this.#armBlue[side].albedoTexture = this.blueMaterial.albedoTexture
        m.material = this.#armBlue[side]
      }
    }
    return node
  }

  // Shared across every instance, including pickups and other players.
  #surfaceMaps(finish) {
    if (this.#surfaces.has(finish)) return this.#surfaces.get(finish)
    const size = finish === 'brushed' ? 512 : 256
    const maps = {}
    for (const [key, pixels] of Object.entries(surfacePixels(finish, size))) {
      const texture = new DynamicTexture(finish + '-' + key, size, this.scene, true)
      texture.gammaSpace = key === 'colour'
      const ctx = texture.getContext()
      const image = ctx.createImageData(size, size)
      image.data.set(pixels)
      ctx.putImageData(image, 0, 0)
      texture.update()
      maps[key] = texture
    }
    this.#surfaces.set(finish, maps)
    return maps
  }

  /** A gun's look (gun-looks.js): its paint, the shared finish, and its own accent on the painted stripe. */
  #finish(code, container) {
    const look = gunLook(code)
    for (const m of container.materials) {
      if (!('metallic' in m)) continue
      const surface = surfaces[m.name]
      if (surface) {
        const maps = this.#surfaceMaps(surface.finish)
        m.albedoTexture = maps.colour
        m.albedoColor.scaleInPlace(1.24)
        m.metallicTexture = maps.roughness
        m.useRoughnessFromMetallicTextureAlpha = false
        m.useRoughnessFromMetallicTextureGreen = true
        m.roughness = surface.roughness
      }
      if (['smg', 'carbine', 'longshot', 'ranger', 'anvil'].includes(code) && m.name === 'glass') {
        m.alpha = 0.32
        m.transparencyMode = 2 // PBR alpha blend for sight lenses
      }
      if (m.name === 'stripe') m.emissiveColor.set(0, 0, 0)
      m.environmentIntensity = GUN_FINISH.environment
      const finish = addGunFinish(m, { mask: m.name === 'stripe' ? 1 : 0, accent: hexRgb(look.accent), glow: look.glow, tint: surface?.tint ?? GUN_FINISH.tint, rim: GUN_FINISH.rim })
      finish.rimOn = this.#rimOn
      this.#finishes.push(finish)
    }
  }

  /** The polished gold copy of a gun's material: its shape and surface detail, all in gold. */
  #goldOf(material) {
    if (!this.#gold.has(material)) {
      const L = PICKUP_DISPLAY
      const gold = Color3.FromHexString(L.colour)
      const m = new PBRMaterial(`${material.name}-gold`, this.scene)
      m.albedoColor = gold.toLinearSpace()
      m.metallic = L.metallic
      m.roughness = L.roughness
      m.environmentIntensity = L.environment
      m.emissiveColor = gold.scale(L.glow)
      if (material.bumpTexture) {
        m.bumpTexture = material.bumpTexture.clone()
        m.bumpTexture.level = L.bump
      }
      this.#gold.set(material, m)
    }
    return this.#gold.get(material)
  }

  #loadGun(code) {
    this.#loading[code] ??= this.#ready
      .then(() => LoadAssetContainerAsync(WEAPON_URLS[code] ?? WEAPON_URLS.smg, this.scene))
      .then((c) => {
        this.#finish(code, c)
        this.#guns[code] = c
        return c
      })
    return this.#loading[code]
  }
}
