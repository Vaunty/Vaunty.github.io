import * as THREE from 'three';
import { bustArmFrame } from './drink-pose.js';

const shoulder = new THREE.Vector3(-.86, .24, -.96);
const elbow = new THREE.Vector3(-1.06, -.04, -.35);
const wrist = new THREE.Vector3(-.46, .17, .04);
const upperLength = shoulder.distanceTo(elbow), forearmLength = elbow.distanceTo(wrist);
const reachLimit = upperLength + forearmLength - .045;
const restDirection = wrist.clone().sub(shoulder).normalize();
const restBend = elbow.clone().sub(shoulder).addScaledVector(restDirection, -elbow.clone().sub(shoulder).dot(restDirection)).normalize();
const one = new THREE.Vector3(1, 1, 1);

function rigidBone(from, to, nextFrom, nextTo) {
  const rotation = new THREE.Quaternion().setFromUnitVectors(to.clone().sub(from).normalize(), nextTo.clone().sub(nextFrom).normalize());
  return new THREE.Matrix4().compose(nextFrom.clone().sub(from.clone().applyQuaternion(rotation)), rotation, one);
}
function writeDual(matrix, real, dual) {
  const q = new THREE.Quaternion().setFromRotationMatrix(matrix), p = new THREE.Vector3().setFromMatrixPosition(matrix);
  const d = new THREE.Quaternion(p.x, p.y, p.z, 0).multiply(q);
  real.set(q.x, q.y, q.z, q.w); dual.set(d.x, d.y, d.z, d.w).multiplyScalar(.5);
}
const shader = `
  uniform vec4 uButtonReal[4], uButtonDual[4];
  uniform float uButtonActive;
  void buttonBlend(out vec4 real, out vec4 dual) {
    vec4 reference = uButtonReal[3];
    float s0 = dot(uButtonReal[0], reference) < 0.0 ? -1.0 : 1.0;
    float s1 = dot(uButtonReal[1], reference) < 0.0 ? -1.0 : 1.0;
    float s2 = dot(uButtonReal[2], reference) < 0.0 ? -1.0 : 1.0;
    real = uButtonReal[0] * (sipArmWeights.x * s0) + uButtonReal[1] * (sipArmWeights.y * s1)
      + uButtonReal[2] * (sipArmWeights.z * s2) + reference * sipArmWeights.w;
    dual = uButtonDual[0] * (sipArmWeights.x * s0) + uButtonDual[1] * (sipArmWeights.y * s1)
      + uButtonDual[2] * (sipArmWeights.z * s2) + uButtonDual[3] * sipArmWeights.w;
    float norm = max(length(real), .00001);
    real /= norm; dual /= norm; dual -= real * dot(real, dual);
  }
`;

