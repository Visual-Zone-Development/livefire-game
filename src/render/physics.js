// Havok physics, for one thing only: soldiers go limp when they die. Ragdolls are cosmetic and
// run on every copy by itself; the host's match never reads them.
//
//   const physics = await createPhysics(scene)   // a Physics, or null if Havok can't load (old browser, no wasm)
//   physics.setMap(map)                          // static colliders: the map's boxes and ramps
//   const rag = physics.ragdoll(model, { push, vel, spin })   // a Ragdoll; model: a SoldierRig (stop its clips first); spin: rad/s
//   rag.dispose()                                // put the bones back and drop the bodies
//
// The ragdoll is ours rather than Babylon's experimental Ragdoll: the Meshy rig sits under a 0.01
// scale and glTF's handedness flip, so instead of decomposing bone rotations we move each driven
// bone's world matrix rigidly with its body. Bodies sleep (are dropped, pose kept) after a while.
import { Vector3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent'
import '@babylonjs/core/Physics/v2/physicsEngineComponent'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin'
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody'
import { PhysicsShapeBox, PhysicsShapeCapsule } from '@babylonjs/core/Physics/v2/physicsShape'
import { BallAndSocketConstraint, HingeConstraint } from '@babylonjs/core/Physics/v2/physicsConstraint'
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin'
import { RAGDOLL, rampSlab } from './ragdoll-plan.js'
import { TUNING } from '../core/tuning.js'

const WORLD = 1 // collision groups: ragdolls hit the world, never each other or themselves
const LIMB = 2
const SLEEP_AFTER = 3.5 // seconds until a body is frozen in place
const STILL = 1.5 // m/s: a torso slower than this has come down (moving())

/** Load Havok and turn physics on; null if it can't load (old browser, no wasm). */
export async function createPhysics(scene) {
  let hk
  try {
    const [{ default: HavokPhysics }, { default: wasmUrl }] = await Promise.all([import('@babylonjs/havok'), import('@babylonjs/havok/lib/esm/HavokPhysics.wasm?url')])
    hk = await HavokPhysics({ locateFile: () => wasmUrl })
  } catch (e) {
    console.warn('Havok did not load; deaths use the death animation instead.', e)
    return null
  }
  scene.enablePhysics(new Vector3(0, -TUNING.move.objectGravity, 0), new HavokPlugin(true, hk))
  return new Physics(scene)
}

export class Physics {
  constructor(scene) {
    this.scene = scene
    this.statics = [] // the map's colliders: { node, body, shape }
    this.live = new Set() // ragdolls not yet disposed
  }

  /** How many ragdolls are moving right now (debug). */
  get count() {
    return [...this.live].filter((r) => !r.asleep).length
  }

  /** Static colliders for a map (map.js): its boxes and ramps. */
  setMap(map) {
    for (const s of this.statics) {
      s.body.dispose()
      s.shape.dispose()
      s.node.dispose()
    }
    this.statics = []
    for (const b of map.solids) {
      this.#staticBox([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2], Quaternion.Identity(), [b.x1 - b.x0, Math.max(0.02, b.y1 - b.y0), b.z1 - b.z0])
    }
    for (const r of map.ramps) {
      const s = rampSlab(r, 0.4)
      const [a, b, c] = s.axes.map((v) => new Vector3(...v))
      this.#staticBox(s.center, Quaternion.RotationQuaternionFromAxis(a, b, c), s.size)
    }
  }

  /** A soldier goes limp: a Ragdoll, or null if its rig is missing a bone it needs. */
  ragdoll(model, motion) {
    const rag = Ragdoll.build(this, model, motion)
    if (rag) this.live.add(rag)
    return rag
  }

  update(dt) {
    for (const r of this.live) r.update(dt)
  }

  #staticBox(center, rotation, size) {
    const node = new TransformNode('phys-static', this.scene)
    node.position.set(...center)
    node.rotationQuaternion = rotation
    const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, this.scene)
    const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(...size), this.scene)
    shape.filterMembershipMask = WORLD
    shape.filterCollideMask = LIMB
    shape.material = { friction: 0.8, restitution: 0.05 }
    body.shape = shape
    this.statics.push({ node, body, shape })
  }
}

// scratch for posing the bones after each physics step
const boneNow = new Matrix(), parentInv = new Matrix(), bodyM = new Matrix()

/**
 * One soldier's ragdoll: a capsule body per part (ragdoll-plan.js RAGDOLL) joined at the bones, with
 * each driven bone's world matrix moved rigidly with its body after every physics step.
 */
export class Ragdoll {
  /** The ragdoll for a soldier in its current pose, pushed (push, vel: [x, y, z] m/s) and turning (spin, rad/s); null without the bones it needs. */
  static build(physics, model, { push = [0, 0, 0], vel = [0, 0, 0], spin = 1 } = {}) {
    const { skeleton, root } = model
    root.computeWorldMatrix(true)
    // Every bone's node, parents first, with fresh world matrices for the current pose.
    const depth = (n) => (n.parent ? 1 + depth(n.parent) : 0)
    const nodes = skeleton.bones.map((b) => b.getTransformNode()).filter(Boolean).sort((a, b) => depth(a) - depth(b))
    for (const n of nodes) {
      n.rotationQuaternion ??= Quaternion.FromEulerVector(n.rotation)
      n.computeWorldMatrix(true)
    }
    const byName = new Map(nodes.map((n) => [n.name, n]))
    const at = (name) => byName.get(name)?.getAbsolutePosition().clone()
    if (!RAGDOLL.every((p) => at(p.from) && at(p.to) && byName.get(p.drive))) return null
    return new Ragdoll(physics, { root, nodes, byName, at, push, vel, spin })
  }

