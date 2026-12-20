// One soldier model, posed each frame: its movement clip (cross-faded), an upper-body action over the
// legs (actions.js), the feet planted on ramps and steps (foot-plant.js), the chest and arms turned
// to the aim by additive aim poses (aim-pose.js), and both hands on the gun (by IK, like Halo or
// COD), with posed glove hands up close. Made by ModelLibrary.soldier(team) (models.js).
//
// Each movement clip is two animation groups over the same keys, split by a mask: the legs and hips,
// and the upper body (UPPER). An action plays on the upper body alone, so the upper half of the
// movement clip gives way to it while the legs keep going.
//
//   rig.play(clip, { speed, loop, at }) the movement clip: idle run sprint back_left back_right crouch_walk jump slide hit death
//   rig.action(name, code)            reload fire throw draw melee flinch (actions.js)
//   rig.setGun(code), rig.setTwist(radians), rig.setAim(pitch), rig.setDown(dead), rig.update(dt)
//   rig.setFooting(floorAt, y)        plant the feet on the floor (null: leave them to the clip)
//   rig.freeze()                      stop every clip where it is (a ragdoll takes over the bones)
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup'
import { AnimationGroupMask, AnimationGroupMaskMode } from '@babylonjs/core/Animations/animationGroupMask'
import { GRIPS, FEEL } from '../core/tuning.js'
import { wobble } from './spring.js'
import { actionFor, envelope, replaces, posed } from './actions.js'
import { aimLayers } from './aim-pose.js'
import { meleePose } from './fpanim.js'
import { ancestors, refreshChain, elbowAt, turnInWorld, rotateInParentSpace } from './ik.js'
import { chestBlade } from './locomotion.js'
import { elbowPole, shoulderShare } from './elbow.js'
import { FEET, footPlan, pelvisDrop, kneePole, followFloor, easeToward } from './foot-plant.js'
import { Pivot } from './pivot.js'

// The bones an action moves; the legs and hips stay with the movement clip.
export const UPPER = new Set(['Spine02', 'Spine01', 'Spine', 'neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand'])
// The same bones as masks (by name, so every soldier shares them): what an action or an aim pose may
// move, and what is left to the legs' half of a movement clip.
const UPPER_MASK = new AnimationGroupMask([...UPPER], AnimationGroupMaskMode.Include)
const LOWER_MASK = new AnimationGroupMask([...UPPER], AnimationGroupMaskMode.Exclude)
// Aim layers are laid on in this order on each bone: the turn first, then the pitch about the turned
// chest (so aiming up while twisted leans back from the aim, not from the legs).
const AIM_ORDER = { left: 1, right: 1, up: 2, down: 2 }
const STILL = 1e-6 // a bone an aim pose leaves this close to its rest pose isn't part of that layer
export const LOD_DISTANCE = 22 // beyond this the lighter body is drawn, and the hands are the model's own
const BLEND = 0.15 // seconds to cross-fade between clips
// A melee swing (the same keyframes as your own, FEEL.melee): the chest winds up and turns into the
// blow (twist), leans in, and the gun is driven forward with the arms following it (reach).
const MELEE = { twist: -1.2, lean: 2.2, reach: 1.8 }
const HEAD_LOOK = 0.8 // how much the head turns to look where the gun points (the clip has the rest)
// Where the grip is held, in the aim's own frame (x right, y up, z along the aim): seat, where a long
// gun's stock sits from the right shoulder joint (just inside it and in front of the armour); pistol,
// where a pistol's grip is held from the point between the shoulders.
const HOLD = { seat: [-0.04, -0.03, 0.1], pistol: [0.03, 0.04, 0.42] }
const WRIST = 0.059 // the glove's wrist, behind its palm (tools/blender/fp_arms.py prints it)
const SHRUNK = 0.001 // the model's own hand, shrunk away into the wrist while a glove stands in
const GUN_SCALE = 0.85 // guns on soldiers are drawn a little smaller than in your hands (owner's call: they looked oversized)
const REACH = 0.94 // how far of its full length an arm stretches to a gun
const PULL_PASSES = 4 // rounds of pulling the gun in toward whichever shoulder can't reach it
const BUSY = ['reload', 'throw', 'draw'] // actions that take the hands off the gun

/** A glove's seat on a gun: its offset (GRIPS handR / handL off) added to a grip point. */
const seatOf = (at, h) => [0, 1, 2].map((i) => at[i] + (h?.off?.[i] ?? 0))
/** A hand's wrist in the gun's space, for this gun's seat of that hand (GRIPS handR / handL). */
function wristOf(at, h) {
  const q = Quaternion.FromEulerAngles(...(h?.rot ?? [0, 0, 0]))
  return new Vector3(0, 0, -WRIST / GUN_SCALE).rotateByQuaternionToRef(q, new Vector3()).addInPlaceFromFloats(...seatOf(at, h))
}

// scratch, reused every frame
const aimQ = new Quaternion(), leanQ = new Quaternion(), sideQ = new Quaternion()
const NO_TURN = Quaternion.Identity() // never written to
const headWant = new Matrix(), parentRot = new Matrix(), parentInv = new Matrix(), headQ = new Quaternion(), headS = new Vector3(), headT = new Vector3()
const handLocal = new Matrix(), handS = new Vector3(), handQ = new Quaternion(), handT = new Vector3()
const footWas = new Matrix(), footNow = new Matrix(), footBack = new Matrix(), footQ = new Quaternion(), tiltQ = new Quaternion()
const UP = [0, 1, 0]
// What plays for a clip's name, when the soldier's own moves loaded (models.js), and what stands in if not.
const PLAYS = { idle: 'idle_ready' }
const FALLBACK = { stop: 'idle' }
const arr = (v) => [v.x, v.y, v.z]

