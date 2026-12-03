import * as THREE from 'three';

const positive = value => Number.isFinite(value) && value > 0;
const pointArray = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const nodeName = value => typeof value === 'string' && value ? value : null;

function authoredStraw(template, data) {
  const name = nodeName(data.strawNode);
  if (data.kind !== 'bottle' || data.sipStyle !== 'straw' || !name ||
      !pointArray(data.strawTip) || !pointArray(data.strawNormal) ||
      !data.strawNormal.some(value => value !== 0)) return null;
  const straw = template.getObjectByName(name);
  if (!straw || straw === template || name === data.capNode || name === data.bodyNode) return null;
  // An accessory must not be the bottle body or a parent carrying that body.
  if (data.bodyNode && straw.getObjectByName(data.bodyNode)) return null;
  let hasMesh = false;
  straw.traverse(node => { if (node.isMesh) hasMesh = true; });
  return hasMesh ? straw : null;
}

// Only call on a dispensed clone. Stock and source-library accessories keep
// their authored visibility; shared geometry/materials are never changed.
export function prepareServedDrink(drink) {
  const templates = [];
  drink.traverse(node => { if (node.userData.drink) templates.push(node); });
  for (const template of templates) {
    const data = template.userData.drink;
    const cap = nodeName(data.capNode) && template.getObjectByName(data.capNode);
    if (cap && cap !== template && cap.name !== data.bodyNode &&
        !(data.bodyNode && cap.getObjectByName(data.bodyNode))) cap.removeFromParent();
    const straw = authoredStraw(template, data);
    if (straw) straw.visible = true;
  }
}

function authoredDrink(drink, inverseRoot) {
  let found = null;
  drink.traverse(template => {
    if (found) return;
    const data = template.userData.drink;
    if (!data || typeof data !== 'object') return;
    const diameter = positive(data.diameter) ? data.diameter : positive(data.bodyRadius) ? data.bodyRadius * 2 : 0;
    if (!diameter || !positive(data.height) || !pointArray(data.grip) || !pointArray(data.spout)) return;
    const matrix = new THREE.Matrix4().multiplyMatrices(inverseRoot, template.matrixWorld);
    const depth = positive(data.depth) ? data.depth : diameter;
    const size = pointArray(data.size) && data.size.every(positive)
      ? new THREE.Vector3().fromArray(data.size) : new THREE.Vector3(diameter, data.height, depth);
    const bounds = new THREE.Box3(size.clone().multiplyScalar(-.5), size.clone().multiplyScalar(.5)).applyMatrix4(matrix);
    const radialScale = Math.max(new THREE.Vector3().setFromMatrixColumn(matrix, 0).length(), new THREE.Vector3().setFromMatrixColumn(matrix, 2).length());
    const axialScale = new THREE.Vector3().setFromMatrixColumn(matrix, 1).length();
    const normal = new THREE.Vector3().fromArray(pointArray(data.spoutNormal) ? data.spoutNormal : [0, 1, 0]);
    if (!normal.lengthSq()) normal.set(0, 1, 0);
    normal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(matrix));
    const straw = authoredStraw(template, data);
    found = {
      bounds,
      gripPoint: new THREE.Vector3().fromArray(data.grip).applyMatrix4(matrix),
      rim: new THREE.Vector3().fromArray(data.spout).applyMatrix4(matrix),
      spoutNormal: normal,
      kind: ['can', 'bottle', 'carton'].includes(data.kind) ? data.kind : null,
      authored: true, templateNode: template.name,
      capNode: nodeName(data.capNode), tabNode: nodeName(data.tabNode), bodyNode: nodeName(data.bodyNode),
      sipStyle: straw ? 'straw' : 'rim', strawNode: straw?.name || null,
      strawTip: straw ? new THREE.Vector3().fromArray(data.strawTip).applyMatrix4(matrix) : null,
      strawNormal: straw ? new THREE.Vector3().fromArray(data.strawNormal).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(matrix)) : null,
      diameter: diameter * radialScale, height: data.height * axialScale,
      bodyRadius: (positive(data.bodyRadius) ? data.bodyRadius : diameter / 2) * radialScale,
      capHeight: positive(data.capHeight) ? data.capHeight * axialScale : 0,
    };
  });
  return found;
}