  constructor(physics, { root, nodes, byName, at, push, vel, spin }) {
    const scene = (this.scene = physics.scene)
    this.physics = physics
    this.nodes = nodes
    this.saved = nodes.map((n) => ({ n, p: n.position.clone(), q: n.rotationQuaternion.clone(), s: n.scaling.clone() }))
    this.parts = new Map() // part name → { def, node, body, shape, mid }
    this.drive = new Map() // bone node → { part, rel }: its world matrix relative to the body's
    this.joints = []
    this.t = 0
    this.asleep = false
    // The body's sideways axis (for elbows and knees), from the soldier's facing.
    const side = Vector3.TransformNormal(new Vector3(1, 0, 0), root.getWorldMatrix()).normalize()
    for (const p of RAGDOLL) this.#part(p, at, byName.get(p.drive))
    for (const p of RAGDOLL) {
      if (!p.parent) continue
      const me = this.parts.get(p.name)
      const up = this.parts.get(p.parent)
      const pivot = at(p.from)
      const Joint = p.joint === 'hinge' ? HingeConstraint : BallAndSocketConstraint
      const c = new Joint(pivot.subtract(up.mid), pivot.subtract(me.mid), side, side, scene)
      up.body.addConstraint(me.body, c)
      this.joints.push(c)
    }
    // Carry the soldier's motion, plus the push from what killed them (mostly into the chest).
    const v = new Vector3(...vel)
    const kick = new Vector3(...push)
    for (const [name, part] of this.parts) part.body.setLinearVelocity(v.add(kick.scale(name === 'torso' || name === 'head' ? 1 : 0.55)))
    // and a tumble: a turn about a random axis (a blast's is fast, so a thrown body cartwheels)
    const turn = () => (Math.random() - 0.5) * 2 * spin
    this.parts.get('torso').body.setAngularVelocity(new Vector3(turn(), turn(), turn()))
    this.observer = scene.onAfterPhysicsObservable.add(() => this.#sync())
  }

  update(dt) {
    this.t += dt
    if (this.t > SLEEP_AFTER) this.#sleep()
  }

  /** Still flying or tumbling (its torso faster than STILL m/s): a body a blast threw high is in the air a good second. */
  moving() {
    if (this.asleep) return false
    const v = this.parts.get('torso')?.body.getLinearVelocity()
    return !!v && v.length() > STILL
  }

  /** Drop the bodies and give the bones back to the animations. */
  dispose() {
    this.#sleep()
    for (const s of this.saved) {
      s.n.position.copyFrom(s.p)
      s.n.rotationQuaternion.copyFrom(s.q)
      s.n.scaling.copyFrom(s.s)
    }
    this.physics.live.delete(this)
  }

  /** A capsule between two bones, driving one of them. */
  #part(p, at, bone) {
    const a = at(p.from)
    let b = at(p.to)
    if (p.extend) b = b.add(b.subtract(a).normalize().scale(p.extend))
    const mid = a.add(b).scale(0.5)
    const node = new TransformNode(`rag-${p.name}`, this.scene)
    node.position.copyFrom(mid)
    node.rotationQuaternion = Quaternion.Identity()
    const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, this.scene)
    const shape = new PhysicsShapeCapsule(a.subtract(mid), b.subtract(mid), p.r, this.scene)
    shape.filterMembershipMask = LIMB
    shape.filterCollideMask = WORLD
    shape.material = { friction: 0.7, restitution: 0.05 }
    body.shape = shape
    body.setMassProperties({ mass: p.mass })
    body.setLinearDamping(0.05)
    body.setAngularDamping(p.name === 'torso' ? 1.2 : 2.5)
    this.parts.set(p.name, { def: p, node, body, shape, mid })
    this.drive.set(bone, { part: p.name, rel: bone.getWorldMatrix().multiply(Matrix.Translation(-mid.x, -mid.y, -mid.z)) })
  }

  /** After each physics step, pose the bones: driven ones follow their body, the rest their parent. */
  #sync() {
    // the soldier was disposed under a live ragdoll (a match left mid-fall): stop, don't throw every frame
    for (const n of this.drive.keys()) if (n.isDisposed() || !n.parent) return this.#sleep()
    for (const n of this.nodes) {
      const d = this.drive.get(n)
      if (d) {
        const part = this.parts.get(d.part).node
        Matrix.ComposeToRef(Vector3.OneReadOnly, part.rotationQuaternion, part.position, bodyM)
        d.rel.multiplyToRef(bodyM, boneNow) // the bone's world matrix now
        n.parent.getWorldMatrix().invertToRef(parentInv)
        boneNow.multiplyToRef(parentInv, boneNow) // …in its parent's space
        boneNow.decompose(n.scaling, n.rotationQuaternion, n.position)
      }
      n.computeWorldMatrix(true)
    }
  }

  /** Freeze in place: the bodies go, the pose stays. */
  #sleep() {
    if (this.asleep) return
    this.asleep = true
    this.scene.onAfterPhysicsObservable.remove(this.observer)
    for (const c of this.joints) c.dispose()
    for (const part of this.parts.values()) {
      part.body.dispose()
      part.shape.dispose()
      part.node.dispose()
    }
  }
}
