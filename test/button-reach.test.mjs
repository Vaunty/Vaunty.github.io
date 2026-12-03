import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createButtonReach } from '../src/button-reach.js';
import { anchorShoulders } from '../src/drink-pose.js';

let source;
async function fixture() {
  source ||= readFile(new URL('../assets/mascot.glb', import.meta.url));
  const bytes = await source, length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length)), bin = bytes.subarray(28 + length);
  await MeshoptDecoder.ready;
  const position = index => {
    const a = json.accessors[index], v = json.bufferViews[a.bufferView], e = v.extensions.EXT_meshopt_compression;
    const data = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(data, e.count, e.byteStride, bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.mode, e.filter);
    const view = new DataView(data.buffer), values = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < 3; k++) values[i * 3 + k] = Math.max(-1, view.getInt16(i * e.byteStride + k * 2, true) / 32767);
    return new THREE.BufferAttribute(values, 3);
  };
  const make = (name, mesh = false) => {
    const data = json.nodes.find(n => n.name === name);
    const node = mesh ? new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()) : new THREE.Group();
    node.name = name; node.position.fromArray(data.translation ?? [0, 0, 0]);
    node.quaternion.fromArray(data.rotation ?? [0, 0, 0, 1]); node.scale.fromArray(data.scale ?? [1, 1, 1]);
    if (mesh) node.geometry.setAttribute('position', position(json.meshes[data.mesh].primitives[0].attributes.POSITION));
    return node;
  };
  const world = new THREE.Group(); world.position.set(2, -.7, 1); world.rotation.set(.18, -.3, .11); world.scale.set(1.2, .85, 1.1);
  const Mascot = make('Mascot'), HeadTrack = make('HeadTrack'), HeadSquash = make('HeadSquash'), DrinkRig = make('DrinkRig');
  world.add(Mascot); Mascot.add(HeadTrack); HeadTrack.add(HeadSquash); HeadSquash.add(DrinkRig);
  const Hand = make('Hand', true), Sleeves = make('Sleeves', true); DrinkRig.add(Hand, Sleeves);
  const nodes = { Mascot, HeadTrack, HeadSquash, DrinkRig, Hand, Sleeves };
  world.updateMatrixWorld(true);
  const anchor = anchorShoulders(nodes), reach = createButtonReach(nodes);
  const meshes = [Hand, Sleeves], shaders = meshes.map(mesh => {
    const program = { uniforms: {}, vertexShader: '#include <defaultnormal_vertex>\n#include <skinning_vertex>\n#include <project_vertex>' };
    mesh.material.onBeforeCompile(program);
    assert(program.vertexShader.includes('buttonBlend(sipReal, sipDual)'), 'The press replaces left-arm bones inside the existing DQ skinning');
    assert(program.vertexShader.includes('buttonBlend(sipNormalReal, sipNormalDual)'), 'Normals follow the identical rigid rotations');
    assert(!program.vertexShader.includes('mat4 buttonPose'), 'Do not linearly blend affine matrices');
    return program;
  });
  return { world, nodes, rig: DrinkRig, reach, meshes, shaders, update(amount, target, normal) { anchor(null, 1); reach.set(amount, target, normal); reach.update(); world.updateMatrixWorld(true); } };
}

