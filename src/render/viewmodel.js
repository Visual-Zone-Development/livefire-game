// First-person view: your forearms and gloves holding the gun, and all the motion: recoil, bob,
// sway, sprint, slide, landing, swap, reload, grenade and zoom. Everything here draws in the
// first-person layer (rendering group 1), so it never clips into walls.
//
// Each arm is three pieces (tools/blender/fp_arms.py): a glove hand on its own finger bones with its origin
// at the palm, a forearm pivoting at the wrist and an upper arm pivoting at the elbow. The fingers blend
// between named poses (finger-poses.js): the trigger finger squeezes on each shot, and the left hand opens
// as it leaves the fore-grip and closes round the magazine or a grenade. The hand is fixed on
// the gun (GRIPS[code].handR / handL: its turn and offset on the grip, tuned per gun), and the arm is
// bent back from the wrist to a shoulder point (FEEL.elbows) with two-bone IK, so the hand's angle on
// the gun never depends on where the shoulder is. The left hand leaves the gun for the magazine on a
// reload and to throw (the beats are in fpanim.js). A gun with a reload of its own (fp-clips.js) also
// moves its parts: the Hammer's clip comes out in the hand. Zoomed, the gun drops and hides.
//
//   const vm = new Viewmodel({ scene, parent, models, team })
//   vm.setWeapon(code)                   // swaps with a lower / raise
//   vm.fire(code)                        // a shot: recoil kick (returns camera shake 0..1)
//   vm.update(dt, state)                 // state: { speed, ground, sprinting, sliding, landed,
//                                        //   reload (0..1 or -1), ammo, zoom (0..1), lookVel: [x, y], nade (0..1 or -1), melee, hidden }
//   vm.viewKick                          // [pitch, yaw] radians to add to the camera (visual recoil)
//   vm.muzzle()                          // world position of the muzzle, for flashes and tracers
//   vm.muzzleNode()                      // the muzzle point itself, to hang your own flash on
//   vm.muzzleLocal(camera)               // the muzzle in the camera's own space (to place shots without lag)
//
// Under ?debug it's globalThis.__vm: __vm.tables.GRIPS / FEEL, __vm.inspect(yaw, pitch, dist, 'grip' | 'fore'), __vm.arms(false),
// __vm.freeze = { reload: 0.4 } to hold any of update's state still (null to let go).
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Quaternion, Vector3, Matrix } from '@babylonjs/core/Maths/math.vector'
import { GRIPS, FEEL, WEAPONS } from '../core/tuning.js'
import { Recoil } from './recoil.js'
import { drawTime } from '../core/weapons.js'
import { clamp } from '../core/math.js'
import { CarryInertia, sprintPose, firingBrace, breathing, stepWeight, weaponCarry, wristBrace, swapPose, EXCHANGE, reverseSwap } from './first-person-feel.js'
import { spring, wobble } from './spring.js'
import { throwPose, meleePose, clamberPose } from './fpanim.js'
import { reloadPose, firePose, rocketsShown, beltShown, FP_CLIPS } from './fp-clips.js'
import { grenadeMesh } from './grenade-mesh.js'
import { refreshChain, elbowAt } from './ik.js'
import { INSTRUMENTS, actionTravel } from './weapon-detail.js'
import { fitArmour, WeaponHardware } from './weapon-hardware.js'
import { handWeights } from './finger-poses.js'

const POLE = { right: new Vector3(0.45, -1, -0.1), left: new Vector3(-0.45, -1, -0.1) } // which way each elbow bends: down and out
const POINTS = ['grip', 'fore', 'mag', 'sight', 'muzzle'] // the gun's points the hands and effects hang on

// scratch, reused every frame
const tmpM = new Matrix(), tmpV = new Vector3(), tmpV2 = new Vector3()
const qHand = new Quaternion(), mRel = new Matrix(), vS = new Vector3(), vT = new Vector3(), qArc = new Quaternion()