// Substitute left-arm DQ bones in the authored sip rig. Do not stack another
// deformation on a sipping arm, stretch bones, or blend rotation matrices.
export function createButtonReach(nodes) {
  nodes.DrinkRig.updateWorldMatrix(true, true);
  const real = { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 1)) };
  const dual = { value: Array.from({ length: 4 }, () => new THREE.Vector4()) };
  const active = { value: 0 };
  // Choose an actual rigid finger-pad vertex, not a point inside the hand.
  const contact = new THREE.Vector3(-.235, .26, .1), reference = contact.clone();
  let nearest = Infinity, outerPad = -Infinity;
  const positions = nodes.Hand.geometry.attributes.position, weights = nodes.Hand.geometry.attributes.sipArmWeights;
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    if (weights.getW(i) < .999) continue;
    point.fromBufferAttribute(positions, i).applyMatrix4(nodes.Hand.matrix);
    if (point.x >= 0) continue;
    const distance = point.distanceToSquared(reference);
    if (point.x > outerPad + 1e-6 || (Math.abs(point.x - outerPad) <= 1e-6 && distance < nearest)) {
      outerPad = point.x; nearest = distance; contact.copy(point);
    }
  }
  const fingerOffset = contact.clone().sub(wrist);
  const seam = [];
  for (const name of ['Hand', 'Sleeves']) {
    const mesh = nodes[name], attributes = mesh.geometry.attributes;
    for (let i = 0; i < attributes.position.count; i++) {
      if (attributes.sipArmSide.getX(i) >= 0 || attributes.sipArmWeights.getX(i) < .98) continue;
      seam.push(new THREE.Vector3().fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrix).sub(shoulder));
    }
  }
  for (const name of ['Hand', 'Sleeves']) {
    const material = nodes[name].material, compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = program => {
      compile.call(material, program);
      Object.assign(program.uniforms, { uButtonReal: real, uButtonDual: dual, uButtonActive: active });
      program.vertexShader = program.vertexShader.replace('void sipBlend(', shader + '\nvoid sipBlend(')
        .replace('sipBlend(sipReal, sipDual);', 'sipBlend(sipReal, sipDual);\nif (uButtonActive > .5 && sipArmSide < 0.0) buttonBlend(sipReal, sipDual);')
        .replace('sipBlend(sipNormalReal, sipNormalDual);', 'sipBlend(sipNormalReal, sipNormalDual);\nif (uButtonActive > .5 && sipArmSide < 0.0) buttonBlend(sipNormalReal, sipNormalDual);');
    };
    material.customProgramCacheKey = () => key + '-button-fixed-dq';
    material.needsUpdate = true;
  }
  let strength = 0, target = null, normal = null, pose = null;
  const referenceWorld = () => bustArmFrame(nodes);
  const handRotation = (worldNormal, inverse) => {
    const direction = (worldNormal || new THREE.Vector3(0, 0, 1)).clone().negate()
      .applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(inverse));
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction);
  };
  return {
    get rest() { return { shoulder: shoulder.clone(), elbow: elbow.clone(), wrist: wrist.clone(), contact: contact.clone(), upperLength, forearmLength, reachLimit }; },
    get pose() { return pose; },
    // The bank center sets a common stance. Only unreachable tall rows get the
    // minimum vertical correction; a compact 2x4 bank needs none.
    planStance(contacts, selectedContact, worldNormal) {
      const world = referenceWorld(), inverse = world.clone().invert();
      const center = new THREE.Vector3();
      contacts.forEach(point => center.add(point.clone().applyMatrix4(inverse)));
      center.divideScalar(Math.max(1, contacts.length));
      const front = worldNormal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(inverse));
      const rotation = handRotation(worldNormal, inverse);
      const contactOffset = fingerOffset.clone().applyQuaternion(rotation);
      // Put the whole sleeve seam in front of the cabinet plane, including its
      // real surface radius. Centering the key at the shoulder's Z buried the
      // connected upper arm inside the cabinet even with correct joint lengths.
      const clearance = Math.max(.16, ...seam.map(point => -point.dot(front))) + .07;
      const desired = new THREE.Vector3(shoulder.x - upperLength * .82, shoulder.y + contactOffset.y, shoulder.z);
      if (Math.abs(front.z) > .25) {
        desired.z = shoulder.z - (clearance - (shoulder.x - desired.x) * front.x - (shoulder.y - desired.y) * front.y) / front.z;
      } else {
        desired.addScaledVector(front, -clearance - shoulder.clone().sub(desired).dot(front));
      }
      const delta = center.sub(desired);
      const goal = selectedContact.clone().applyMatrix4(inverse).sub(delta).sub(contactOffset).sub(shoulder);
      const maxY = Math.sqrt(Math.max(0, (reachLimit - .035) ** 2 - goal.x ** 2 - goal.z ** 2));
      const correction = goal.y - THREE.MathUtils.clamp(goal.y, -maxY, maxY);
      delta.y += correction;
      const parentInverse = nodes.Mascot.parent.matrixWorld.clone().invert();
      return { delta: delta.applyMatrix3(new THREE.Matrix3().setFromMatrix4(world)).applyMatrix3(new THREE.Matrix3().setFromMatrix4(parentInverse)), correction, clearance, bankCenter: desired };
    },
    set(amount, worldTarget, worldNormal) {
      strength = THREE.MathUtils.clamp(amount, 0, 1);
      target = worldTarget?.clone() || null; normal = worldNormal?.clone() || null;
    },
    update() {
      active.value = target && strength > 0 ? 1 : 0;
      if (!active.value) { pose = null; return; }
      const world = referenceWorld(), inverse = world.clone().invert();
      const requested = target.clone().applyMatrix4(inverse);
      const rotation = new THREE.Quaternion().slerp(handRotation(normal, inverse), strength);
      const finger = contact.clone().lerp(requested, strength);
      const goal = finger.clone().sub(fingerOffset.clone().applyQuaternion(rotation));
      const direction = goal.clone().sub(shoulder), distance = direction.length();
      direction.divideScalar(Math.max(distance, 1e-8));
      const clamped = THREE.MathUtils.clamp(distance, Math.abs(upperLength - forearmLength) + .02, reachLimit);
      goal.copy(shoulder).addScaledVector(direction, clamped);
      const along = (clamped * clamped + upperLength * upperLength - forearmLength * forearmLength) / (2 * clamped);
      // Parallel transport the resting bend plane to avoid elbow pole flips.
      const transport = new THREE.Quaternion().setFromUnitVectors(restDirection, direction);
      const bend = restBend.clone().applyQuaternion(transport);
      // The final elbow points out of the cabinet, never into the door. Ease
      // toward this pole from the transported resting bend, retaining a smooth
      // return to the authored silhouette and avoiding a sudden pole switch.
      const outward = (normal || new THREE.Vector3(0, 0, 1)).clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(inverse));
      outward.addScaledVector(direction, -outward.dot(direction));
      if (outward.lengthSq() > 1e-8) {
        const turn = new THREE.Quaternion().setFromUnitVectors(bend, outward.normalize());
        bend.applyQuaternion(new THREE.Quaternion().slerp(turn, THREE.MathUtils.smootherstep(strength, 0, 1)));
      }
      const joint = shoulder.clone().addScaledVector(direction, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, upperLength * upperLength - along * along)));
      const hand = new THREE.Matrix4().compose(goal.clone().sub(wrist.clone().applyQuaternion(rotation)), rotation, one);
      const bones = [new THREE.Matrix4(), rigidBone(shoulder, elbow, shoulder, joint), rigidBone(elbow, wrist, joint, goal), hand];
      bones.forEach((bone, index) => writeDual(bone, real.value[index], dual.value[index]));
      pose = { shoulder: shoulder.clone(), elbow: joint, wrist: goal, contact: contact.clone().applyMatrix4(hand), requested, bones, world, clamped: distance > reachLimit };
    },
  };
}