function matrix(real, dual) {
  const rotation = new THREE.Quaternion(real.x, real.y, real.z, real.w);
  const translation = new THREE.Quaternion(dual.x, dual.y, dual.z, dual.w).multiply(rotation.clone().conjugate());
  return new THREE.Matrix4().compose(new THREE.Vector3(translation.x * 2, translation.y * 2, translation.z * 2), rotation, new THREE.Vector3(1, 1, 1));
}
function point(mesh, shader, index) {
  const u = shader.uniforms, side = mesh.geometry.attributes.sipArmSide.getX(index);
  const button = side < 0 && u.uButtonActive.value > .5;
  const first = side < 0 ? 1 : 4, indices = button ? [0, 1, 2, 3] : [0, first, first + 1, first + 2];
  const real = button ? u.uButtonReal.value : u.uSipReal.value, dual = button ? u.uButtonDual.value : u.uSipDual.value;
  const weights = new THREE.Vector4().fromBufferAttribute(mesh.geometry.attributes.sipArmWeights, index).toArray();
  const r = new THREE.Vector4(0, 0, 0, 0), d = new THREE.Vector4(0, 0, 0, 0), ref = real[indices[3]];
  indices.forEach((bone, i) => { const sign = real[bone].dot(ref) < 0 ? -1 : 1; r.addScaledVector(real[bone], weights[i] * sign); d.addScaledVector(dual[bone], weights[i] * sign); });
  const norm = r.length(); r.divideScalar(norm); d.divideScalar(norm); d.addScaledVector(r, -r.dot(d));
  return new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index)
    .applyMatrix4(u.uArmToRig.value).applyMatrix4(matrix(r, d)).applyMatrix4(u.uArmFromRig.value).applyMatrix4(mesh.matrixWorld);
}
function samples(f) {
  return f.meshes.map((mesh, m) => {
    const groups = { pinned: [], opposite: [], palm: [], upper: [], forearm: [] }, attrs = mesh.geometry.attributes;
    for (let i = 0; i < attrs.position.count; i++) {
      const side = attrs.sipArmSide.getX(i), w = new THREE.Vector4().fromBufferAttribute(attrs.sipArmWeights, i);
      if (w.x > .99999) groups.pinned.push(i);
      if (side > 0) groups.opposite.push(i);
      if (side < 0) {
        if (w.w > .99999) groups.palm.push(i);
        if (w.y > .99999) groups.upper.push(i);
        if (w.z > .99999) groups.forearm.push(i);
      }
    }
    return { groups, original: Array.from({ length: attrs.position.count }, (_, i) => point(mesh, f.shaders[m], i)) };
  });
}

test('Tracking the cursor turns the bust head without pulling either sleeve off the torso', async () => {
  const f = await fixture();
  f.update(0, null);
  const sleeve = f.nodes.Sleeves, shader = f.shaders[1];
  const weights = sleeve.geometry.attributes.sipArmWeights;
  const seam = [];
  for (let i = 0; i < weights.count; i++) {
    if (weights.getX(i) === 1) seam.push([i, point(sleeve, shader, i)]);
  }
  assert(seam.length > 200);
  for (const yaw of [-.18, .18]) {
    f.nodes.HeadTrack.rotation.set(.05, yaw, -.02);
    f.nodes.HeadSquash.scale.set(.984, 1.032, .984);
    f.update(0, null);
    for (const [index, rest] of seam) {
      assert(point(sleeve, shader, index).distanceTo(rest) < 1e-7);
    }
  }
  // A reach during head tracking uses the very same shoulder frame as the
  // shader. Check the real pad on the real mesh, not just the solved target.
  const key = f.nodes.Mascot.localToWorld(new THREE.Vector3(-1.25, -.23, .4));
  f.update(1, key, new THREE.Vector3(0, 0, 1));
  assert.equal(f.reach.pose.clamped, false);
  const positions = f.nodes.Hand.geometry.attributes.position;
  const restPad = f.reach.rest.contact;
  let distance = Infinity, best;
  for (let i = 0; i < positions.count; i++) {
    const local = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(f.nodes.Hand.matrix);
    if (local.distanceToSquared(restPad) < distance) { best = i; distance = local.distanceToSquared(restPad); }
  }
  assert(point(f.nodes.Hand, f.shaders[0], best).distanceTo(key) < 1e-7);
});