function fallbackBounds(drink, inverseRoot) {
  const bounds = new THREE.Box3();
  drink.traverse(node => {
    if (!node.isMesh || !node.geometry.attributes.position) return;
    const matrix = new THREE.Matrix4().multiplyMatrices(inverseRoot, node.matrixWorld);
    bounds.union(new THREE.Box3().setFromBufferAttribute(node.geometry.attributes.position).applyMatrix4(matrix));
  });
  return bounds.isEmpty() ? new THREE.Box3(new THREE.Vector3(-.5, -.5, -.5), new THREE.Vector3(.5, .5, .5)) : bounds;
}

// The selected Yoo-hoo reuses the frog's original bent straw. Match the carton
// body to the original box, then move only its foil entry to that actual straw.
function alignCartonToStraw(drink, box, straw, markers, center, palm, scale) {
  const foil = drink.getObjectByName(`${markers.templateNode}_StrawFoil`);
  if (!foil?.isMesh || !straw?.isMesh || !box.parent) return;
  drink.rotation.y = Math.PI;
  drink.position.copy(center).applyQuaternion(drink.quaternion).multiplyScalar(-scale).add(palm);
  drink.updateWorldMatrix(true, true);
  box.parent.updateWorldMatrix(true, true);
  const rootInverse = drink.matrixWorld.clone().invert();
  const foilParentToRig = new THREE.Matrix4().multiplyMatrices(drink.matrix, rootInverse).multiply(foil.parent.matrixWorld);
  const foilToRig = foilParentToRig.clone().multiply(foil.matrix);
  const foilBounds = new THREE.Box3().setFromBufferAttribute(foil.geometry.attributes.position).applyMatrix4(foilToRig);
  const entryY = foilBounds.getCenter(new THREE.Vector3()).y;
  const strawToRig = box.parent.matrixWorld.clone().invert().multiply(straw.matrixWorld);
  const positions = straw.geometry.attributes.position, index = straw.geometry.index;
  const count = index ? index.count : positions.count;
  const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], hit = new THREE.Vector3();
  const crossSection = new THREE.Box3();
  for (let i = 0; i < count; i += 3) {
    for (let j = 0; j < 3; j++) points[j].fromBufferAttribute(positions, index ? index.getX(i + j) : i + j).applyMatrix4(strawToRig);
    for (let j = 0; j < 3; j++) {
      const a = points[j], b = points[(j + 1) % 3], dy = b.y - a.y;
      if (Math.abs(dy) < 1e-10) continue;
      const t = (entryY - a.y) / dy;
      if (t >= 0 && t <= 1) crossSection.expandByPoint(hit.lerpVectors(a, b, t));
    }
  }
  if (crossSection.isEmpty()) return;
  const entry = crossSection.getCenter(new THREE.Vector3());
  const foilSize = foilBounds.getSize(new THREE.Vector3());
  const strawSize = crossSection.getSize(new THREE.Vector3());
  const ratio = Math.max(strawSize.x / foilSize.x, strawSize.z / foilSize.z) * 1.08;
  foil.scale.x *= ratio; foil.scale.z *= ratio;
  foil.updateMatrix();
  const localCenter = new THREE.Box3().setFromBufferAttribute(foil.geometry.attributes.position).getCenter(new THREE.Vector3()).applyMatrix4(foil.matrix);
  foil.position.add(entry.clone().applyMatrix4(foilParentToRig.clone().invert()).sub(localCenter));
  foil.updateMatrix();
  markers.rim.copy(entry).applyMatrix4(drink.matrix.clone().invert());
}