/** q turned by the shortest arc that takes its `axis` (in q's local space) onto the direction `to`. */
function swingTo(q, axis, to) {
  axis.rotateByQuaternionToRef(q, vT)
  Quaternion.FromUnitVectorsToRef(vT.normalize(), to.normalize(), qArc)
  return qArc.multiply(q)
}
/** Fix a hand on its point: this gun's turn (euler) and offset for that hand. */
function seat(node, h) {
  node.position.set(...(h?.off ?? [0, 0, 0]))
  node.rotationQuaternion = Quaternion.FromEulerAngles(...(h?.rot ?? [0, 0, 0]))
}

const HEFT = { sidearm: 0.78, smg: 0.9, carbine: 1, ranger: 1.1, scattergun: 1.12, anvil: 1.26, longshot: 1.21, hammer: 1.28 }

export class Viewmodel {
  constructor({ scene, parent, models, team = 'red' }) {
    this.scene = scene
    this.models = models
    // Everything first-person is scaled down together (arms and gun keep their proportions), so a
    // full-size rifle fits the screen without the wide field of view stretching it.
    const fp = (this.fp = new TransformNode('fp', scene))
    fp.parent = parent
    fp.scaling.setAll(FEEL.scale)
    this.gunHolder = new TransformNode('fp-gun', scene)
    this.gunHolder.parent = fp
    this.armR = models.fpArm('right', team)
    this.armL = models.fpArm('left', team)
    this.limbs = { right: this.#limb(this.armR), left: this.#limb(this.armL) }
    this.armour = fitArmour(scene, this.limbs, team)
    this.leftHold = new TransformNode('fp-left-hold', scene) // the left hand's offset from the fore-grip
    // The grenade in your left hand while you throw (the real one is thrown from your eyes).
    this.heldNade = grenadeMesh(scene, { group: 1, size: 0.85, bloom: FEEL.heldNadeBloom })
    const held = this.heldNade.root
    for (const m of held.getChildMeshes()) m.alwaysSelectAsActiveMesh = true
    held.parent = this.armL
    held.position.set(0, 0.035, 0.01)
    held.setEnabled(false)

    this.code = ''
    this.gun = null
    this.points = {} // the gun's points: grip, fore, mag, sight, muzzle
    this.parts = {} // a gun built from parts: its moving nodes by name, with where each rests ({ node, pos, rot, toLocal })
    this.pending = '' // the gun to bring up once this one is lowered
    // the springs
    this.t = 0
    this.bob = 0
    this.inertia = new CarryInertia()
    this.stride = 0
    this.recoil = new Recoil()
    this.kick = this.recoil.offset
    this.sway = [0, 0]
    this.swayV = [0, 0]
    this.dip = 0
    this.dipV = 0
    this.swapProgress = EXCHANGE // initial draw
    this.swap = swapPose(this.swapProgress)
    this.fireT = -1 // seconds since a shot on the current gun, or -1
    this.squeeze = 0 // the trigger finger: 1 just after a shot, back to 0 over FEEL.fingers.squeeze
    this.pose = [0, 0, 0] // sprint, slide tilt, zoom
    this.poseV = [0, 0, 0]
    this.freeze = null // debug: state to hold still over what update is given
    this.tables = { FEEL, GRIPS, FP_CLIPS } // debug: the live tuning tables (edit FEEL.elbows, GRIPS[code].hip, a clip's keys from the console)
    if (location.search.includes('debug')) globalThis.__vm = this
  }

  /** The view's visual kick [pitch, yaw]: the view kicks, your aim doesn't. */
  get viewKick() {
    return [this.kick[0] * (this.cameraScale ?? 1), this.kick[1] * (this.cameraScale ?? 1)]
  }

  setWeapon(code) {
    if (code === this.pending) return
    if (code === this.code && this.gun) {
      if (this.pending) {
        this.pending = ''
        this.swapProgress = reverseSwap(this.swapProgress)
      }
      return
    }
    if (!this.gun) {
      this.code = code
      this.#build(code)
      return
    }
    if (!this.pending) this.swapProgress = reverseSwap(this.swapProgress)
    this.pending = code // drop the current gun first, then bring this one up
  }

  fire(code) {
    const shake = this.recoil.fire(code, this.fireT)
    this.squeeze = 1
    if (code === this.code) this.fireT = 0
    return shake
  }

  update(dt, s) {
    if (this.freeze) s = { ...s, ...this.freeze }
    this.t += dt
    this.#settleSprings(dt, s)
    const [sprint, tilt, zoom] = this.pose
    const g = GRIPS[this.code] ?? GRIPS.smg
    // The game has already switched slots. Hold the outgoing magazine and
    // support hand together until the gun passes below the screen.
    if (!this.pending) this.visibleReload = s.reload
    const reload = this.visibleReload ?? -1
    const rl = reloadPose(reload, this.code)
    const planting = s.clamber >= 0 && !(s.nade >= 0 || reload >= 0 || s.melee >= 0)
    const th = planting ? clamberPose(s.clamber) : throwPose(s.nade)
    const ml = meleePose(s.melee)
    if (this.fireT >= 0) this.fireT += dt
    // a gun's own kick, eased out if a reload starts before it settles
    const fk = firePose(this.fireT, this.code)
    const fw = 1 - rl.toMag
    for (const k in fk) rl[k] += fk[k] * fw
    const motion = this.inertia.step(dt, s, this.poseV, zoom, HEFT[this.code], this.brace)
    this.#placeGun(s, g, { motion, sprint, tilt, zoom, rl, th, ml })
    const scoped = !!FEEL.scope[this.code]
    const shown = !!this.gun && !s.hidden && !(scoped && zoom >= FEEL.adsHide)
    this.gunHolder.setEnabled(shown)
    for (const l of Object.values(this.limbs)) {
      l.fore.setEnabled(shown)
      l.upper.setEnabled(shown)
    }
    if (!shown) return
    this.armour.pulse(s.shieldFx, s.reducedShake)
    // During the outgoing half of a swap the ammo belongs to the incoming gun.
    if (!this.pending) this.hardware?.update(s.ammo, s.reload, this.fireT, dt)
    const rounds = this.pending ? this.hardware?.ammo : s.ammo
    const slide = INSTRUMENTS[this.code]?.slide
    if (slide) {
      const offset = -slide * actionTravel(this.code, this.fireT, rounds, reload, dt)
      rl.parts.bolt = { pos: [0, 0, offset] }
      if (this.code === 'sidearm' && this.hardware) this.hardware.setSlideOffset(offset)
    }
    rl.parts.trigger = { rot: [0.24 * this.squeeze, 0, 0] }
    this.#poseParts(rl, rounds)
    rl.handTwist -= wristBrace(this.code, this.fireT, rl.toMag, th.toHand)
    this.#placeLeftHand(g, rl, th)
    this.armR.metadata?.fingers?.set(handWeights.right({ squeeze: this.squeeze }))
    // Keep the trigger pinned between rounds in an automatic burst.
    const weapon = WEAPONS[this.code]
    const hold = weapon?.burstGap ?? (weapon?.auto ? weapon.fireGap : 0)
    if (this.fireT < 0 || this.fireT > hold) {
      this.squeeze = Math.max(0, this.squeeze - dt / FEEL.fingers.squeeze)
    }
    this.armL.metadata?.fingers?.set(handWeights.left({ toMag: rl.toMag, holding: th.holding && th.toHand > 0, flat: Math.max(rl.handFlat ?? 0, th.open ?? 0) }))
    this.#bend(this.limbs.right, FEEL.elbows.right, 'right')
    const e = FEEL.elbows.left, b = FEEL.throwElbow
    this.#bend(this.limbs.left, e.map((v, i) => v + (b[i] - v) * th.elbow), 'left')
  }

  /** The swap (lower, switch, raise), the recoil, the sway behind your look, the landing dip, and the pose. */
  #settleSprings(dt, s) {
    const K = FEEL.springs
    this.swapProgress = Math.min(1, this.swapProgress + dt / drawTime(this.pending || this.code))
    this.swap = swapPose(this.swapProgress)
    if (this.pending && this.swap.draw) {
      this.code = this.pending
      this.pending = ''
      this.#build(this.code)
    }
    this.recoil.step(dt, this.code)
    this.cameraScale = s.reducedShake ? 0.15 : 1 - (s.zoom ?? 0) * 0.55
    const lv = s.lookVel ?? [0, 0]
    this.brace = firingBrace(this.fireT)
    // A long barrel lags a quick turn. Bring the sights back in as the stock seats.
    const heft = HEFT[this.code] ?? 1
    const sway = 0.011 * heft * (1 - 0.65 * this.brace)
    const response = K.sway * (1.6 + this.brace) / heft
    ;[this.sway[0], this.swayV[0]] = spring(this.sway[0], this.swayV[0], clamp(-lv[0] * sway, -0.04, 0.04), response, dt)
    ;[this.sway[1], this.swayV[1]] = spring(this.sway[1], this.swayV[1], clamp(lv[1] * sway, -0.03, 0.03), response, dt)
    if (s.landed) this.dipV -= Math.min(1.65, s.landed * 0.14)
    ;[this.dip, this.dipV] = wobble(this.dip, this.dipV, 0, K.dip, 0.62, dt)
    ;[this.pose[0], this.poseV[0]] = sprintPose(this.pose[0], this.poseV[0], dt, s.sprinting && !(s.reload >= 0), s.zoom, this.fireT)
    ;[this.pose[1], this.poseV[1]] = spring(this.pose[1], this.poseV[1], s.sliding ? 1 : 0, K.pose, dt)
    // Already eased alongside the scope and field of view.
    this.pose[2] = s.zoom ?? 0
    this.stride = stepWeight(this.stride, dt, s, FEEL.bob.fullAt)
    // The next footfall is half a swing away, even when speed changes.
    this.bob = s.stepPhase ?? 0
  }