export class SoldierRig {
  constructor(lib, team) {
    const { scene } = lib
    this.lib = lib
    this.scene = scene
    this.team = team
    const inst = (this.inst = lib.soldierContainer.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true }))
    const root = (this.root = new TransformNode(`soldier-${team}`, scene))
    for (const r of inst.rootNodes) r.parent = root
    this.meshes = root.getChildMeshes()
    this.lod0 = this.meshes.find((m) => m.name.includes('lod0')) ?? this.meshes[0]
    const lod1 = (this.lod1 = this.meshes.find((m) => m.name.includes('lod1')) ?? null)
    for (const m of this.meshes) {
      m.isPickable = false
      if (team === 'blue') m.material = lib.blueMaterial
    }
    this.lodDistance = LOD_DISTANCE
    if (lod1 && this.lod0 !== lod1) this.lod0.addLODLevel(LOD_DISTANCE, lod1)
    this.skeleton = inst.skeletons[0]
    this.byName = new Map(root.getDescendants(false).map((n) => [n.name, n]))
    this.clips = Object.fromEntries(inst.animationGroups.map((g) => [g.name, g]))
    for (const g of inst.animationGroups) g.stop()
    this.overlays = {}
    this.aims = [] // the aim poses as additive layers: { name, bones: [{ node, add }] } (aim-pose.js)
    this.uppers = new Map() // a movement clip's legs group → its upper-body group
    this.#buildOverlays(lib.actionClips)
    // the soldier's own ready stance and braking step (tools/blender/moves.py), full-body like the backpedals
    for (const g of lib.moveClips?.animationGroups ?? []) this.#addFull(g)
    for (const g of Object.values(this.clips)) this.#split(g)

    // clips
    this.current = null // the movement clip playing
    this.fading = [] // clips fading out: { g, w }
    this.fade = BLEND // seconds the last cross-fade takes
    this.act = null // the action over the legs: { name, code, a, g, t, from, to, held }
    this.frozen = false
    this.down = false // dead: the death clip or the ragdoll has the body (actions.js posed)
    this.pose = posed({ alive: true }) // which of the aim's touches go on this frame
    // aim
    this.twist = 0 // radians the chest turns from the legs
    this.aimPitch = 0
    this.swing = null // this frame's melee pose, or null
    this.leanBy = { forward: 0, side: 0, helmet: 0, turn: 0 }
    this.kick = 0 // a shot's kick (FEEL.soldierRecoil): springs to about 1 and back
    this.kickV = 0
    this.kickCode = '' // the gun that kicked: how far its muzzle lifts, it comes back and the chest rocks
    const bone = (n) => this.byName.get(n)
    this.spine = ['Spine02', 'Spine01', 'Spine'].map(bone).filter(Boolean)
    this.armR = ['RightArm', 'RightForeArm', 'RightHand'].map(bone)
    this.armL = ['LeftArm', 'LeftForeArm', 'LeftHand'].map(bone)
    this.handR = this.armR[2]
    this.shoulderR = bone('RightShoulder')
    this.shoulderL = bone('LeftShoulder') // the support arm's collarbone: it rolls forward on a long reach
    this.chest = bone('Spine')
    this.head = bone('Head')
    // The bones the aim pose turns, each with what the clip gave it and what the pose left it at. A
    // paused or still clip doesn't rewrite a bone, so the pose would turn it again on top of last
    // frame's turn: when a bone still holds what the pose left, it's put back first.
    const aimed = this.aims.flatMap((layer) => layer.bones.map((b) => b.node))
    this.posed = [...new Set([...this.spine, this.shoulderR, ...this.armR, this.shoulderL, ...this.armL, this.head, ...aimed].filter(Boolean))]
      .map((node) => ({ node, clip: new Quaternion(), left: new Quaternion(), has: false }))
    this.headRest = this.#measureHeadRest()
    // the feet on the floor (foot-plant.js)
    this.hips = bone('Hips')
    this.legs = [['LeftUpLeg', 'LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg', 'RightFoot']].map((names) => names.map(bone)) // hip, knee, ankle
    this.footing = null // { floorAt(x, z, maxY), y }: the floor, and the flat ground the clip stands on
    this.footingOn = false // off: the planting fades out over the last floor it had
    this.feetW = 0 // 0..1: how much of the planting is on (it fades in and out)
    this.footFloor = [null, null] // the floor height each foot follows (world y), eased across edges
    this.footOff = [0, 0] // metres each foot is moved up or down
    this.footUp = [[0, 1, 0], [0, 1, 0]] // the floor's normal under each foot, eased
    this.pelvis = 0 // metres the pelvis is dropped
    this.pivot = new Pivot() // the feet stepping round when the soldier turns on the spot (pivot.js)
    this.pivotOn = false
    this.dt = 0 // the last frame's length (update), for the easing after the animations
    // The same care as `posed`, for the leg bones and the pelvis's place: a clip that is paused or has
    // played out doesn't rewrite them, so what the planting left is put back first.
    this.planted = this.legs.flat().filter(Boolean).map((node) => ({ node, clip: new Quaternion(), left: new Quaternion(), has: false }))
    this.hipsAt = { clip: new Vector3(), left: new Vector3(), has: false }
    this.feetInfo = null
    this.ikInfo = null
    // the gun and the gloves on it
    this.gun = null
    this.gunCode = ''
    this.gunAt = new Vector3() // the gun's own place and size on the hand
    this.gunScale = new Vector3(1, 1, 1)
    this.gloves = []
    this.glovesOn = false

    this.afterAnim = scene.onAfterAnimationsObservable.add(() => this.#afterAnimations())
  }

  /** Debug: the last left-hand IK solve (reach, distance to the grip, hand-to-grip before and after). */
  get ik() {
    return this.ikInfo
  }
  /** Where the soldier aims up or down (radians, + up), for the two-handed hold. */
  setAim(pitch) {
    this.aimPitch = pitch
  }
  /** Lean the chest from the hips (radians, + forward and + to the right): into a run, a start or a turn. */
  setLean(forward, side, helmet = 0, turn = 0) {
    this.leanBy.turn = turn
    this.leanBy.helmet = helmet
    this.leanBy.forward = forward
    this.leanBy.side = side
  }
  /** Turn the upper body this far (radians) from the legs, about the spine. */
  setTwist(a) {
    this.twist = a
  }
  /**
   * Plant the feet on the floor: floorAt(x, z, maxY) is the highest floor at a point no higher than
   * maxY, and y the height the body stands at (the flat ground its clip assumes). null turns it off.
   */
  setFooting(floorAt, y = 0) {
    this.footingOn = Boolean(floorAt)
    if (floorAt) this.footing = { floorAt, y }
  }
  /** Standing and turning on the spot: the feet stay planted and step round (pivot.js), by the leg IK. */
  setPivot(on) {
    this.pivotOn = !!on
  }
  /** Debug: the last foot plant (each foot's offset and floor normal, the pelvis drop, the weight). */
  get feet() {
    return this.feetInfo
  }
  /** Dead (true) or alive: the dead keep no aim (actions.js posed). */
  setDown(on) {
    this.down = !!on
  }

  // The ready stance sinks at the knees. During a sprint, lower the weapon
  // across the chest and counter-rotate the shoulders with the actual stride.
  ready = 0
  running = 0
  strideTurn = 0

  crouched = 0
  travel = 0
  support = 0
  #aimHold = 0

  setCarry({ ready, sprint, fired, crouch = false, moving = false }, dt) {
    const follow = 1 - Math.exp(-dt * 15)
    this.ready += (Number(ready) - this.ready) * follow
    this.crouched += (Number(crouch) - this.crouched) * follow
    this.travel += (Number(moving) - this.travel) * follow
    // Keep the stock seated between shots even if sprint packets overlap fire.
    this.#aimHold = fired ? 0.16 : Math.max(0, this.#aimHold - dt)
    this.running += (Number(sprint) - this.running) * follow
    if (this.#aimHold > 0) this.running = 0
    if (this.down) this.ready = this.running = this.travel = this.crouched = this.#aimHold = 0
  }

  #stride() {
    this.strideTurn = 0
    const [left, right] = this.legs
    if (this.running < 0.005 || !this.pose.hold || !left[1] || !right[1]) return
    refreshChain(left[1])
    refreshChain(right[1])
    const l = left[1].absolutePosition, r = right[1].absolutePosition
    const yaw = this.root.rotation.y
    const lead = (l.x-r.x)*Math.sin(yaw) + (l.z-r.z)*Math.cos(yaw)
    this.strideTurn = Math.max(-1, Math.min(1, lead/0.52)) * this.running
  }

  landingDrop = 0

  setLanding(metres) {
    this.landingDrop = metres
  }

  // ---- clips ---------------------------------------------------------------------------------------

  /** Cross-fade to a movement clip over `fade` seconds; `at` (0..1) is where in it to start, if it isn't already playing. */
  play(name, { speed = 1, loop = true, at = 0, fade = BLEND } = {}) {
    const g = this.#clip(name)
    if (!g) return
    this.frozen = false // alive again after a ragdoll
    const halves = this.#halves(g)
    for (const h of halves) h.speedRatio = speed
    if (this.current === g) return
    const returning = this.fading.find((f) => f.g === g)
    if (this.current) this.fading.push({ g: this.current, w: this.current.weight })
    this.fading = this.fading.filter((f) => f.g !== g)
    // both halves start on the same frame at the same speed, so they stay in step
    for (const h of halves) {
      if (returning && loop && h.isPlaying) continue
      if (returning) h.stop()
      h.start(loop, speed)
      if (at) h.goToFrame(h.from + (h.to - h.from) * at)
      h.setWeightForAllAnimatables(0)
    }
    g.weight = returning?.w ?? 0
    this.current = g
    this.fade = Math.max(1e-3, fade)
  }

  /** Start an action (actions.js) with the gun in hand. A held one (firing) is kept going. */
  action(name, code = this.gunCode) {
    const a = actionFor(name, code)
    const g = a && this.overlays[a.clip]
    if (!g) return
    const act = this.act
    if (act && act.name === name && act.code === code && a.hold) {
      act.t = Math.min(act.t, a.fadeIn) // re-triggered while held: stay at full weight
      return
    }
    if (!replaces(name, act, act?.t ?? 0)) return
    if (act && act.g !== g) act.g.stop()
    const len = g.to - g.from
    const from = g.from + len * a.seg[0]
    const to = g.from + len * a.seg[1]
    // frames per second of the clip, so the segment plays in exactly a.dur seconds
    const fps = g.targetedAnimations[0]?.animation.framePerSecond ?? 60
    g.stop()
    g.start(a.loop, (to - from) / fps / a.dur, from, to)
    g.setWeightForAllAnimatables(0)
    this.act = { name, code, a, g, t: 0, from, to }
  }

  /** Debug: hold an action at fraction f (0..1) of the way through, for pose sheets. */
  holdAction(name, code, f) {
    this.act?.g.stop()
    this.act = null
    this.action(name, code)
    const act = this.act
    if (!act) return false
    act.g.pause()
    act.g.goToFrame(act.from + (act.to - act.from) * f)
    act.held = true
    act.t = Math.min(Math.max(act.a.fadeIn, act.a.dur * f), act.a.dur - act.a.fadeOut) // full weight
    return true
  }

  /** A shot: the gun kicks up and back into the shoulder, and the chest rocks with it (FEEL.soldierRecoil). */
  recoil(code) {
    this.kickCode = code
    this.kickV = Math.max(this.kickV, FEEL.soldierRecoil.speed) // a fast gun's next shot restarts the kick, never stacks it
  }

  /** This frame's kick, for the gun's placement and the lean: { pitch, push, lean } or null at rest. */
  get #kicked() {
    const R = FEEL.soldierRecoil[this.kickCode]
    if (!R || Math.abs(this.kick) < 1e-3) return null
    return { pitch: R.pitch * this.kick, push: R.push * this.kick, lean: R.lean * this.kick }
  }

  /** Each frame: the action's weight, the movement clips' cross-fade, and a shot's kick settling. */
  update(dt) {
    this.dt = dt
    const K = FEEL.soldierRecoil
    ;[this.kick, this.kickV] = wobble(this.kick, this.kickV, 0, K.stiff, K.zeta, dt)
    let upper = 0
    const act = this.act
    if (act) {
      if (!act.held) act.t += dt
      upper = envelope(act.t, act.a)
      act.g.setWeightForAllAnimatables(upper)
      if (act.t >= act.a.dur + (act.a.hold ?? 0)) {
        act.g.stop()
        this.act = null
        upper = 0
      }
    }
    // Interrupted fades keep the proportions of all outgoing clips.
    let remaining = 0
    if (this.current) {
      const before = this.current.weight
      this.current.weight = Math.min(1, before + dt / this.fade)
      if (before < 1) remaining = (1 - this.current.weight) / (1 - before)
      this.#weigh(this.current, this.current.weight, upper)
    }
    for (const f of this.fading) {
      f.w *= remaining
      this.#weigh(f.g, Math.max(0, f.w), upper)
      if (f.w <= 0) for (const h of this.#halves(f.g)) h.stop()
    }
    this.fading = this.fading.filter((f) => f.w > 0)
  }

  /** Stop every clip where it is (a ragdoll takes over the bones). */
  freeze() {
    this.frozen = true
    // every clip this soldier can play, the backpedals too (they're cloned onto it, not part of
    // inst.animationGroups): one left running took the body back over once its ragdoll slept, and
    // the dead stood up again (issue #1)
    for (const g of this.#allClips()) g.stop()
    this.act?.g.stop()
    this.act = null
    this.current = null
    this.fading = []
    // the ragdoll has the legs now: nothing of the foot plant is put back over it
    for (const b of this.planted) b.has = false
    this.hipsAt.has = false
  }

  // Keep the posed gloves and the body's single detail transition together.
  setLodDistance(distance) {
    if (this.lodDistance === distance) return
    this.lodDistance = distance
    const level = this.lod0.getLODLevels().find((l) => l.mesh === this.lod1)
    if (level) level.distanceOrScreenCoverage = distance
  }

  dispose() {
    this.gun?.dispose()
    for (const g of this.#allClips()) g.dispose()
    this.scene.onAfterAnimationsObservable.remove(this.afterAnim)
    for (const s of this.inst.skeletons) s.dispose()
    this.root.dispose()
  }

  #allClips() {
    return new Set([...this.inst.animationGroups, ...Object.values(this.clips), ...this.uppers.values(), ...Object.values(this.overlays)])
  }

  /** A movement clip's two groups: the legs and hips, and the upper body. */
  #halves(g) {
    const upper = this.uppers.get(g)
    return upper ? [g, upper] : [g]
  }

  /** Split a movement clip in two by the masks: g keeps the legs and hips, a twin plays the upper body. */
  #split(g) {
    const upper = g.clone(`${g.name}-upper`)
    upper.mask = UPPER_MASK
    upper.removeUnmaskedAnimations()
    upper.stop()
    g.mask = LOWER_MASK
    g.removeUnmaskedAnimations()
    this.uppers.set(g, upper)
  }

  /** Weights: the movement clip on the legs, and its upper body giving way to the action. */
  #weigh(g, w, upper) {
    g.setWeightForAllAnimatables(w)
    this.uppers.get(g)?.setWeightForAllAnimatables(w * (1 - upper))
  }

  /**
   * The aim layers (aim-pose.js): the chest and arms turned and pitched to where the soldier aims, each
   * pose added to whatever the clips left on its bones, by its weight. It's done here, after the clips,
   * and not as Babylon additive groups: those start from a stale value on any bone no clip is writing
   * (a jump that has played out, a clip held still), and the chest would stick turned.
   */
  #layAim() {
    const hold = GRIPS[this.gunCode]?.butt ? 'rifle' : 'pistol'
    const weights = aimLayers({ pitch: this.aimPitch, turn: this.#turn, hold, on: this.pose.twist })
    for (const { name, bones } of this.aims) {
      const w = weights[name] ?? 0
      if (w <= 0) continue
      for (const { node, add } of bones) {
        Quaternion.SlerpToRef(NO_TURN, add, w, aimQ)
        node.rotationQuaternion?.multiplyInPlace(aimQ)
      }
    }
  }

  /** How far the chest turns from the legs: the twist, the rifleman's blade, and a melee swing. */
  get #turn() {
    const blade = chestBlade({ holding: Boolean(this.pose.hold && this.gun), shouldered: Boolean(GRIPS[this.gunCode]?.butt) })
    return this.twist + blade + (this.swing ? this.swing.yaw * MELEE.twist : 0)
  }

  /** Which of the aim's touches go on this frame (the dead get none), and this frame's melee swing. */
  #readPose() {
    const act = this.act
    this.pose = posed({ alive: !this.down, limp: this.frozen })
    this.swing = act?.name === 'melee' && this.pose.twist ? meleePose(act.t / act.a.dur) : null
  }

  /**
   * Each action clip, copied onto this soldier's bones: rotations of the upper body only (the mask).
   * Full-body movement clips (the backpedals) join the soldier's own clips. The aim poses become
   * additive layers (#aimLayer). The flinch is the soldier's own hit reaction (base clip 'hit'),
   * upper body only.
   */
  #buildOverlays(actionClips) {
    const { scene, team } = this
    const upperOnly = (name, source, target) => {
      const og = new AnimationGroup(name, scene)
      for (const ta of source.targetedAnimations) {
        const node = target(ta.target)
        if (node && ta.animation.targetProperty === 'rotationQuaternion') og.addTargetedAnimation(ta.animation, node)
      }
      og.mask = UPPER_MASK
      og.removeUnmaskedAnimations()
      og.normalize(source.from, source.to)
      return og
    }
    for (const g of actionClips?.animationGroups ?? []) {
      if (g.name.startsWith('aim_')) {
        this.aims.push(this.#aimLayer(g))
        continue
      }
      if (g.name.startsWith('back_')) {
        this.#addFull(g)
        continue
      }
      this.overlays[g.name] = upperOnly(`${g.name}-${team}`, g, (t) => this.byName.get(t.name))
    }
    const hit = this.inst.animationGroups.find((g) => g.name === 'hit')
    if (hit) this.overlays.up_flinch = upperOnly(`up_flinch-${team}`, hit, (t) => t)
    this.aims.sort((a, b) => (AIM_ORDER[a.name.split('_').pop()] ?? 0) - (AIM_ORDER[b.name.split('_').pop()] ?? 0))
  }

  /** A full-body movement clip from another file, copied onto this soldier's bones by name. */
  #addFull(g) {
    const full = g.clone(`${g.name}-${this.team}`, (old) => this.byName.get(old.name) ?? old)
    full.stop()
    this.clips[g.name] = full
  }

  /** The clip that plays for a name: 'idle' is the ready stance, and each falls back to the stock clip if its file didn't load. */
  #clip(name) {
    const own = PLAYS[name] && this.clips[PLAYS[name]]
    return own || this.clips[name] || (FALLBACK[name] ? this.#clip(FALLBACK[name]) : undefined)
  }

  /**
   * An aim pose as an additive layer. Its clip is the rest pose on the first frame, then the aim pose
   * held: what the pose adds to the rest pose, on each upper-body bone it moves, is the layer. The
   * sums are done once for all soldiers (they share the clip) and kept on the clip.
   */
  #aimLayer(g) {
    const adds = (g.metadata ??= {}).aimAdds ??= g.targetedAnimations
      .filter((ta) => UPPER_MASK.retainsTarget(ta.target.name) && ta.animation.targetProperty === 'rotationQuaternion')
      .map((ta) => {
        const keys = ta.animation.getKeys()
        const add = Quaternion.Inverse(keys[0].value).multiply(keys[keys.length - 1].value).normalize()
        return { bone: ta.target.name, add }
      })
      .filter(({ add }) => 1 - Math.abs(add.w) > STILL)
    return { name: g.name, bones: adds.map(({ bone, add }) => ({ node: this.byName.get(bone), add })).filter((b) => b.node) }
  }

  // ---- the aim pose, after each frame's animation -----------------------------------------------

  #afterAnimations() {
    for (const b of this.posed) {
      const q = b.node.rotationQuaternion
      if (!q) continue
      if (b.has && q.equalsWithEpsilon(b.left, 1e-7)) q.copyFrom(b.clip)
      else b.clip.copyFrom(q)
    }
    this.#readPose()
    this.#plantFeet() // before the aim: dropping the pelvis moves the chest and shoulders the aim is built on
    this.#stride()
    this.#layAim()
    this.#lean()
    this.#holdGun()
    this.#lookAhead()
    for (const b of this.posed) {
      b.left.copyFrom(b.node.rotationQuaternion)
      b.has = true
    }
  }

  // ---- the feet on the floor ----------------------------------------------------------------------

  /**
   * Feet on ramps and steps (foot-plant.js): each foot moves up or down to the floor under it and
   * tilts to its slope, by two-bone IK on its leg, and the pelvis drops so the lower leg can reach.
   * On flat ground nothing is touched. Off for the dead, and wherever the view turns it off
   * (setFooting(null): the light and Low tiers, far soldiers, jumps and slides).
   */
  #plantFeet() {
    const { hips, legs, footing, planted, hipsAt } = this
    const ready = hips && legs.every((l) => l.every(Boolean))
    // back to what the clip gave, wherever the clip didn't write it again this frame
    for (const b of planted) {
      const q = b.node.rotationQuaternion
      if (!q) continue
      if (b.has && q.equalsWithEpsilon(b.left, 1e-7)) q.copyFrom(b.clip)
      else b.clip.copyFrom(q)
      b.has = false
    }
    if (hips) {
      if (hipsAt.has && hips.position.equalsWithEpsilon(hipsAt.left, 1e-7)) hips.position.copyFrom(hipsAt.clip)
      else hipsAt.clip.copyFrom(hips.position)
      hipsAt.has = false
    }
    // The network position already includes the jump arc. Keep the leg tuck
    // without adding the clip's half metre of pelvis travel a second time.
    if (hips && !this.frozen && (this.current === this.clips.jump || this.fading.some((f) => f.g === this.clips.jump))) {
      refreshChain(hips)
      const excess = hips.absolutePosition.y - this.root.position.y - 1
      if (excess > 0) {
        footBack.copyFrom(hips.parent.getWorldMatrix()).invert()
        hips.position.addInPlace(Vector3.TransformNormal(new Vector3(0, -excess, 0), footBack))
        hipsAt.left.copyFrom(hips.position)
        hipsAt.has = true
      }
    }
    this.support = 0
    const compression = this.landingDrop + 0.043*this.ready + 0.018*this.crouched
    // Reuse the floor solve for lateral weight transfer. Low detail keeps
    // the baked stride without paying for another pair of leg solves.
    const transfer = this.footingOn ? this.travel : 0
    const floorOn = this.footingOn && Boolean(footing)
    const on = ready && (floorOn || this.pivotOn || compression > 0.001) && this.pose.hold && !this.frozen && this.root.isEnabled()
    const step = this.dt / FEET.fade
    this.feetW = on ? Math.min(1, this.feetW + step) : Math.max(0, this.feetW - step)
    if (!ready || this.feetW <= 0 || this.frozen) {
      this.footFloor = [null, null]
      this.footOff = [0, 0]
      this.pelvis = 0
      this.feetInfo = null
      this.pivot.reset()
      return
    }
    for (const l of legs) refreshChain(l[2])
    const at = legs.map(([hip, knee, foot]) => {
      const a = foot.absolutePosition
      return { hip: arr(hip.absolutePosition), knee: arr(knee.absolutePosition), foot: arr(a), sole: arr(a) }
    })
    const w = this.feetW
    let plan = null
    if (footing && (floorOn || this.footFloor[0] !== null)) {
      plan = footPlan({ bodyY: footing.y, legs: at, floorAt: footing.floorAt })
      for (let i = 0; i < 2; i++) {
        this.footFloor[i] = followFloor(this.footFloor[i], footing.y, plan.feet[i].offset, this.dt)
        this.footOff[i] = this.footFloor[i] - footing.y
        this.footUp[i] = this.footUp[i].map((v, k) => easeToward(v, plan.feet[i].normal[k], FEET.ease, this.dt))
      }
      // the pelvis from the eased offsets, so it never runs ahead of the feet
      this.pelvis = pelvisDrop(at, this.footOff)
    }
    // standing and turning: each foot where the pivot has it (planted, or stepping on its arc)
    const steps = this.pivotOn ? this.pivot.step(at.map((a) => [a.foot[0], a.foot[2]]), this.dt) : null
    if (!steps) this.pivot.reset()
    const yaw = this.root.rotation.y
    const forward = [Math.sin(yaw), 0, Math.cos(yaw)]
    // Project the lower ankle onto the lateral axis, including cross-steps.
    // Measure the clip before terrain offsets so stairs cannot fake a stride.
    const left = at[0].foot, right = at[1].foot
    const span = (left[0]-right[0])*forward[2] - (left[2]-right[2])*forward[0]
    const lift = Math.tanh((right[1]-left[1])*11)
    this.support = transfer*w*lift*Math.tanh(span*4)
    const shift = 0.029*this.support
    const setback = 0.035*this.crouched + 0.42*this.landingDrop
    const drop = this.pelvis * w - compression - 0.012*Math.abs(this.support)
    this.feetInfo = { w, pelvis: drop, offsets: this.footOff.map((o) => o * w), normals: this.footUp, plan, steps }
    const moved = steps && steps.some((f, i) => f.lift > 0 || Math.abs(f.x - at[i].foot[0]) + Math.abs(f.z - at[i].foot[2]) > 1e-4)
    const still = !moved && Math.abs(drop) + Math.abs(shift) + setback < 1e-3 && this.footOff.every((o) => Math.abs(o) < 1e-3) && this.footUp.every((n) => n[1] > 0.9999)
    if (still) return
    // Move the pelvis in world space, leaving both ankle targets in place.
    footBack.copyFrom(hips.parent.getWorldMatrix())
    footBack.invert()
    const offset = new Vector3(shift*forward[2]-setback*forward[0], drop, -shift*forward[0]-setback*forward[2])
    hips.position.addInPlace(Vector3.TransformNormal(offset, footBack))
    for (let i = 0; i < 2; i++) {
      refreshChain(legs[i][2])
      const f = at[i].foot
      const s = steps?.[i]
      const x = s ? f[0] + (s.x - f[0]) * w : f[0]
      const z = s ? f[2] + (s.z - f[2]) * w : f[2]
      const target = [x, f[1] + (this.footOff[i] + (s?.lift ?? 0)) * w, z]
      this.#step(legs[i], target, forward, this.footUp[i], w)
    }
    for (const b of planted) {
      b.left.copyFrom(b.node.rotationQuaternion)
      b.has = true
    }
    hipsAt.left.copyFrom(hips.position)
    hipsAt.has = true
  }

  /**
   * Two-bone IK for a leg: bend [hip, knee, ankle] so the ankle is at T, the knee the way the clip
   * had it (forward for a straight leg), then turn the foot back to how the clip held it and tilt it
   * to the floor's normal.
   */
  #step([s, e, h], target, forward, normal, w) {
    footWas.copyFrom(h.getWorldMatrix())
    footWas.setTranslationFromFloats(0, 0, 0)
    const S = s.absolutePosition.clone(), E = e.absolutePosition.clone(), W = h.absolutePosition.clone()
    const T = Vector3.FromArray(target)
    const a = E.subtract(S).length(), b = W.subtract(E).length()
    const toT = T.subtract(S)
    const d = toT.length()
    if (d > 1e-4 && T.subtract(W).lengthSquared() > 1e-8) {
      const u = toT.scale(1 / d)
      const pole = Vector3.FromArray(kneePole(arr(S), arr(E), target, forward))
      const E2 = elbowAt(S, u, Math.min(d, a + b - 1e-4), a, b, pole)
      turnInWorld(s, E.subtract(S), E2.subtract(S))
      refreshChain(h)
      turnInWorld(e, h.absolutePosition.subtract(e.absolutePosition), T.subtract(e.absolutePosition))
      refreshChain(h)
      // the foot as the clip held it in the world: undo what bending the leg turned it by
      footNow.copyFrom(h.getWorldMatrix())
      footNow.setTranslationFromFloats(0, 0, 0)
      footNow.invert().multiplyToRef(footWas, footBack)
      Quaternion.FromRotationMatrixToRef(footBack, footQ)
      rotateInParentSpace(h, footQ.normalize())
    }
    if (normal[1] < 0.9999) {
      Quaternion.FromUnitVectorsToRef(Vector3.FromArray(UP), Vector3.FromArray(normal).normalize(), tiltQ)
      if (w < 1) Quaternion.SlerpToRef(Quaternion.Identity(), tiltQ, w, tiltQ)
      rotateInParentSpace(h, tiltQ)
    }
  }

  /** The way the gun points: the legs' facing, the chest's twist, and a melee swing's turn. */
  get #aimYaw() {
    return this.root.rotation.y + this.twist + (this.swing ? this.swing.yaw * MELEE.twist : 0)
  }

  /** A melee swing leans the chest into the blow (the aim's own pitch is the aim layers'). */
  #lean() {
    const n = this.spine[0]
    const by = (this.swing ? this.swing.push * MELEE.lean : 0) - (this.#kicked?.lean ?? 0) // a shot rocks the chest back
    const forward = this.leanBy.forward + 0.085*this.ready + 0.074*this.running + 0.105*this.crouched
    const side = this.leanBy.side + 0.044*this.strideTurn - 0.038*this.support
    // Hit twist lives on the upper spine only. Gun aim and foot planting
    // continue to follow the player's actual facing.
    const turn = this.leanBy.turn - 0.105*this.strideTurn
    if (!n || !this.pose.lean || !this.root.isEnabled() || Math.abs(by) + Math.abs(forward) + Math.abs(side) + Math.abs(turn) < 0.005) return
    refreshChain(n)
    if (Math.abs(by) >= 0.01) {
      const yaw = this.#aimYaw
      Quaternion.RotationAxisToRef(new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), by, leanQ)
      rotateInParentSpace(n, leanQ)
    }
    // the run's lean, about the legs' own axes: forward over the right axis, sideways about the forward one
    const legs = this.root.rotation.y
    if (turn) {
      Quaternion.RotationAxisToRef(Vector3.Up(), turn, sideQ)
      rotateInParentSpace(n, sideQ)
    }
    Quaternion.RotationAxisToRef(new Vector3(Math.cos(legs), 0, -Math.sin(legs)), forward, leanQ)
    Quaternion.RotationAxisToRef(new Vector3(Math.sin(legs), 0, Math.cos(legs)), -side, sideQ).multiplyToRef(leanQ, leanQ)
    rotateInParentSpace(n, leanQ)
  }

  /**
   * The head looks where the gun points, held level. The clips stand the soldier side-on to the
   * target (left shoulder forward) with the head left wherever the clip had it, so from the side
   * they aimed one way and looked another. headRest: the head's orientation in the model's rest
   * pose (upright, facing +Z); each frame the head is set to that, turned to the aim, and blended
   * with what the clip wanted.
   */
  #measureHeadRest() {
    if (!this.head) return null
    this.skeleton?.returnToRest() // the instance may arrive in a clip's first frame, head down
    refreshChain(this.head)
    const rest = this.head.getWorldMatrix().clone()
    rest.setTranslationFromFloats(0, 0, 0)
    return rest
  }
  #lookAhead() {
    const head = this.head
    if (!this.headRest || !this.pose.look || !this.root.isEnabled()) return
    refreshChain(head)
    const aim = Matrix.RotationYawPitchRoll(this.root.rotation.y + this.twist, -this.aimPitch * 0.6 - this.leanBy.helmet, 0)
    parentRot.copyFrom(head.parent.getWorldMatrix())
    parentRot.setTranslationFromFloats(0, 0, 0)
    parentRot.invertToRef(parentInv)
    this.headRest.multiplyToRef(aim, headWant) // the head's world orientation we want (with the model's own scale and mirror)
    headWant.multiplyToRef(parentInv, headWant) // in its parent's space: the scale and mirror cancel
    headWant.decompose(headS, headQ, headT)
    Quaternion.SlerpToRef(head.rotationQuaternion, headQ, HEAD_LOOK, head.rotationQuaternion)
  }

  /**
   * Both hands on the gun: the right arm (two-bone IK) brings the gun to where it's held, pointing
   * where the soldier aims, then the left hand goes to the gun's fore-grip. Fades out while an action
   * moves the arms (reload, throw, draw), and off for the dead.
   */
  #holdGun() {
    const { gun, armR, armL, handR } = this
    if (!gun || !armR.every(Boolean) || !armL.every(Boolean) || !this.chest || !this.pose.hold || !this.root.isEnabled()) return this.#setGloves(false)
    const act = this.act
    const busy = act && BUSY.includes(act.name) ? envelope(act.t, act.a) : 0
    const w = 1 - Math.min(1, busy * 2)
    const cam = this.scene.activeCamera
    const close = !cam || Vector3.DistanceSquared(cam.globalPosition, this.root.position) < this.lodDistance * this.lodDistance
    this.#setGloves(w > 0.5 && this.gloves.length === 2 && close)
    if (w <= 0.01) return
    refreshChain(armR[0])
    refreshChain(armL[0])
    const g = GRIPS[this.gunCode] ?? GRIPS.smg
    this.#supportShoulder(this.shoulderR, armR[0], w)
    if (!g.butt) this.#supportShoulder(this.shoulderL, armL[0], w)
    const gunWant = this.#gunPlacement(g)
    if (g.butt) {
      this.#shoulderForward(g, gunWant, w)
      this.#supportShoulder(this.shoulderL, armL[0], w)
    }
    const fore = this.#foreGripWithinReach(g, gunWant)
    if (this.gloves[1]) this.gloves[1].position.z = fore[2] + (g.handL?.off?.[2] ?? 0)
    gunWant.setTranslation(gunWant.getTranslation().addInPlace(this.#pullIntoReach(g, fore, gunWant)))
    // the hand's world that puts the gun there (gun world = gun local × hand world)
    const handWant = Matrix.Invert(gun.computeWorldMatrix(true).multiply(Matrix.Invert(handR.getWorldMatrix()))).multiply(gunWant)
    const right = this.#reach(armR, handWant.getTranslation(), w, 'right')
    // turn the hand so the gun points where it should
    refreshChain(handR)
    handWant.multiplyToRef(Matrix.Invert(handR.parent.getWorldMatrix()), handLocal)
    handLocal.decompose(handS, handQ, handT)
    Quaternion.SlerpToRef(handR.rotationQuaternion, handQ, w, handR.rotationQuaternion)
    refreshChain(gun)
    // the left wrist to where the left glove's wrist is on the gun
    const T = Vector3.TransformCoordinates(wristOf(fore, g.handL), gun.getWorldMatrix())
    const left = this.#reach(armL, T, w, 'left')
    // slid: how far back from its fore-grip the left hand had to go to be within reach (gun units)
    this.ikInfo = { right, left, leftMiss: armL[2].absolutePosition.subtract(T).length(), slid: g.fore[2] - fore[2] }
  }

  // The fire clip drops the leading arm far below the collar. Lift the clavicle
  // toward a slight upward slope, keeping its length and forward reach direction.
  // Leave some of the clip's lean and ease off when aiming steeply or reloading.
  #supportShoulder(collar, arm, weight) {
    if (!collar?.rotationQuaternion || arm.parent !== collar) return
    const from = arm.absolutePosition.subtract(collar.absolutePosition)
    const rise = Math.hypot(from.x, from.z) * 0.16
    if (from.y >= rise) return
    const to = new Vector3(from.x, rise, from.z)
    turnInWorld(collar, from, to, 0.82 * weight * Math.cos(this.aimPitch))
    refreshChain(arm, collar.parent)
  }

  /**
   * A long gun's fore-grip is a long reach for the left arm: the left shoulder rolls forward toward
   * it (elbow.js shoulderShare), which brings the arm's joint nearer, so the hand stays on the
   * fore-grip instead of sliding back along the gun.
   */
  #shoulderForward(g, gunWant, w) {
    const c = this.shoulderL
    const [s, e, h] = this.armL
    if (!c?.rotationQuaternion || c !== s.parent) return
    const S = s.absolutePosition, C = c.absolutePosition
    const T = Vector3.TransformCoordinates(wristOf(g.fore, g.handL), gunWant)
    const arm = e.absolutePosition.subtract(S).length() + h.absolutePosition.subtract(e.absolutePosition).length()
    const from = S.subtract(C), to = T.subtract(C)
    const share = shoulderShare(T.subtract(S).length() / arm, Vector3.GetAngleBetweenVectors(from, to, Vector3.Cross(from, to)))
    if (share * w < 1e-4) return
    turnInWorld(c, from, to, share * w)
    refreshChain(this.armL[2], c.parent)
  }

  /**
   * Where the gun should be in the world. A long gun is shouldered: its stock's end sits in the right
   * shoulder, and the gun points where the soldier aims from there, so it swings up and down about
   * the shoulder (not the hand) and never ends up in the chest. A pistol is pushed out from between
   * the shoulders the same way.
   */
  #gunPlacement(g) {
    const swing = this.swing
    // +Z (the gun's muzzle) turned to the aim: yaw about up, then pitch (Babylon's x turn is + down)
    let rot = Quaternion.RotationYawPitchRoll(this.#aimYaw, -this.aimPitch, 0)
    if (swing) rot = rot.multiply(Quaternion.FromEulerAngles(swing.pitch, swing.yaw * 0.6, swing.roll))
    const carry = !swing && this.running > 0.005 ? this.running : 0
    if (carry) rot = rot.multiply(Quaternion.FromEulerAngles(0.32*carry + 0.044*Math.abs(this.strideTurn), -0.39*carry + 0.053*this.strideTurn, 0.16*carry + 0.055*this.strideTurn))
    const kicked = this.#kicked
    if (kicked) rot = rot.multiply(Quaternion.FromEulerAngles(-kicked.pitch, 0, 0)) // the muzzle up
    const size = new Vector3(GUN_SCALE, GUN_SCALE, GUN_SCALE)
    const inAim = (v) => Vector3.FromArray(v).rotateByQuaternionToRef(rot, new Vector3())
    const shoulderR = this.armR[0].absolutePosition
    const from = g.butt ? shoulderR.add(inAim(HOLD.seat)) : shoulderR.add(this.armL[0].absolutePosition).scaleInPlace(0.5).addInPlace(inAim(HOLD.pistol))
    if (carry) from.addInPlace(inAim([0, -0.055*carry, -0.028*carry]))
    if (swing) from.addInPlace(inAim([swing.side, swing.lift, swing.push].map((v) => v * MELEE.reach)))
    if (kicked) from.addInPlace(inAim([0, 0, -kicked.push])) // and back into the shoulder
    const turn = Matrix.Compose(size, rot, Vector3.Zero())
    return Matrix.Compose(size, rot, from.subtract(Vector3.TransformCoordinates(Vector3.FromArray(g.butt ?? g.grip), turn)))
  }

  /** How far an arm reaches (a share of its full length). */
  #armReach([s, e, h]) {
    return (e.absolutePosition.subtract(s.absolutePosition).length() + h.absolutePosition.subtract(e.absolutePosition).length()) * REACH
  }

  /** The left hand slides back along the gun toward the grip until that arm can reach it. */
  #foreGripWithinReach(g, gunWant) {
    const fore = [...g.fore]
    const nearest = g.grip[2] + 0.14
    const reach = this.#armReach(this.armL)
    for (; fore[2] > nearest; fore[2] -= 0.02) {
      if (Vector3.TransformCoordinates(wristOf(fore, g.handL), gunWant).subtract(this.armL[0].absolutePosition).length() <= reach) break
    }
    return fore
  }

  /**
   * Both wrists must be able to get to their gloves: how far to pull the gun in toward whichever
   * shoulder can't reach, so a hand never hangs in the air short of the gun.
   */
  #pullIntoReach(g, fore, gunWant) {
    const pull = new Vector3()
    const sides = [[this.armR, wristOf(g.grip, g.handR)], [this.armL, wristOf(fore, g.handL)]].map(([arm, at]) => ({
      shoulder: arm[0].absolutePosition,
      reach: this.#armReach(arm),
      wrist: Vector3.TransformCoordinates(at, gunWant)
    }))
    for (let i = 0; i < PULL_PASSES; i++) {
      for (const { shoulder, reach, wrist } of sides) {
        const d = wrist.add(pull).subtract(shoulder)
        const over = d.length() - reach
        if (over > 0) pull.subtractInPlace(d.normalize().scaleInPlace(over))
      }
    }
    return pull
  }

  /** Two-bone IK: bend [shoulder, elbow, wrist] so the wrist reaches T (or as close as it can). */
  #reach([s, e, h], T, w, side) {
    refreshChain(h)
    const S = s.absolutePosition.clone(), E = e.absolutePosition.clone(), W = h.absolutePosition.clone()
    const a = E.subtract(S).length(), b = W.subtract(E).length()
    const toT = T.subtract(S)
    const d = toT.length()
    if (d < 1e-4) return
    const u = toT.scale(1 / d)
    // the elbow bends below the gun and out to its own side (elbow.js), whatever the clip had it doing
    const pole = Vector3.FromArray(elbowPole(side, [u.x, u.y, u.z], this.#aimYaw))
    const E2 = elbowAt(S, u, Math.min(d, a + b - 1e-4), a, b, pole)
    turnInWorld(s, E.subtract(S), E2.subtract(S), w)
    refreshChain(h)
    turnInWorld(e, h.absolutePosition.subtract(e.absolutePosition), T.subtract(e.absolutePosition), w)
    refreshChain(h)
    return d / (a + b)
  }

  /**
   * The soldier's own hands are flat and fingerless, so up close each is swapped for a posed glove
   * seated on the gun (the same hands and seats as first person): the bone's hand is shrunk away
   * into the wrist, and the gun (its child) is scaled back up to stay as it was.
   */
  #setGloves(on) {
    const gun = this.gun
    if (!gun) return
    const s = on ? SHRUNK : 1 // set every frame: the clips write the hands' scale too
    this.handR.scaling.setAll(s)
    this.armL[2].scaling.setAll(s)
    gun.scaling.copyFrom(this.gunScale).scaleInPlace(1 / s)
    gun.position.copyFrom(this.gunAt).scaleInPlace(1 / s)
    if (on !== this.glovesOn) for (const g of this.gloves) g.setEnabled(on)
    this.glovesOn = on
  }

  // ---- the gun -------------------------------------------------------------------------------------

  /** The gun in the right hand: aligned once, in the idle pose, so it then follows the hand. */
  setGun(code) {
    const hand = this.skeleton?.bones.find((b) => b.name === 'RightHand')
    if (code === this.gunCode || !hand) return
    const { handR, root, scene } = this
    this.#setGloves(false)
    this.gun?.dispose() // takes its gloves with it
    this.gloves = []
    this.gunCode = code
    const gun = (this.gun = this.lib.weapon(code))
    // Pose the body at idle frame 0, at the origin facing +Z, to measure the hand; then put it back where
    // it stands. (Left at the origin, it was drawn there for a frame: in the middle of every map.)
    const idle = this.#clip('idle')
    const standing = { at: root.position.clone(), turn: root.rotation.clone() }
    root.position.set(0, 0, 0)
    root.rotation.set(0, 0, 0)
    const idles = idle ? this.#halves(idle) : []
    for (const h of idles) {
      h.start(false, 1, 0, 0)
      h.goToFrame(0)
    }
    scene.incrementRenderId?.()
    this.skeleton.prepare(true)
    root.computeWorldMatrix(true)
    this.lod0.computeWorldMatrix(true)
    // On the hand's node (so it moves with the hand, and the left-hand IK can read where it is).
    gun.parent = handR
    gun.position.setAll(0)
    gun.rotationQuaternion = Quaternion.Identity()
    gun.scaling.setAll(1)
    for (const n of ancestors(handR)) n.computeWorldMatrix(true)
    const parentWorld = handR.getWorldMatrix().clone()
    const wrist = handR.absolutePosition.clone()
    // In the idle pose the gun points forward (+Z), level, placed so the right glove's wrist (where
    // this gun seats that hand) is on the soldier's own wrist.
    const G = GRIPS[code] ?? GRIPS.smg
    const want = Matrix.Compose(new Vector3(GUN_SCALE, GUN_SCALE, GUN_SCALE), Quaternion.Identity(), wrist.subtract(wristOf(G.grip, G.handR).scaleInPlace(GUN_SCALE)))
    want.multiply(Matrix.Invert(parentWorld)).decompose(gun.scaling, gun.rotationQuaternion, gun.position)
    this.gunAt.copyFrom(gun.position)
    this.gunScale.copyFrom(gun.scaling)
    for (const [side, at, h] of [['right', G.grip, G.handR], ['left', G.fore, G.handL]]) this.gloves.push(this.#glove(side, at, h))
    for (const h of idles) {
      if (this.current && this.current !== idle) h.stop()
      else if (this.current === idle) h.start(true)
    }
    root.position.copyFrom(standing.at)
    root.rotation.copyFrom(standing.turn)
    root.computeWorldMatrix(true)
  }

  /** A posed glove hand seated on the gun (just the hand: its forearm pieces go). */
  #glove(side, at, h) {
    const glove = this.lib.fpArm(side, this.team, { group: 0 })
    for (const n of glove.getDescendants(false)) if (['forearm', 'upper', 'shoulder'].includes(n.name)) n.dispose()
    for (const m of glove.getChildMeshes()) m.alwaysSelectAsActiveMesh = false
    glove.parent = this.gun
    glove.position.set(...seatOf(at, h))
    glove.rotationQuaternion = Quaternion.FromEulerAngles(...(h?.rot ?? [0, 0, 0]))
    glove.scaling.setAll(1 / GUN_SCALE) // the hands stay full size on the smaller gun
    glove.setEnabled(false)
    return glove
  }
}