// Fit the authored body, not labels/caps/decorations, to the original palms.
// Returned points, normals and dimensions use the unscaled held-root space;
// node names stay serializable so Object3D.clone can safely copy userData.
export function fitDrink(drink, profile, box, straw) {
  drink.position.set(0, 0, 0);
  drink.quaternion.identity();
  drink.scale.setScalar(1);
  drink.updateWorldMatrix(true, true);
  const inverseRoot = drink.matrixWorld.clone().invert();
  const authored = authoredDrink(drink, inverseRoot);
  const bounds = authored?.bounds || fallbackBounds(drink, inverseRoot);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const kind = authored?.kind || profile.kind;
  const bottle = kind === 'bottle';
  // computeBoundingBox includes squeeze/sag morph extremes, so use base positions.
  box.updateMatrix();
  const original = new THREE.Box3().setFromBufferAttribute(box.geometry.attributes.position).applyMatrix4(box.matrix);
  const reference = original.getSize(new THREE.Vector3());
  const palm = original.getCenter(new THREE.Vector3());
  const width = reference.x * (bottle ? .81 : kind === 'carton' ? 1 : .92);
  const height = reference.y * (bottle ? 1.92 : kind === 'carton' ? 1 : 1.55);
  let scale = Math.min(width / Math.max(size.x, 1e-6), height / Math.max(size.y, 1e-6));
  const grip = authored?.gripPoint || center.clone().setY(bounds.min.y + size.y * (bottle ? .36 : .43));
  if (authored?.sipStyle === 'straw' && straw?.isMesh && straw.parent === box.parent) {
    // A rim-drinking bottle can extend above the mouth at rest; its straw
    // cannot. Keep this complete serving inside the original carton/straw
    // reach envelope, with the mouthpiece resting just in front of the lips.
    // The grip stays centered and the entire bottle scales uniformly.
    straw.updateMatrix();
    const originalStraw = new THREE.Box3().setFromBufferAttribute(straw.geometry.attributes.position).applyMatrix4(straw.matrix);
    drink.rotation.x = .40;
    const reach = authored.strawTip.clone().sub(grip).applyQuaternion(drink.quaternion).y;
    const available = (originalStraw.max.y - palm.y) * .90;
    if (reach > 0 && available > 0) scale = Math.min(scale, available / reach);
  }
  drink.scale.setScalar(scale);
  drink.position.copy(grip).applyQuaternion(drink.quaternion).multiplyScalar(-scale).add(palm);
  drink.updateMatrix();
  if (authored) {
    const { bounds: _, ...markers } = authored;
    if (kind === 'carton' && straw) alignCartonToStraw(drink, box, straw, markers, center, palm, scale);
    return { ...markers, kind, fitScale: scale };
  }
  return {
    rim: new THREE.Vector3(center.x, bounds.max.y, center.z - size.z * (bottle ? 0 : .32)),
    gripPoint: grip, spoutNormal: new THREE.Vector3(0, 1, 0),
    authored: false, kind, templateNode: null, capNode: null, tabNode: null, bodyNode: null,
    diameter: size.x, height: size.y, bodyRadius: size.x / 2, capHeight: 0, fitScale: scale,
  };
}

// The original joined meshes describe two bent arms: sleeve -> elbow -> green
// forearm -> palm. Solve those joints in the resting DrinkRig frame, retaining
// their lengths, rather than stretching every vertex between a moving palm
// and a stationary shoulder. Dual quaternions avoid the flattened elbows that
// linear matrix blends produce while keeping each hand a rigid grip.
const armRest = new WeakMap();
// The drink inherits head tracking so its straw can stay at the lips. The
// sleeves attach to the torso. Express both sip and press in that same frame.
export function bustArmFrame(nodes, out = new THREE.Matrix4()) {
  const { torso, rigInTorso } = armRest.get(nodes.DrinkRig);
  torso.updateWorldMatrix(true, false);
  return out.multiplyMatrices(torso.matrixWorld, rigInTorso);
}
const anatomy = side => ({
  shoulder: new THREE.Vector3(side * .86, .24, -.96),
  elbow: new THREE.Vector3(side * 1.06, -.04, -.35),
  wrist: new THREE.Vector3(side * .46, .17, .04),
});
const ARM_BEND_RESERVE = .045;
const SIP_HEAD_PIVOT = new THREE.Vector3(0, .10, .12);
const SIP_HEAD_MAX_BACK = .36;