  /**
   * Where the gun is. Hip: the right hand at FEEL.hip (or this gun's own hip). Zoomed: aim down sights
   * (FEEL.ads): the gun comes up until its sight point sits on the line of sight. A gun with a
   * magnified scope (FEEL.scope) is hidden past FEEL.adsHide and the HUD draws the scope; the others
   * stay up, looking over their optic. Then bob, sway, sprint, recoil, reload, throw and melee.
   */
  #placeGun(s, g, { motion, sprint, tilt, zoom, rl, th, ml }) {
    const rest = (1 - zoom) * (1 - sprint) * (1 - tilt) * (1 - this.stride)
    const breath = breathing(this.t, s.reducedShake ? 0 : rest)
    const h = g.hip ?? FEEL.hip // a pistol sits higher and nearer the middle than a rifle
    const hip = [h[0] - g.grip[0], h[1] - g.grip[1], h[2] - g.grip[2]]
    const scoped = !!FEEL.scope[this.code]
    const ads = FEEL.ads[this.code]
    const sightAt = ads ? [0, 1, 2].map((i) => ads.eye[i] - (g.sight[i] - g.grip[i]) - g.grip[i]) : null
    const k = ads ? Math.min(1, zoom / (scoped ? FEEL.adsHide : 1)) : 0
    const pos = [0, 1, 2].map((i) => (ads ? hip[i] + (sightAt[i] - hip[i]) * k : hip[i] + FEEL.adsDrop[i] * Math.min(1, zoom / FEEL.adsHide)))
    const { kick, sway, swap } = this
    const free = (1 - zoom) * (s.reducedShake ? 0.2 : 1)
    const lag = sway[0] * free, rise = sway[1] * free
    const carry = weaponCarry(this.code, this.bob, this.stride * (1 - 0.62 * this.brace) * (1 - 0.65 * rl.toMag), sprint, tilt, this.dip, s.reducedShake, breath, this.poseV[0], zoom)
    pos[0] += swap.side + carry.side + motion.side + breath.side + lag + rl.side + kick[5] + ml.side
    pos[1] += breath.lift + carry.lift + motion.lift + rise - swap.lower * 0.45 - rl.drop - th.drop + ml.lift
    pos[2] += carry.push + motion.push - kick[2] + ml.push + rl.push
    this.gunHolder.position.set(...pos)
    const tiltOnReload = g.reloadTilt ?? 1
    const pitch = -rise * 1.2 + carry.pitch + motion.pitch - kick[3] + rl.pitch * tiltOnReload + swap.lower * 0.7 + th.pitch + ml.pitch
    const yaw = carry.yaw + motion.yaw + lag * 1.65 + ml.yaw + rl.yaw * tiltOnReload
    const roll = lag * 1.25 + swap.roll + carry.roll + motion.roll + breath.roll + tilt * 0.25 + rl.roll * tiltOnReload + kick[4] + ml.roll
    this.gunHolder.rotationQuaternion = Quaternion.FromEulerAngles(pitch, yaw, roll)
  }

  /** The left hand: on the fore-grip, or at the magazine (reload), or off throwing. */
  #placeLeftHand(g, rl, th) {
    const { leftHold, fp, gunHolder, gun, points } = this
    const toMag = [0, 1, 2].map((i) => (g.mag ?? g.fore)[i] + rl.grab[i] - g.fore[i])
    leftHold.position.set(...[0, 1, 2].map((i) => toMag[i] * rl.toMag + rl.handOff[i]))
    leftHold.rotationQuaternion = Quaternion.RotationAxis(Vector3.Forward(), rl.handTwist + (th.twist ?? 0)).multiply(Quaternion.FromEulerAngles(...rl.handTurn))
    if (th.toHand > 0) {
      // the throw's hand target is in the rig's space (eye at the origin): bring it into the fore-grip's
      fp.computeWorldMatrix(true)
      gunHolder.computeWorldMatrix(true)
      gun.computeWorldMatrix(true)
      points.fore.computeWorldMatrix(true)
      points.fore.getWorldMatrix().invertToRef(tmpM)
      Vector3.TransformCoordinatesFromFloatsToRef(...th.hand, fp.getWorldMatrix(), tmpV)
      Vector3.TransformCoordinatesToRef(tmpV, tmpM, tmpV2)
      leftHold.position.scaleInPlace(1 - th.toHand).addInPlace(tmpV2.scaleInPlace(th.toHand))
    }
    this.heldNade.root.setEnabled(th.holding && th.toHand > 0)
    if (th.holding) this.heldNade.setFuse(1, this.t)
  }

  /**
   * A gun built from parts: its clip's offsets for each moving node (in the gun's own axes, turned into the
   * node's), and which of the Hammer's rockets show in the bores and how much of the Anvil's
   * belt is left, and whether rounds show at the lips of the Ranger's magazine.
   */
  #poseParts(rl, ammo) {
    const loaded = { ...rocketsShown(ammo ?? 99), ...beltShown(ammo ?? 99), rounds: (ammo ?? 99) > 0 }
    for (const [name, p] of Object.entries(this.parts)) {
      const k = rl.parts[name]
      // Visibility is independent of motion (loaded rockets, for example).
      if (name in loaded) p.node.setEnabled(k?.show ?? loaded[name])
      const moved = k?.pos?.some(Boolean) || k?.rot?.some(Boolean)
      if (!moved) {
        if (p.moved) {
          p.node.position.copyFrom(p.pos)
          p.node.rotationQuaternion.copyFrom(p.rot)
          p.moved = false
        }
        continue
      }
      p.moved = true
      const off = k?.pos ?? [0, 0, 0], rot = k?.rot ?? [0, 0, 0]
      Vector3.TransformNormalFromFloatsToRef(off[0], off[1], off[2], p.toLocal, tmpV)
      p.node.position.copyFrom(p.pos).addInPlace(tmpV)
      // a turn about the gun's axes, as seen in the node's parent: toGun · R · toLocal
      Matrix.FromQuaternionToRef(Quaternion.FromEulerAngles(...rot), tmpM)
      p.toGun.multiplyToRef(tmpM, mRel)
      mRel.multiplyToRef(p.toLocal, tmpM)
      tmpM.decompose(vS, qArc, vT)
      qArc.multiplyToRef(p.rot, p.node.rotationQuaternion) // after the node's own turn, about its origin
    }
  }

  /** Find a built gun's moving nodes once its model is in (the names are its parts list's nodes). */
  #findParts(gun) {
    this.parts = {}
    gun.computeWorldMatrix(true)
    const fromGun = gun.getWorldMatrix().clone().invert()
    for (const node of gun.getDescendants(false)) {
      if (!['clip', 'handle', 'rocket_top', 'rocket_bot', 'trigger', 'bolt', 'pump', 'coils', 'cover', 'belt_1', 'belt_2', 'belt_3', 'rounds'].includes(node.name)) continue
      node.rotationQuaternion ??= Quaternion.FromEulerVector(node.rotation)
      // the parent's axes in the gun's (rotation and scale only), and back
      node.parent.computeWorldMatrix(true)
      const toGun = node.parent.getWorldMatrix().multiply(fromGun)
      toGun.setTranslationFromFloats(0, 0, 0)
      this.parts[node.name] = { node, pos: node.position.clone(), rot: node.rotationQuaternion.clone(), toGun, toLocal: toGun.clone().invert() }
    }
  }

  /** Split an arm into its pieces: the hand stays on the node; forearm and upper arm get holders in rig space. */
  #limb(node) {
    node.computeWorldMatrix(true)
    const piece = (name) => node.getChildren((n) => n.name === name, false)[0]
    const at = (n) => {
      n.computeWorldMatrix(true)
      return n.getAbsolutePosition().clone()
    }
    for (const n of node.getDescendants(false)) n.computeWorldMatrix(true)
    const wrist = at(piece('forearm')), elbow = at(piece('upper')), shoulder = at(piece('shoulder'))
    const hold = (name, pivot) => {
      const h = new TransformNode(`fp-${name}`, this.scene)
      h.position.copyFrom(pivot)
      h.rotationQuaternion = Quaternion.Identity()
      piece(name).setParent(h) // keeps the piece where it is; its pivot is now the holder's origin
      h.parent = this.fp
      for (const m of h.getChildMeshes()) m.alwaysSelectAsActiveMesh = true
      return h
    }
    return {
      node, wrist,
      fore: hold('forearm', wrist), upper: hold('upper', elbow),
      foreAxis: elbow.subtract(wrist).normalize(), upperAxis: shoulder.subtract(elbow).normalize(),
      foreLen: elbow.subtract(wrist).length(), upperLen: shoulder.subtract(elbow).length()
    }
  }

  /** Put a gun in the hands: its points, with the right hand on the grip and the left on the fore-grip. */
  #build(code) {
    const { armR, armL, leftHold, points, scene } = this
    this.fireT = -1
    this.recoil.exchange()
    this.squeeze = 0
    armR.parent = null
    leftHold.parent = null
    // Anything hung on the old gun's points (your pooled muzzle flash) goes back to the scene
    // instead of being disposed with the gun.
    for (const pt of Object.values(points)) {
      for (const ch of pt.getChildren()) {
        ch.parent = null
        ch.setEnabled?.(false)
      }
    }
    this.hardware?.dispose()
    this.hardware = null
    this.gun?.dispose()
    this.gun = null
    this.parts = {}
    const gun = (this.gun = this.models.weapon(code, {
      group: 1,
      onReady: (g) => {
        g.getChildMeshes().forEach((m) => (m.alwaysSelectAsActiveMesh = true))
        if (this.gun && g !== this.gun) return
        this.#findParts(g)
        // Build only once the model arrives, so no hardware floats during loading.
        if (INSTRUMENTS[code]) this.hardware = new WeaponHardware(g, code, this.armour.metal)
      }
    }))
    gun.parent = this.gunHolder
    for (const m of gun.getChildMeshes()) m.alwaysSelectAsActiveMesh = true
    const g = GRIPS[code] ?? GRIPS.smg
    for (const k of POINTS) {
      const n = new TransformNode(`fp-${k}`, scene)
      n.parent = gun
      n.position.set(...(g[k] ?? g.fore))
      points[k] = n
    }
    armR.parent = points.grip
    leftHold.parent = points.fore
    armL.parent = leftHold
    seat(armR, g.handR)
    seat(armL, g.handL)
  }

  /** Two-bone IK in rig space: from the hand's wrist back to a shoulder point, elbow down and out. */
  #bend(l, shoulder, side) {
    // the hand's frame relative to the rig (rotation and translation only: nothing between them is scaled)
    refreshChain(l.node, this.fp)
    this.fp.getWorldMatrix().invertToRef(tmpM)
    l.node.getWorldMatrix().multiplyToRef(tmpM, mRel)
    mRel.decompose(tmpV2, qHand, tmpV)
    const W = Vector3.TransformCoordinates(l.wrist, mRel)
    const S = vS.set(shoulder[0], shoulder[1], shoulder[2])
    const toS = S.subtract(W)
    const d = Math.max(1e-4, toS.length())
    const u = toS.scale(1 / d)
    const a = l.foreLen, c = l.upperLen
    const reach = Math.min(Math.max(d, Math.abs(a - c) + 1e-3), a + c - 1e-3)
    const pole = POLE[side].subtract(u.scale(Vector3.Dot(POLE[side], u))).normalize()
    const E = elbowAt(W, u, reach, a, c, pole)
    // forearm: at the wrist, swung from the hand's own orientation so its roll follows the hand
    const fq = swingTo(qHand, l.foreAxis, E.subtract(W))
    l.fore.position.copyFrom(W)
    l.fore.rotationQuaternion.copyFrom(fq)
    // upper arm: at the elbow, swung on from the forearm toward the shoulder
    const uq = swingTo(fq, l.upperAxis, S.subtract(E))
    l.upper.position.copyFrom(E)
    l.upper.rotationQuaternion.copyFrom(uq)
  }

  // ---- the muzzle ----------------------------------------------------------------------------------

  muzzleNode() {
    return this.points.muzzle ?? null
  }
  /** The muzzle relative to the camera (its own axes: x right, y up, z forward), or null. */
  muzzleLocal(camera) {
    const muzzle = this.points.muzzle
    if (!muzzle) return null
    refreshChain(muzzle, camera)
    camera.getWorldMatrix().invertToRef(tmpM)
    return Vector3.TransformCoordinates(muzzle.getAbsolutePosition(), tmpM)
  }
  muzzle() {
    const muzzle = this.points.muzzle
    if (!muzzle) return null
    muzzle.computeWorldMatrix(true)
    return muzzle.getAbsolutePosition().clone()
  }

  // ---- debug ---------------------------------------------------------------------------------------

  /** Look at the rig from outside (turned by yaw and pitch about the gun, at a distance); null to stop. */
  inspect(yaw = null, pitch = 0, dist = 0.95, focus = null) {
    const fp = this.fp
    if (yaw === null) {
      fp.rotationQuaternion = null
      fp.rotation.setAll(0)
      fp.position.setAll(0)
      return
    }
    const q = Quaternion.RotationYawPitchRoll(yaw, pitch, 0)
    let pivot = new Vector3(0.1, -0.16, 0.42).scale(FEEL.scale)
    const point = focus && this.points[focus]
    if (point) {
      // centre the view on one of the gun's points (its place in the rig, whatever the rig's turn is now)
      refreshChain(point, fp)
      fp.getWorldMatrix().invertToRef(tmpM)
      pivot = Vector3.TransformCoordinates(point.getAbsolutePosition(), tmpM).scale(FEEL.scale)
    }
    fp.rotationQuaternion = q
    fp.position.copyFrom(new Vector3(0, 0, dist).subtract(pivot.rotateByQuaternionToRef(q, new Vector3())))
  }
  /** Show or hide the arms past the wrists, to look at the hands on the gun alone. */
  arms(on) {
    for (const l of Object.values(this.limbs)) for (const m of [...l.fore.getChildMeshes(), ...l.upper.getChildMeshes()]) m.visibility = on ? 1 : 0
  }

  dispose() {
    this.armR.dispose()
    this.armL.dispose()
    for (const l of Object.values(this.limbs)) {
      l.fore.dispose()
      l.upper.dispose()
    }
    this.leftHold.dispose()
    this.heldNade.dispose()
    this.hardware?.dispose()
    this.gun?.dispose()
    this.armour.dispose()
    this.gunHolder.dispose()
    this.fp.dispose()
  }
}
