// Small inverse-kinematics helpers shared by the soldiers' two-handed hold (soldier-rig.js) and your
// first-person arms (viewmodel.js).
import { Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector'

/** Every node from the top of the hierarchy down to n (or from just below `stop`). */
export function ancestors(n, stop = null) {
  const out = []
  for (let x = n; x && x !== stop; x = x.parent) out.unshift(x)
  return out
}

/** Bring world matrices up to date from the top of the hierarchy (or from `stop`) down to n. */
export function refreshChain(n, stop = null) {
  stop?.computeWorldMatrix(true)
  for (const x of ancestors(n, stop)) x.computeWorldMatrix(true)
}

/**
 * Where the elbow goes for a two-bone limb (lengths a from the root joint, b to the end) reaching
 * distance d along the unit direction u from the root joint at `root`, bending toward the unit
 * vector `pole` (at right angles to u): the law of cosines.
 */
export function elbowAt(root, u, d, a, b, pole) {
  const x = (a * a - b * b + d * d) / (2 * d)
  return root.add(u.scale(x)).add(pole.scale(Math.sqrt(Math.max(0, a * a - x * x))))
}

const IDENTITY = Quaternion.Identity()
const turn = new Quaternion()
const parentRot = new Matrix(), parentInv = new Matrix(), turnM = new Matrix(), localM = new Matrix()

/**
 * Turn a node so a world direction `from` becomes `to` (by weight w, 0..1), whatever its parents'
 * rotation, scale or mirror: L' = L · (P · R · P⁻¹), P the parent's world without translation.
 */
export function turnInWorld(node, from, to, w = 1) {
  if (from.lengthSquared() < 1e-10 || to.lengthSquared() < 1e-10) return
  Quaternion.FromUnitVectorsToRef(from.normalize(), to.normalize(), turn)
  if (w < 1) Quaternion.SlerpToRef(IDENTITY, turn, w, turn)
  rotateInParentSpace(node, turn)
}

/** Apply a world-space rotation q to a node, through its parent's (rotated, scaled, mirrored) space. */
export function rotateInParentSpace(node, q) {
  parentRot.copyFrom(node.parent.getWorldMatrix())
  parentRot.setTranslationFromFloats(0, 0, 0)
  parentRot.invertToRef(parentInv)
  Matrix.FromQuaternionToRef(q, turnM)
  Matrix.FromQuaternionToRef(node.rotationQuaternion, localM)
  localM.multiplyToRef(parentRot.multiply(turnM).multiply(parentInv), localM)
  Quaternion.FromRotationMatrixToRef(localM, node.rotationQuaternion)
  // Unit length every time: where no clip rewrites the bone each frame, the rounding error of one turn
  // on top of the last grows until the limb stretches across the map.
  node.rotationQuaternion.normalize()
}