function sipHead(nodes) {
  if (nodes.SipHead) return nodes.SipHead;
  const parts = [nodes.Head, nodes.Lips, nodes.Visor];
  if (parts.some(part => !part || part.parent !== nodes.HeadSquash)) return null;
  const head = new THREE.Group(); head.name = 'SipHead';
  nodes.HeadSquash.add(head);
  // Identity reparenting leaves every authored local transform untouched.
  head.add(...parts); nodes.SipHead = head;
  return head;
}

const IDENTITY_QUAT = new THREE.Quaternion();

// Call before applyRig once per frame. poseDrink supplies the active pose
// later in that frame; interrupted sips and Back ease the whole head home.
export function relaxSipHead(nodes, dt, instant = false) {
  const head = nodes.SipHead;
  if (!head) return;
  const remaining = instant ? 0 : Math.exp(-Math.max(0, dt) * 12);
  head.position.multiplyScalar(remaining);
  head.quaternion.slerp(IDENTITY_QUAT, 1 - remaining);
  if (head.position.lengthSq() < 1e-12 && head.quaternion.angleTo(IDENTITY_QUAT) < 1e-6) {
    head.position.set(0, 0, 0); head.quaternion.identity();
  }
}

function rigidBone(from, to, nextFrom, nextTo) {
  const rotation = new THREE.Quaternion().setFromUnitVectors(to.clone().sub(from).normalize(), nextTo.clone().sub(nextFrom).normalize());
  const translation = nextFrom.clone().sub(from.clone().applyQuaternion(rotation));
  return new THREE.Matrix4().compose(translation, rotation, new THREE.Vector3(1, 1, 1));
}

function elbowPose(rest, goal) {
  const { shoulder, elbow, wrist } = rest;
  const upper = shoulder.distanceTo(elbow), forearm = elbow.distanceTo(wrist);
  const direction = goal.clone().sub(shoulder), requested = direction.length();
  if (requested < 1e-8) direction.set(0, 0, 1); else direction.divideScalar(requested);
  const distance = THREE.MathUtils.clamp(requested, Math.abs(upper - forearm) + 1e-5, upper + forearm - 1e-5);
  const end = shoulder.clone().addScaledVector(direction, distance);
  const along = (distance * distance + upper * upper - forearm * forearm) / (2 * distance);
  const bend = elbow.clone().sub(shoulder);
  bend.addScaledVector(direction, -bend.dot(direction));
  if (bend.lengthSq() < 1e-8) {
    bend.set(Math.sign(shoulder.x), -1, 0).addScaledVector(direction, -new THREE.Vector3(Math.sign(shoulder.x), -1, 0).dot(direction));
  }
  const joint = shoulder.clone().addScaledVector(direction, along)
    .addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, upper * upper - along * along)));
  return { upper: rigidBone(shoulder, elbow, shoulder, joint), forearm: rigidBone(elbow, wrist, joint, end) };
}

function writeDualQuaternion(matrix, real, dual) {
  const rotation = new THREE.Quaternion().setFromRotationMatrix(matrix);
  const p = new THREE.Vector3().setFromMatrixPosition(matrix);
  real.set(rotation.x, rotation.y, rotation.z, rotation.w);
  const translation = new THREE.Quaternion(p.x, p.y, p.z, 0).multiply(rotation);
  dual.set(translation.x, translation.y, translation.z, translation.w).multiplyScalar(.5);
}