test('Actual frog presses with fixed arm lengths, rigid finger pads and pinned seams through transformed parents', async () => {
  const f = await fixture(); f.update(0, null); const rest = samples(f), anatomy = f.reach.rest;
  assert(rest[0].groups.palm.length > 500, 'Test actual authored fingers, not a six-point proxy');
  const originalTransforms = [f.nodes.Mascot, f.nodes.HeadTrack, f.rig].map(n => n.matrix.clone());
  for (const local of [[-1.34, -.41, -.76], [-1.34, .24, -.76], [-1.34, .89, -.76]]) {
    const target = f.rig.localToWorld(new THREE.Vector3(...local));
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.matrixWorld);
    f.update(1, target, normal); const pose = f.reach.pose;
    assert.equal(pose.clamped, false);
    assert(Math.abs(pose.shoulder.distanceTo(pose.elbow) - anatomy.upperLength) < 1e-10);
    assert(Math.abs(pose.elbow.distanceTo(pose.wrist) - anatomy.forearmLength) < 1e-10);
    assert(pose.contact.clone().applyMatrix4(pose.world).distanceTo(target) < 1e-8);
    const pad = f.nodes.Hand.geometry.attributes.position;
    let contactIndex = -1;
    for (let i = 0; i < pad.count; i++) {
      if (new THREE.Vector3().fromBufferAttribute(pad, i).applyMatrix4(f.nodes.Hand.matrix).distanceTo(anatomy.contact) < 1e-8) { contactIndex = i; break; }
    }
    assert(contactIndex >= 0);
    assert(point(f.nodes.Hand, f.shaders[0], contactIndex).distanceTo(target) < 1e-7, 'The GPU-deformed finger surface, not only the ideal joint, touches the key');
    for (let m = 0; m < f.meshes.length; m++) {
      const mesh = f.meshes[m], program = f.shaders[m], { groups, original } = rest[m];
      for (const group of ['pinned', 'opposite']) for (const i of groups[group]) assert(point(mesh, program, i).distanceTo(original[i]) < 1e-7, group);
      for (const group of ['palm', 'upper', 'forearm']) {
        const indices = groups[group];
        for (let i = 0; i + 17 < indices.length; i += 19) {
          const a = indices[i], b = indices[i + 17];
          // Remove the deliberately nonuniform scene parent scale before
          // measuring local surface thickness under rigid bone rotations.
          const inverse = pose.world.clone().invert();
          const before = original[a].clone().applyMatrix4(inverse).distanceTo(original[b].clone().applyMatrix4(inverse));
          const after = point(mesh, program, a).applyMatrix4(inverse).distanceTo(point(mesh, program, b).applyMatrix4(inverse));
          assert(Math.abs(before - after) < 1e-6, `${group} thickness/hand scale cannot stretch`);
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      const bone = pose.bones[i], basis = new THREE.Matrix3().setFromMatrix4(bone).elements;
      assert(Math.abs(bone.determinant() - 1) < 1e-10);
      for (const start of [0, 3, 6]) assert(Math.abs(Math.hypot(...basis.slice(start, start + 3)) - 1) < 1e-10);
    }
  }
  [f.nodes.Mascot, f.nodes.HeadTrack, f.rig].forEach((n, i) => assert(n.matrix.equals(originalTransforms[i])));
});

test('The actual surface moves continuously through reach/return and returns exactly to the original sip rig', async () => {
  const f = await fixture(); f.update(0, null); const rest = samples(f);
  const target = f.rig.localToWorld(new THREE.Vector3(-1.34, .89, -.76));
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.matrixWorld);
  let previous = rest.map(item => item.original);
  for (let frame = 1; frame <= 120; frame++) {
    const amount = frame <= 60 ? frame / 60 : (120 - frame) / 60;
    f.update(amount, target, normal);
    for (let m = 0; m < f.meshes.length; m++) {
      const current = previous[m].slice();
      for (let i = 0; i < current.length; i += 11) {
        current[i] = point(f.meshes[m], f.shaders[m], i);
        assert(current[i].distanceTo(previous[m][i]) < .09, 'No elbow flip or discontinuous hand snap between adjacent poses');
      }
      previous[m] = current;
    }
  }
  f.update(1, null);
  for (let m = 0; m < f.meshes.length; m++) for (let i = 0; i < rest[m].original.length; i += 7) {
    assert(point(f.meshes[m], f.shaders[m], i).distanceTo(rest[m].original[i]) < 1e-7);
  }
  // A bad incoming anchor is visibly out of reach, never a stretched arm.
  f.update(1, f.rig.localToWorld(new THREE.Vector3(-6, 4, 0)), normal);
  assert.equal(f.reach.pose.clamped, true);
  assert(f.reach.pose.wrist.distanceTo(f.reach.pose.shoulder) <= f.reach.rest.reachLimit + 1e-9);
});

test('A compact 2x4 bank uses one settled stance for every key; tall legacy rows receive only necessary correction', async () => {
  const f = await fixture(); const normal = new THREE.Vector3(0, 0, 1).transformDirection(f.rig.matrixWorld);
  const compact = [-.25, .25].flatMap(x => [-.6, -.2, .2, .6].map(y => f.rig.localToWorld(new THREE.Vector3(-2 + x, .8 + y, -.7))));
  const plans = compact.map(target => f.reach.planStance(compact, target, normal));
  for (const plan of plans) { assert.equal(plan.correction, 0); assert(plan.delta.distanceTo(plans[0].delta) < 1e-9); }
  const tall = [-1.7, -1.2, -.7, -.2, .2, .7, 1.2, 1.7].map(y => f.rig.localToWorld(new THREE.Vector3(-2, .8 + y, -.7)));
  for (const target of tall) {
    const plan = f.reach.planStance(tall, target, normal);
    assert(Math.abs(plan.correction) < .65, 'Never translate the body by the full selected row height');
    f.nodes.Mascot.position.copy(plan.delta); f.world.updateMatrixWorld(true);
    f.update(1, target, normal);
    assert.equal(f.reach.pose.clamped, false, 'Minimum staging correction leaves actual fixed-length reach feasible');
    assert(f.reach.pose.contact.clone().applyMatrix4(f.reach.pose.world).distanceTo(target) < 1e-7);
    f.nodes.Mascot.position.set(0, 0, 0); f.world.updateMatrixWorld(true);
  }
});

test('Authored sleeve and elbow stay in front of the tilted cabinet plane while the real finger pad touches it', async () => {
  const f = await fixture();
  const localNormal = new THREE.Vector3(-.4, .02, .92).normalize();
  const normal = localNormal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(f.rig.matrixWorld));
  const center = new THREE.Vector3(-2, .8, -.7);
  const bank = [-.3, .3].flatMap(x => [-.45, -.15, .15, .45].map(y => {
    const z = -(localNormal.x * x + localNormal.y * y) / localNormal.z;
    return f.rig.localToWorld(center.clone().add(new THREE.Vector3(x, y, z)));
  }));
  for (const target of bank) {
    const plan = f.reach.planStance(bank, target, normal);
    assert.equal(plan.correction, 0, 'Comfortable bank needs no per-key torso shift');
    f.nodes.Mascot.position.copy(plan.delta); f.world.updateMatrixWorld(true); f.update(1, target, normal);
    const pose = f.reach.pose;
    const signed = point => point.clone().sub(target).dot(normal);
    assert(signed(pose.shoulder.clone().applyMatrix4(pose.world)) > .20, 'The shoulder surface must clear the cabinet front');
    assert(signed(pose.elbow.clone().applyMatrix4(pose.world)) > .20, 'Bend the elbow outward from the door');
    let minimum = Infinity, sample;
    for (let m = 0; m < f.meshes.length; m++) {
      const mesh = f.meshes[m];
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        if (mesh.geometry.attributes.sipArmSide.getX(i) >= 0) continue;
        const distance = signed(point(mesh, f.shaders[m], i));
        if (distance < minimum) { minimum = distance; sample = { mesh: mesh.name, i, weights: new THREE.Vector4().fromBufferAttribute(mesh.geometry.attributes.sipArmWeights, i).toArray(), rest: new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrix).toArray() }; }
      }
    }
    assert(minimum > -.045, `No buried sleeve/forearm; only finger-pad contact tolerance is allowed (${minimum}, ${JSON.stringify({sample,contact:f.reach.rest.contact.toArray(),clamped:pose.clamped,wrist:signed(pose.wrist.clone().applyMatrix4(pose.world)),elbow:signed(pose.elbow.clone().applyMatrix4(pose.world)),clearance:plan.clearance,center:plan.bankCenter.toArray()})})`);
    assert(pose.contact.clone().applyMatrix4(pose.world).distanceTo(target) < 1e-7);
    f.nodes.Mascot.position.set(0, 0, 0); f.world.updateMatrixWorld(true);
  }
});