const sipShader = `
  attribute vec4 sipArmWeights;
  attribute float sipArmSide;
  uniform vec4 uSipReal[7], uSipDual[7];
  uniform mat4 uArmToRig, uArmFromRig;
  uniform mat3 uArmNormalToRig, uArmNormalFromRig;
  vec3 sipRotate(vec4 q, vec3 p) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }
  void sipBlend(out vec4 real, out vec4 dual) {
    int first = sipArmSide < 0.0 ? 1 : 4;
    vec4 reference = uSipReal[first + 2];
    float s0 = dot(uSipReal[0], reference) < 0.0 ? -1.0 : 1.0;
    float s1 = dot(uSipReal[first], reference) < 0.0 ? -1.0 : 1.0;
    float s2 = dot(uSipReal[first + 1], reference) < 0.0 ? -1.0 : 1.0;
    real = uSipReal[0] * (sipArmWeights.x * s0) + uSipReal[first] * (sipArmWeights.y * s1)
      + uSipReal[first + 1] * (sipArmWeights.z * s2) + reference * sipArmWeights.w;
    dual = uSipDual[0] * (sipArmWeights.x * s0) + uSipDual[first] * (sipArmWeights.y * s1)
      + uSipDual[first + 1] * (sipArmWeights.z * s2) + uSipDual[first + 2] * sipArmWeights.w;
    float norm = max(length(real), 0.00001);
    real /= norm; dual /= norm;
    dual -= real * dot(real, dual);
  }
`;

export function anchorShoulders(nodes) {
  nodes.HeadSquash.updateWorldMatrix(true, true);
  const torso = nodes.Mascot ?? nodes.DrinkRig.parent;
  const rigInTorso = torso.matrixWorld.clone().invert().multiply(nodes.DrinkRig.matrixWorld);
  armRest.set(nodes.DrinkRig, { torso, rigInTorso, head: sipHead(nodes) });
  const closure = { value: 0 };
  const real = { value: Array.from({ length: 7 }, () => new THREE.Vector4(0, 0, 0, 1)) };
  const dual = { value: Array.from({ length: 7 }, () => new THREE.Vector4(0, 0, 0, 0)) };
  const anchors = ['Hand', 'Sleeves'].map(name => {
    const mesh = nodes[name];
    const weights = new Float32Array(mesh.geometry.attributes.position.count);
    const gripDirections = new Float32Array(weights.length * 3);
    const armWeights = new Float32Array(weights.length * 4), sides = new Float32Array(weights.length);
    const vertex = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const inverseMesh = new THREE.Matrix3().setFromMatrix4(mesh.matrix.clone().invert());
    for (let i = 0; i < weights.length; i++) {
      vertex.fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrix);
      const attached = THREE.MathUtils.smoothstep(vertex.z, -.98, -.78);
      const forearm = THREE.MathUtils.smoothstep(vertex.z, -.55, -.27);
      const hand = (1 - THREE.MathUtils.smoothstep(Math.abs(vertex.x), .42, .66)) * THREE.MathUtils.smoothstep(vertex.z, -.28, -.02);
      weights[i] = 1 - attached;
      armWeights.set([1 - attached, attached * (1 - forearm), attached * forearm * (1 - hand), attached * forearm * hand], i * 4);
      sides[i] = Math.sign(vertex.x) || 1;
      // Retained as a diagnostic attribute; the rigid hand bone now carries
      // grip closure, instead of per-vertex translations stretching fingers.
      const palmWeight = (1 - THREE.MathUtils.smoothstep(Math.abs(vertex.x), .40, .68)) * THREE.MathUtils.smoothstep(vertex.z, -.45, -.02);
      direction.set(-Math.sign(vertex.x) * palmWeight, 0, 0).applyMatrix3(inverseMesh).toArray(gripDirections, i * 3);
    }
    mesh.geometry.setAttribute('shoulderWeight', new THREE.BufferAttribute(weights, 1));
    mesh.geometry.setAttribute('gripDirection', new THREE.BufferAttribute(gripDirections, 3));
    mesh.geometry.setAttribute('sipArmWeights', new THREE.BufferAttribute(armWeights, 4));
    mesh.geometry.setAttribute('sipArmSide', new THREE.BufferAttribute(sides, 1));
    const fromRig = { value: mesh.matrix.clone().invert() };
    const normalFromRig = { value: new THREE.Matrix3().getNormalMatrix(fromRig.value) };
    const material = mesh.material.clone();
    const compile = mesh.material.onBeforeCompile;
    const cacheKey = mesh.material.customProgramCacheKey();
    material.onBeforeCompile = shader => {
      compile.call(material, shader);
      shader.uniforms.uGripClosure = closure;
      Object.assign(shader.uniforms, { uSipReal: real, uSipDual: dual,
        uArmToRig: { value: mesh.matrix.clone() }, uArmFromRig: fromRig,
        uArmNormalToRig: { value: new THREE.Matrix3().getNormalMatrix(mesh.matrix) }, uArmNormalFromRig: normalFromRig });
      shader.vertexShader = sipShader + shader.vertexShader
        .replace('#include <defaultnormal_vertex>', `
          vec4 sipNormalReal, sipNormalDual;
          sipBlend(sipNormalReal, sipNormalDual);
          objectNormal = normalize(uArmNormalFromRig * sipRotate(sipNormalReal, uArmNormalToRig * objectNormal));
          #include <defaultnormal_vertex>`)
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
          vec4 sipReal, sipDual;
          sipBlend(sipReal, sipDual);
          vec3 sipPoint = (uArmToRig * vec4(transformed, 1.0)).xyz;
          vec3 sipTranslation = 2.0 * (sipReal.w * sipDual.xyz - sipDual.w * sipReal.xyz + cross(sipReal.xyz, sipDual.xyz));
          transformed = (uArmFromRig * vec4(sipRotate(sipReal, sipPoint) + sipTranslation, 1.0)).xyz;`);
    };
    material.customProgramCacheKey = () => cacheKey + '-articulated-sip-dq';
    mesh.material = material;
    return { mesh, fromRig, normalFromRig };
  });
  const current = new THREE.Matrix4(), invCurrent = new THREE.Matrix4();
  const handMat = new THREE.Matrix4(), shiftMat = new THREE.Matrix4(), goalVec = new THREE.Vector3();
  const rotatedWrist = new THREE.Vector3();
  const sideAnatomy = [[-1, 1, anatomy(-1)], [1, 4, anatomy(1)]];
  return (held, dt = 0) => {
    const grip = held?.userData.grip;
    const radius = grip?.bodyRadius * held?.scale.x;
    const target = grip && grip.kind !== 'carton' && Number.isFinite(radius) ? Math.max(0, Math.min(.11, (.237 - radius) * 1.04)) : 0;
    closure.value += (target - closure.value) * (1 - Math.exp(-Math.max(0, dt) * 14));
    nodes.HeadSquash.updateWorldMatrix(true, true);
    bustArmFrame(nodes, current).invert().multiply(nodes.DrinkRig.matrixWorld);
    invCurrent.copy(current).invert();
    for (const [side, index, rest] of sideAnatomy) {
      shiftMat.makeTranslation(-side * closure.value, 0, 0);
      handMat.copy(current).multiply(shiftMat);
      goalVec.copy(rest.wrist).applyMatrix4(handMat);
      const poses = elbowPose(rest, goalVec);
      writeDualQuaternion(poses.upper, real.value[index], dual.value[index]);
      writeDualQuaternion(poses.forearm, real.value[index + 1], dual.value[index + 1]);
      // The head also squashes slightly on a sip. Its scale moves the palm
      // target with the carton, but the hand itself rotates as a rigid grip.
      handMat.extractRotation(current);
      handMat.setPosition(goalVec.sub(rotatedWrist.copy(rest.wrist).applyMatrix4(handMat)));
      writeDualQuaternion(handMat, real.value[index + 2], dual.value[index + 2]);
    }
    for (const { mesh, fromRig, normalFromRig } of anchors) {
      fromRig.value.copy(mesh.matrix).invert().multiply(invCurrent);
      normalFromRig.value.getNormalMatrix(fromRig.value);
    }
  };
}

export function poseDrink(nodes, held, profile, strength) {
  if (!held || profile.kind === 'carton') return;
  const amount = THREE.MathUtils.clamp(strength, 0, 1);
  const calibration = armRest.get(nodes.DrinkRig);
  const grip = held.userData.grip;
  const strawSip = grip.sipStyle === 'straw' && grip.strawTip?.isVector3;
  const contactPoint = strawSip ? grip.strawTip : grip.rim;
  // A straw sip raises an upright bottle. Pouring profiles still use the real
  // open rim and the original larger tilt; the default carton stays untouched.
  let tilt = strawSip ? Math.min(profile.tilt, .12) : profile.tilt;
  if (calibration) {
    // The head participates in a bottle sip: a small backward tilt and lean
    // let the bottle tip visibly without asking short arms to stretch. Move
    // the head, lips and glasses together; the shoulders stay on the body.
    const rig = nodes.DrinkRig, parent = rig.parent;
    rig.updateWorldMatrix(true, true);
    held.updateMatrix();
    let mouth = parent.worldToLocal(nodes.Lips.localToWorld(new THREE.Vector3(.06, .035, .37)));
    const rim = contactPoint.clone().applyMatrix4(held.matrix);
    const baseRotation = rig.quaternion.clone();
    const radius = held.userData.grip.bodyRadius * held.scale.x;
    const closure = Number.isFinite(radius) ? THREE.MathUtils.clamp((.237 - radius) * 1.04, 0, .11) : 0;
    const headToArm = bustArmFrame(nodes).invert().multiply(parent.matrixWorld);
    const canReach = (angle, contact = mouth) => {
      const rotation = baseRotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -angle));
      const position = contact.clone().sub(rim.clone().multiply(rig.scale).applyQuaternion(rotation));
      const pose = headToArm.clone().multiply(new THREE.Matrix4().compose(position, rotation, rig.scale));
      return [-1, 1].every(side => {
        const rest = anatomy(side);
        const wrist = rest.wrist.clone().add(new THREE.Vector3(-side * closure, 0, 0)).applyMatrix4(pose);
        return wrist.distanceTo(rest.shoulder) <= rest.shoulder.distanceTo(rest.elbow) + rest.elbow.distanceTo(rest.wrist) - ARM_BEND_RESERVE;
      });
    };
    if (calibration.head) {
      const head = calibration.head;
      const localMouth = head.worldToLocal(nodes.Lips.localToWorld(new THREE.Vector3(.06, .035, .37)));
      const headAngle = strawSip ? .04 : profile.kind === 'bottle' ? .24 : .18;
      tilt = Math.min(tilt, profile.kind === 'bottle' ? 1.12 : 1.08);
      const fullRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -headAngle);
      const fullMouth = localMouth.clone().sub(SIP_HEAD_PIVOT).applyQuaternion(fullRotation).add(SIP_HEAD_PIVOT);
      let back = 0;
      if (!canReach(tilt, fullMouth)) {
        let low = 0, high = SIP_HEAD_MAX_BACK;
        for (let i = 0; i < 14; i++) {
          const middle = (low + high) / 2;
          const contact = fullMouth.clone().add(new THREE.Vector3(0, 0, -middle));
          if (canReach(tilt, contact)) high = middle; else low = middle;
        }
        back = Math.min(SIP_HEAD_MAX_BACK, high + .012);
      }
      mouth = fullMouth.clone().add(new THREE.Vector3(0, 0, -back));
      head.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -headAngle * amount);
      head.position.copy(SIP_HEAD_PIVOT).sub(SIP_HEAD_PIVOT.clone().applyQuaternion(head.quaternion));
      head.position.z -= back * amount;
      head.updateWorldMatrix(true, true);
    }
    if (!canReach(tilt)) {
      let low = 0, high = tilt;
      for (let i = 0; i < 14; i++) {
        const middle = (low + high) / 2;
        if (canReach(middle)) low = middle; else high = middle;
      }
      tilt = low;
    }
  }
  nodes.DrinkRig.rotateX(-amount * tilt);
  nodes.DrinkRig.updateWorldMatrix(true, true);
  const mouth = nodes.Lips.localToWorld(new THREE.Vector3(.06, .035, .37));
  const rim = held.localToWorld(contactPoint.clone());
  const parent = nodes.DrinkRig.parent;
  const delta = parent.worldToLocal(mouth).sub(parent.worldToLocal(rim));
  nodes.DrinkRig.position.addScaledVector(delta, amount);
}
