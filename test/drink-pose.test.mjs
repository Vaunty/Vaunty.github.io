import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fitDrink, poseDrink, anchorShoulders, relaxSipHead, prepareServedDrink } from '../src/drink-pose.js';

test('Drink sizing ignores deformed carton bounds and preserves package proportions', () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1.27));
  box.scale.setScalar(.26); box.position.y = .26;
  const exaggerated = box.geometry.attributes.position.clone();
  for (let i = 0; i < exaggerated.count; i++) exaggerated.setXYZ(i, exaggerated.getX(i) * 9, exaggerated.getY(i) * 9, exaggerated.getZ(i));
  box.geometry.morphAttributes.position = [exaggerated];
  box.geometry.computeBoundingBox();
  for (const kind of ['can', 'bottle', 'carton']) {
    const drink = new THREE.Group();
    drink.add(new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, kind === 'bottle' ? 1.5 : .9, 24)));
    drink.userData.grip = fitDrink(drink, { kind }, box);
    assert.equal(drink.userData.grip.authored, false, 'Legacy assets retain the calibrated geometry fallback');
    const size = new THREE.Box3().setFromObject(drink).getSize(new THREE.Vector3());
    assert(size.x <= .521, 'The drink must fit the resting palms, not expanded morph bounds');
    assert.equal(drink.scale.x, drink.scale.y);
    assert.equal(drink.scale.x, drink.scale.z);
    assert(Math.abs(size.y / size.x - (kind === 'bottle' ? 2.5 : 1.5)) < 1e-6);
  }
});

test('Authored nested grip and spout markers fit the palms independently of decorative caps', () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1.27));
  box.scale.setScalar(.26); box.position.y = .26;
  const parent = new THREE.Group(); parent.position.set(8, 5, -3); parent.rotation.set(.3, -.6, .2); parent.scale.set(1.2, .8, 1.1);
  const held = new THREE.Group(); held.position.set(9, -4, 2); held.rotation.set(.2, .5, .7); held.scale.setScalar(3); parent.add(held);
  const wrapper = new THREE.Group(); wrapper.position.set(.4, -.2, .1); wrapper.rotation.set(0, .35, .1); held.add(wrapper);
  const template = new THREE.Group(); template.name = 'Drink_projects'; template.position.set(-.15, .12, .25); template.rotation.set(.08, -.2, .12); template.scale.set(1.1, .85, 1.25); wrapper.add(template);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, .85, 16)); body.name = 'Drink_projects_Body'; template.add(body);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20)); cap.name = 'Drink_projects_Cap'; cap.position.y = 12; template.add(cap);
  template.userData.drink = {
    kind: 'bottle', diameter: .28, height: .85, bodyRadius: .14,
    grip: [0, -.08, 0], spout: [.01, .412, -.02], spoutNormal: [0, 1, 0],
    capNode: cap.name, capHeight: .0425, tabNode: null, bodyNode: body.name,
  };
  wrapper.updateMatrix(); template.updateMatrix();
  const intoHeld = wrapper.matrix.clone().multiply(template.matrix);
  const expectedGrip = new THREE.Vector3(0, -.08, 0).applyMatrix4(intoHeld);
  const expectedRim = new THREE.Vector3(.01, .412, -.02).applyMatrix4(intoHeld);
  const expectedNormal = new THREE.Vector3(0, 1, 0).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(intoHeld));
  const undecorated = held.clone(true); undecorated.getObjectByName(cap.name).removeFromParent();
  const result = fitDrink(held, { kind: 'bottle' }, box);
  const control = fitDrink(undecorated, { kind: 'bottle' }, box);

  assert.equal(result.authored, true);
  assert.equal(result.templateNode, template.name);
  assert.equal(result.capNode, cap.name);
  assert.equal(result.bodyNode, body.name);
  assert.equal(result.tabNode, null);
  assert(result.gripPoint.distanceTo(expectedGrip) < 1e-12);
  assert(result.rim.distanceTo(expectedRim) < 1e-12, 'Use the authored opening, not the highest cap vertex');
  assert(result.spoutNormal.distanceTo(expectedNormal) < 1e-12);
  assert(Math.abs(result.spoutNormal.length() - 1) < 1e-12);
  assert(result.gripPoint.clone().applyMatrix4(held.matrix).distanceTo(new THREE.Vector3(0, .26, 0)) < 1e-12, 'Grip center lands at the original carton/palm center');
  assert(Math.abs(result.fitScale - control.fitScale) < 1e-12, 'Decorative geometry cannot shrink or enlarge the authored body fit');
  const fittedBody = new THREE.Box3().setFromBufferAttribute(body.geometry.attributes.position).applyMatrix4(intoHeld).getSize(new THREE.Vector3()).multiplyScalar(result.fitScale);
  assert(fittedBody.x <= .52 * .81 + 1e-7);
  assert(fittedBody.y <= .52 * 1.92 + 1e-7);
  assert.deepEqual(held.quaternion.toArray(), [0, 0, 0, 1]);
  assert.equal(held.scale.x, held.scale.y);
  assert.equal(held.scale.x, held.scale.z);
  held.userData.grip = result;
  assert.doesNotThrow(() => held.clone(true), 'Returned metadata contains no cyclic Object3D references');
});

test('Can metadata uses its drinking opening and body radius when no diameter is supplied', () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1.27)); box.scale.setScalar(.26); box.position.y = .26;
  const held = new THREE.Group(), template = new THREE.Group(); held.add(template);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.165, .165, .6, 16)); body.name = 'Drink_timeline_Body'; template.add(body);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(.075, .01, .185)); tab.name = 'Drink_timeline_Tab'; tab.position.y = .289; template.add(tab);
  template.name = 'Drink_timeline';
  template.userData.drink = {
    kind: 'can', height: .6, bodyRadius: .165, grip: [0, -.03, 0],
    spout: [0, .282, .105], spoutNormal: [0, 1, 0], tabNode: tab.name, bodyNode: body.name, capNode: null,
  };
  const result = fitDrink(held, { kind: 'can' }, box);
  assert.deepEqual(result.rim.toArray(), [0, .282, .105]);
  assert.equal(result.diameter, .33);
  assert.equal(result.bodyRadius, .165);
  assert.equal(result.capNode, null);
  assert.equal(result.tabNode, tab.name);
  assert(Math.abs(result.gripPoint.clone().applyMatrix4(held.matrix).y - .26) < 1e-12);
  assert(result.diameter * result.fitScale <= .52 * .92);
});

function strawBottle() {
  const template = new THREE.Group(); template.name = 'Drink_activity';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, .896, 16));
  body.name = 'Drink_activity_Body';
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.075, .075, .03, 12));
  cap.name = 'Drink_activity_Cap'; cap.position.y = .448;
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .28, 8));
  straw.name = 'Drink_activity_Straw'; straw.position.set(.04, .5, -.10); straw.visible = false;
  template.add(body, cap, straw);
  template.userData.drink = {
    kind: 'bottle', diameter: .36, height: .896, bodyRadius: .18,
    grip: [0, -.08, 0], spout: [0, .427, 0], spoutNormal: [0, 1, 0],
    capNode: cap.name, bodyNode: body.name, strawNode: straw.name,
    strawTip: [.04, .64, -.10], strawNormal: [0, .8, -.6], sipStyle: 'straw',
  };
  return template;
}

test('Served bottle opens and reveals its own straw without changing capped display stock', () => {
  const stock = strawBottle(), served = stock.clone(true), data = stock.userData.drink;
  prepareServedDrink(served);
  assert.equal(served.getObjectByName(data.capNode), undefined);
  assert.equal(served.getObjectByName(data.strawNode).visible, true);
  assert.equal(stock.getObjectByName(data.capNode).visible, true);
  assert.equal(stock.getObjectByName(data.strawNode).visible, false);
  assert.equal(served.getObjectByName(data.bodyNode).geometry, stock.getObjectByName(data.bodyNode).geometry);
  prepareServedDrink(served);
  assert(served.getObjectByName(data.bodyNode), 'Repeated preparation never removes the bottle body');
});

test('Nested straw markers stay separate from the physical bottle opening and cannot alter its fit', () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1.27)); box.scale.setScalar(.26); box.position.y = .26;
  const held = new THREE.Group(), wrapper = new THREE.Group(), template = strawBottle();
  held.add(wrapper); wrapper.add(template);
  wrapper.position.set(.2, -.1, .3); wrapper.rotation.set(.1, -.2, .12); wrapper.scale.set(1.1, .9, 1.2);
  template.position.set(.03, .07, -.04); template.rotation.set(.08, .13, -.05);
  wrapper.updateMatrix(); template.updateMatrix();
  const intoHeld = wrapper.matrix.clone().multiply(template.matrix), data = template.userData.drink;
  const control = held.clone(true); delete control.getObjectByName(template.name).userData.drink.sipStyle;
  prepareServedDrink(held);
  const fit = fitDrink(held, { kind: 'bottle' }, box), ordinary = fitDrink(control, { kind: 'bottle' }, box);
  assert.equal(fit.sipStyle, 'straw'); assert.equal(fit.strawNode, data.strawNode);
  assert(fit.rim.distanceTo(new THREE.Vector3().fromArray(data.spout).applyMatrix4(intoHeld)) < 1e-12);
  assert(fit.strawTip.distanceTo(new THREE.Vector3().fromArray(data.strawTip).applyMatrix4(intoHeld)) < 1e-12);
  assert(fit.strawNormal.distanceTo(new THREE.Vector3().fromArray(data.strawNormal).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(intoHeld))) < 1e-12);
  assert(Math.abs(fit.strawNormal.length() - 1) < 1e-12);
  assert.equal(fit.fitScale, ordinary.fitScale, 'The tall straw does not resize the bottle to fit the palms');
  assert(fit.gripPoint.distanceTo(ordinary.gripPoint) < 1e-12);
  assert(fit.strawTip.distanceTo(fit.rim) > .1, 'The bottle mouth remains the bottle mouth');
  held.userData.grip = fit; assert.doesNotThrow(() => held.clone(true));
});

test('Broken or incomplete straw metadata safely uses the real bottle mouth', () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry(.52, .52, .33));
  for (const change of [
    { strawNode: 'missing' }, { strawNode: 'Drink_activity_Body' }, { strawNode: 'Drink_activity' },
    { strawTip: [NaN, .6, 0] }, { strawNormal: [0, 0, 0] }, { sipStyle: undefined },
  ]) {
    const held = strawBottle(); Object.assign(held.userData.drink, change);
    prepareServedDrink(held);
    const fit = fitDrink(held, { kind: 'bottle' }, box);
    assert.equal(fit.sipStyle, 'rim'); assert.equal(fit.strawTip, null);
    assert(fit.rim.distanceTo(new THREE.Vector3(0, .427, 0)) < 1e-12);
    assert.equal(held.getObjectByName('Drink_activity_Straw').visible, false);
    assert(held.getObjectByName('Drink_activity_Body'));
  }
});

test('Incomplete authored metadata falls back without producing invalid transforms', () => {
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1.27)); box.scale.setScalar(.26); box.position.y = .26;
  const held = new THREE.Group(); held.add(new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .7, 16)));
  held.userData.drink = { diameter: .4, height: .7, grip: [0, -.03, 0], spout: [NaN, .3, 0] };
  const result = fitDrink(held, { kind: 'can' }, box);
  assert.equal(result.authored, false);
  assert([...held.position.toArray(), ...held.scale.toArray(), ...result.rim.toArray()].every(Number.isFinite));
  assert.equal(result.capNode, null);
});

test('Sip contact stays on the mouth through character and parent rotations', () => {
  const parent = new THREE.Group(); parent.rotation.set(.3, -.2, .15); parent.position.set(2, -.4, 1);
  const rig = new THREE.Group(); rig.position.set(0, -.49, .94); parent.add(rig);
  const lips = new THREE.Object3D(); lips.position.set(0, .31, .73); lips.scale.setScalar(.75); parent.add(lips);
  const held = new THREE.Group(); held.position.y = .25; rig.add(held);
  held.userData.grip = { rim: new THREE.Vector3(0, .4, -.12) };
  poseDrink({ DrinkRig: rig, Lips: lips }, held, { kind: 'can', tilt: .45 }, 1);
  const rim = held.localToWorld(held.userData.grip.rim.clone());
  const mouth = lips.localToWorld(new THREE.Vector3(.06, .035, .37));
  assert(rim.distanceTo(mouth) < 1e-8);
});

test('Shoulder weights pin the rear seam while allowing the front cuff to follow the drink', () => {
  const head = new THREE.Group(), rig = new THREE.Group(); head.add(rig);
  const mesh = () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([.45, 0, -1, 1, 0, -.2], 3));
    const result = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()); rig.add(result); return result;
  };
  const Hand = mesh(), Sleeves = mesh(); head.updateMatrixWorld(true);
  const update = anchorShoulders({ Hand, Sleeves, DrinkRig: rig, HeadSquash: head });
  const weights = Sleeves.geometry.attributes.shoulderWeight;
  assert.equal(weights.getX(0), 1);
  assert.equal(weights.getX(1), 0);
  rig.rotation.x = -.4; update();
});

function localBounds(mesh, parent) {
  parent.updateWorldMatrix(true, true);
  mesh.updateWorldMatrix(true, false);
  const matrix = parent.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  return new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(matrix);
}

test('Selected carton stays on the original box and its foil meets the tilted straw through transformed parents', () => {
  for (const attachedBeforeFit of [false, true]) {
    const world = new THREE.Group();
    world.position.set(4, 2, -3); world.rotation.set(.35, -.5, .17); world.scale.set(1.2, .8, 1.1);
    const rig = new THREE.Group(); rig.position.set(.1, -.45, .9); rig.rotation.set(.03, .08, -.05); world.add(rig);
    const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 1.28));
    box.scale.setScalar(.26); box.position.y = .26; rig.add(box);
    const straw = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .7, 32));
    straw.position.set(.12, .68, -.07); straw.rotation.set(-.1, 0, .22); rig.add(straw);
    const template = new THREE.Group(); template.name = 'Drink_activity'; template.position.set(.12, -.07, .05);
    const body = new THREE.Mesh(new THREE.BoxGeometry(.5, .5, .32)); body.name = 'Drink_activity_Body'; template.add(body);
    const foil = new THREE.Mesh(new THREE.CylinderGeometry(.034, .034, .006, 32));
    foil.name = 'Drink_activity_StrawFoil'; foil.position.set(.08, .253, -.06); template.add(foil);
    template.userData.drink = {
      kind: 'carton', diameter: .5, height: .5, depth: .32, size: [.5, .5, .32],
      grip: [0, -.05, 0], spout: [.08, .253, -.06], spoutNormal: [0, 1, 0], bodyNode: body.name,
    };
    const templatePosition = foil.position.toArray(), templateScale = foil.scale.toArray();
    const templateVertices = foil.geometry.attributes.position.array.slice();
    const held = new THREE.Group(); held.add(template.clone(true));
    if (attachedBeforeFit) rig.add(held);
    world.updateMatrixWorld(true);
    const result = fitDrink(held, { kind: 'carton' }, box, straw);
    if (!attachedBeforeFit) rig.add(held);
    world.updateMatrixWorld(true);
    const heldBody = held.getObjectByName(body.name), heldFoil = held.getObjectByName(foil.name);
    const original = localBounds(box, rig), fitted = localBounds(heldBody, rig);
    assert(fitted.min.distanceTo(original.min) < 1e-7, 'The foil correction must not move or resize the carton body');
    assert(fitted.max.distanceTo(original.max) < 1e-7);
    assert(Math.abs(held.rotation.y - Math.PI) < 1e-12, 'The carton uses the authored rear straw-entry orientation');
    const foilBounds = localBounds(heldFoil, rig), entry = foilBounds.getCenter(new THREE.Vector3());
    // A plane intersects a straight tube on its centerline; this independent
    // geometric reference does not repeat the production triangle-edge search.
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(straw.quaternion);
    const expected = straw.position.clone().addScaledVector(axis, (entry.y - straw.position.y) / axis.y);
    assert(entry.distanceTo(expected) < 1e-7, 'Foil center must coincide with the straw at the foil plane');
    assert(held.localToWorld(result.rim.clone()).distanceTo(rig.localToWorld(expected.clone())) < 1e-7, 'Returned rim marker follows the relocated opening in world space');
    const opening = foilBounds.getSize(new THREE.Vector3());
    assert(opening.x > .05 * Math.sqrt(1 + (axis.x / axis.y) ** 2));
    assert(opening.z > .05 * Math.sqrt(1 + (axis.z / axis.y) ** 2), 'Foil leaves clearance around the tilted tube');
    assert.deepEqual(foil.position.toArray(), templatePosition, 'Fitting the held clone must not move the vending template foil');
    assert.deepEqual(foil.scale.toArray(), templateScale);
    assert.deepEqual(foil.geometry.attributes.position.array, templateVertices, 'Shared source geometry remains untouched');
    const firstPosition = heldFoil.position.clone(), firstScale = heldFoil.scale.clone();
    fitDrink(held, { kind: 'carton' }, box, straw);
    assert(heldFoil.position.distanceTo(firstPosition) < 1e-7, 'Repeated preparation does not accumulate foil offsets');
    assert(heldFoil.scale.distanceTo(firstScale) < 1e-7, 'Repeated preparation does not accumulate foil scaling');
  }
});

function gripFixture() {
  const world = new THREE.Group(); world.position.set(2, -1, 3); world.rotation.set(.2, -.3, .12);
  const head = new THREE.Group(); head.rotation.set(.08, -.1, .04); world.add(head);
  const rig = new THREE.Group(); rig.position.set(0, -.49, .94); rig.rotation.set(.08, .06, -.1); head.add(rig);
  const points = [[.3, .2, .08], [-.3, .2, .08], [.45, .1, -1], [-.45, .1, -1], [.9, .15, -.2], [.5, .1, -.25], [.4, .1, -.72]];
  const make = (position, rotation, scale) => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
    mesh.position.fromArray(position); mesh.rotation.set(...rotation); mesh.scale.fromArray(scale); mesh.updateMatrix();
    const inverse = mesh.matrix.clone().invert();
    const vertices = points.flatMap(point => new THREE.Vector3().fromArray(point).applyMatrix4(inverse).toArray());
    mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); rig.add(mesh);
    return mesh;
  };
  const Hand = make([.1, .07, -.14], [.1, -.2, .3], [1.2, .8, 1.1]);
  const Sleeves = make([-.1, .15, -.5], [-.1, .15, -.2], [.7, 1.3, 1.1]);
  world.updateMatrixWorld(true);
  const restRig = rig.matrix.clone();
  const update = anchorShoulders({ Hand, Sleeves, DrinkRig: rig, HeadSquash: head });
  const compile = mesh => {
    const shader = { uniforms: {}, vertexShader: '#include <defaultnormal_vertex>\n#include <skinning_vertex>' };
    mesh.material.onBeforeCompile(shader);
    assert(shader.vertexShader.includes('sipBlend(sipReal, sipDual)'), 'The GPU uses the joint rotations and rigid hand transform');
    return shader;
  };
  return { world, head, rig, meshes: [Hand, Sleeves], shaders: [compile(Hand), compile(Sleeves)], restRig, update };
}

test('Grip directions are inward unit translations in rig space, independent of mesh scale and rotation', () => {
  const { meshes, shaders } = gripFixture();
  assert.equal(shaders[0].uniforms.uGripClosure, shaders[1].uniforms.uGripClosure, 'Hands and sleeves share one smoothly varying closure');
  for (const mesh of meshes) {
    const directions = mesh.geometry.attributes.gripDirection;
    const linear = new THREE.Matrix3().setFromMatrix4(mesh.matrix);
    const direction = index => new THREE.Vector3().fromBufferAttribute(directions, index).applyMatrix3(linear);
    assert(direction(0).distanceTo(new THREE.Vector3(-1, 0, 0)) < 1e-6);
    assert(direction(1).distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6);
    for (const index of [2, 3, 4, 6]) assert(direction(index).length() < 1e-7, 'Rear seams and outer cuffs must not close toward the drink');
    assert(direction(5).x < 0 && direction(5).length() > 0 && direction(5).length() < 1, 'Intermediate palm vertices blend smoothly into the unchanged arm');
  }
});

test('Narrow-drink grip closes smoothly while sip motion leaves rear shoulder anchors fixed', () => {
  const { head, rig, meshes, shaders, restRig, update } = gripFixture();
  const held = new THREE.Group(); held.scale.setScalar(1.25);
  held.userData.grip = { kind: 'can', bodyRadius: .14 };
  const closure = shaders[0].uniforms.uGripClosure;
  update(held, 0); assert.equal(closure.value, 0);
  update(held, 1 / 60);
  const first = closure.value;
  assert(first > 0 && first < .025, 'The fingers must not snap to the new narrow grip');
  update(held, 1);
  assert(closure.value > .06 && closure.value < .067, 'Scaled can radius produces the calibrated palm closure');
  rig.position.y += .2; rig.position.z += .12; rig.rotateX(-.45); head.rotateY(.2);
  update(held, 1 / 60);
  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m], shader = shaders[m];
    const positions = mesh.geometry.attributes.position;
    for (const i of [0, 1, 2, 3]) {
      const original = new THREE.Vector3().fromBufferAttribute(positions, i);
      const result = sipVertex(mesh, shader, i);
      if (i >= 2) {
        const expected = original.applyMatrix4(mesh.matrix).applyMatrix4(restRig).applyMatrix4(head.matrixWorld);
        assert(result.distanceTo(expected) < 1e-7, 'Rear shoulder seams remain attached during the drink lift');
      } else {
        const before = original.applyMatrix4(mesh.matrix);
        const after = rig.worldToLocal(result);
        assert(Math.abs(after.x - before.x - (i === 0 ? -closure.value : closure.value)) < 1e-7);
        assert(Math.abs(after.y - before.y) < 1e-7 && Math.abs(after.z - before.z) < 1e-7, 'Closing the grip adds no vertical or depth drift');
      }
    }
  }
  held.userData.grip = { kind: 'bottle', bodyRadius: .08 };
  update(held, 1);
  assert(closure.value > .109 && closure.value <= .11, 'An even narrower bottle closes further but respects the anatomical travel limit');
  const tightened = closure.value;
  held.userData.grip.kind = 'carton'; update(held, 1 / 60);
  assert(closure.value > 0 && closure.value < tightened, 'Returning to the carton releases the fingers gradually');
  update(held, 1);
  assert(closure.value < 1e-6);
});

function dualMatrix(real, dual) {
  const rotation = new THREE.Quaternion(real.x, real.y, real.z, real.w).normalize();
  const translation = new THREE.Quaternion(dual.x, dual.y, dual.z, dual.w).multiply(rotation.clone().conjugate());
  return new THREE.Matrix4().compose(new THREE.Vector3(translation.x, translation.y, translation.z).multiplyScalar(2), rotation, new THREE.Vector3(1, 1, 1));
}

function sipVertex(mesh, shader, index) {
  const u = shader.uniforms;
  const weights = new THREE.Vector4().fromBufferAttribute(mesh.geometry.attributes.sipArmWeights, index);
  const first = mesh.geometry.attributes.sipArmSide.getX(index) < 0 ? 1 : 4;
  const reference = u.uSipReal.value[first + 2];
  const real = new THREE.Vector4(0, 0, 0, 0), dual = new THREE.Vector4(0, 0, 0, 0);
  for (const [bone, weight] of [[0, weights.x], [first, weights.y], [first + 1, weights.z], [first + 2, weights.w]]) {
    const sign = u.uSipReal.value[bone].dot(reference) < 0 ? -1 : 1;
    real.addScaledVector(u.uSipReal.value[bone], weight * sign);
    dual.addScaledVector(u.uSipDual.value[bone], weight * sign);
  }
  const length = real.length(); real.divideScalar(length); dual.divideScalar(length);
  dual.addScaledVector(real, -real.dot(dual));
  return new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index)
    .applyMatrix4(u.uArmToRig.value).applyMatrix4(dualMatrix(real, dual)).applyMatrix4(u.uArmFromRig.value).applyMatrix4(mesh.matrixWorld);
}

let originalAsset;
async function authoredArmFixture() {
  originalAsset ||= readFile(new URL('../assets/mascot.glb', import.meta.url));
  const bytes = await originalAsset, jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength)), binary = bytes.subarray(28 + jsonLength);
  await MeshoptDecoder.ready;
  const positionAttribute = accessorIndex => {
    const accessor = json.accessors[accessorIndex], view = json.bufferViews[accessor.bufferView];
    const compression = view.extensions.EXT_meshopt_compression;
    const decoded = new Uint8Array(compression.count * compression.byteStride);
    MeshoptDecoder.decodeGltfBuffer(decoded, compression.count, compression.byteStride,
      binary.subarray(compression.byteOffset, compression.byteOffset + compression.byteLength), compression.mode, compression.filter);
    const data = new DataView(decoded.buffer), values = new Float32Array(accessor.count * 3);
    for (let i = 0; i < accessor.count; i++) for (let k = 0; k < 3; k++) {
      values[i * 3 + k] = Math.max(-1, data.getInt16(i * compression.byteStride + k * 2, true) / 32767);
    }
    return new THREE.BufferAttribute(values, 3);
  };
  const object = (name, mesh = false) => {
    const data = json.nodes.find(node => node.name === name);
    const node = mesh ? new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()) : new THREE.Group();
    node.name = name; node.position.fromArray(data.translation || [0, 0, 0]);
    node.quaternion.fromArray(data.rotation || [0, 0, 0, 1]); node.scale.fromArray(data.scale || [1, 1, 1]);
    if (mesh) node.geometry.setAttribute('position', positionAttribute(json.meshes[data.mesh].primitives[0].attributes.POSITION));
    return node;
  };
  const world = new THREE.Group(); world.position.set(2, -1, 3); world.rotation.set(.2, -.3, .12); world.scale.set(1.2, .8, 1.1);
  const head = new THREE.Group(); head.rotation.set(.05, -.08, .03); world.add(head);
  const rig = object('DrinkRig'), lips = object('Lips'), face = object('Head'), visor = object('Visor'); head.add(rig, lips, face, visor);
  const Hand = object('Hand', true), Sleeves = object('Sleeves', true), Box = object('Box', true); rig.add(Hand, Sleeves, Box);
  world.updateMatrixWorld(true);
  const nodes = { HeadSquash: head, DrinkRig: rig, Lips: lips, Head: face, Visor: visor, Hand, Sleeves, Box }, restRig = rig.matrix.clone();
  const update = anchorShoulders(nodes);
  const meshes = [Hand, Sleeves], shaders = meshes.map(mesh => {
    const shader = { uniforms: {}, vertexShader: '#include <defaultnormal_vertex>\n#include <skinning_vertex>' };
    mesh.material.onBeforeCompile(shader); return shader;
  });
  const reset = () => restRig.decompose(rig.position, rig.quaternion, rig.scale);
  return { world, head, rig, nodes, meshes, shaders, restRig, update, reset };
}

function beverage(kind, box, rig) {
  const drink = new THREE.Group(), template = new THREE.Group(); template.name = `Drink_${kind}`; drink.add(template);
  const radius = kind === 'can' ? .165 : .14, height = kind === 'can' ? .6 : .85;
  template.userData.drink = { kind, diameter: radius * 2, height, bodyRadius: radius,
    grip: [0, kind === 'can' ? -.03 : -.08, 0], spout: [0, kind === 'can' ? .282 : .412, kind === 'can' ? .105 : 0], spoutNormal: [0, 1, 0] };
  template.add(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 12), new THREE.MeshStandardMaterial()));
  drink.userData.grip = fitDrink(drink, { kind }, box); rig.add(drink);
  return drink;
}

test('Actual authored hands and sleeves remain unchanged for the original carton at rest', async () => {
  const f = await authoredArmFixture();
  for (let m = 0; m < f.meshes.length; m++) {
    const mesh = f.meshes[m];
    const expected = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, 0).applyMatrix4(mesh.matrixWorld);
    assert(sipVertex(mesh, f.shaders[m], 0).distanceTo(expected) < 1e-7, 'The first render before update() must not apply the mesh transform twice');
  }
  f.nodes.Box.userData.grip = { kind: 'carton', bodyRadius: .26 };
  poseDrink(f.nodes, f.nodes.Box, { kind: 'carton', tilt: .12 }, 1);
  f.head.rotateX(.06); f.head.rotateY(.04);
  f.update(f.nodes.Box, 1);
  for (let m = 0; m < f.meshes.length; m++) {
    const mesh = f.meshes[m], position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i += 19) {
      const expected = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      assert(sipVertex(mesh, f.shaders[m], i).distanceTo(expected) < 1e-7, 'Default carton must keep the authored frog silhouette');
    }
  }
});

for (const style of ['can', 'bottle', 'straw']) {
  test(`The ${style} sip preserves arm lengths, rigid palms, pinned seams and mouth contact on the actual frog`, async () => {
    const kind = style === 'straw' ? 'bottle' : style;
    const f = await authoredArmFixture();
    const held = style === 'straw' ? strawBottle() : beverage(kind, f.nodes.Box, f.rig);
    if (style === 'straw') {
      prepareServedDrink(held); held.userData.grip = fitDrink(held, { kind }, f.nodes.Box); f.rig.add(held);
    }
    const profile = { kind, tilt: kind === 'can' ? 1.15 : 1.25 };
    const previousElbows = [null, null];
    const samples = f.meshes.map(mesh => {
      const weights = mesh.geometry.attributes.sipArmWeights, sides = mesh.geometry.attributes.sipArmSide;
      const choose = (bone, side) => {
        const found = [];
        for (let i = 0; i < weights.count; i++) if (sides.getX(i) === side && weights.getComponent(i, bone) > .999999) found.push(i);
        return found;
      };
      return { seam: choose(0, -1), upper: choose(1, -1), forearm: choose(2, -1), palms: [-1, 1].map(side => choose(3, side)) };
    });
    assert(samples[0].palms.every(list => list.length > 500), 'Use hundreds of actual fingertip/palm vertices');
    assert(samples[1].seam.length > 20 && samples[1].upper.length > 20);
    assert(samples[0].forearm.length > 20);
    for (let frame = 0; frame <= 100; frame++) {
      const amount = frame <= 50 ? frame / 50 : (100 - frame) / 50;
      f.reset(); relaxSipHead(f.nodes, 1 / 60); poseDrink(f.nodes, held, profile, amount); f.update(held, 1 / 60);
      const u = f.shaders[0].uniforms;
      for (const [sideIndex, side] of [-1, 1].entries()) {
        const first = side < 0 ? 1 : 4;
        const matrices = [0, 1, 2].map(i => dualMatrix(u.uSipReal.value[first + i], u.uSipDual.value[first + i]));
        const shoulder = new THREE.Vector3(side * .86, .24, -.96), elbow = new THREE.Vector3(side * 1.06, -.04, -.35), wrist = new THREE.Vector3(side * .46, .17, .04);
        const joint = elbow.clone().applyMatrix4(matrices[0]), end = wrist.clone().applyMatrix4(matrices[1]);
        assert(shoulder.clone().applyMatrix4(matrices[0]).distanceTo(shoulder) < 1e-8);
        assert(joint.distanceTo(elbow.clone().applyMatrix4(matrices[1])) < 1e-8, 'Upper arm and forearm meet at one elbow');
        assert(Math.abs(shoulder.distanceTo(joint) - shoulder.distanceTo(elbow)) < 1e-8, 'The upper arm cannot stretch');
        assert(Math.abs(joint.distanceTo(end) - elbow.distanceTo(wrist)) < 1e-8, 'The forearm cannot stretch');
        assert(end.distanceTo(wrist.clone().applyMatrix4(matrices[2])) < 1e-6, 'A reachable wrist meets the rigid hand without bridging a gap');
        if (previousElbows[sideIndex]) assert(joint.distanceTo(previousElbows[sideIndex]) < .09, 'Elbows move continuously without pole flips');
        previousElbows[sideIndex] = joint;
      }
      for (let m = 0; m < f.meshes.length; m++) {
        const mesh = f.meshes[m], shader = f.shaders[m], original = mesh.geometry.attributes.position;
        for (const index of samples[m].seam.slice(0, 3)) {
          const expected = new THREE.Vector3().fromBufferAttribute(original, index).applyMatrix4(mesh.matrix).applyMatrix4(f.restRig).applyMatrix4(f.head.matrixWorld);
          assert(sipVertex(mesh, shader, index).distanceTo(expected) < 1e-6);
        }
        // Compare real surface pairs within each rigid bone's region, in the
        // character frame so a nonuniform outer page transform cannot hide
        // stretching or manufacture a thickness change.
        const intoRest = f.restRig.clone().invert().multiply(f.head.matrixWorld.clone().invert());
        for (const list of [samples[m].upper, samples[m].forearm]) if (list.length > 1) {
          const a = list[0], b = list[Math.floor(list.length / 2)];
          const restA = new THREE.Vector3().fromBufferAttribute(original, a).applyMatrix4(mesh.matrix);
          const restB = new THREE.Vector3().fromBufferAttribute(original, b).applyMatrix4(mesh.matrix);
          const actualA = sipVertex(mesh, shader, a).applyMatrix4(intoRest);
          const actualB = sipVertex(mesh, shader, b).applyMatrix4(intoRest);
          assert(Math.abs(actualA.distanceTo(actualB) - restA.distanceTo(restB)) < 1e-6, 'Sleeve/forearm surface thickness cannot scale during the bend');
        }
        for (const [sideIndex, side] of [-1, 1].entries()) {
          const indices = samples[m].palms[sideIndex];
          for (const index of indices.filter((_, i) => i % 137 === 0)) {
            const expected = new THREE.Vector3().fromBufferAttribute(original, index).applyMatrix4(mesh.matrix);
            expected.x -= side * u.uGripClosure.value;
            expected.applyMatrix4(f.rig.matrixWorld);
            assert(sipVertex(mesh, shader, index).distanceTo(expected) < 1e-6, 'The complete palm stays rigidly fitted to the drink');
          }
        }
      }
      if (frame === 50) {
        const mouth = f.nodes.Lips.localToWorld(new THREE.Vector3(.06, .035, .37));
        const contact = style === 'straw' ? held.userData.grip.strawTip : held.userData.grip.rim;
        assert(held.localToWorld(contact.clone()).distanceTo(mouth) < 1e-7);
        const originalRotation = new THREE.Quaternion().setFromRotationMatrix(f.restRig);
        const tilt = originalRotation.angleTo(f.rig.quaternion);
        if (style === 'straw') {
          assert(tilt <= .12 + 1e-7, 'A straw-equipped bottle stays upright instead of pouring');
          assert(held.localToWorld(held.userData.grip.rim.clone()).distanceTo(mouth) > .1, 'Contact uses the straw tip, not the glass neck');
        } else assert(tilt > .8 && tilt <= profile.tilt, 'Head participation lets the beverage pour at a convincing angle without extending the arms');
      }
    }
  });
}

test('The complete authored head participates in a sip and eases home after interruption', async () => {
  const f = await authoredArmFixture(), held = beverage('bottle', f.nodes.Box, f.rig);
  const parts = [f.nodes.Head, f.nodes.Lips, f.nodes.Visor], group = f.nodes.SipHead;
  const local = parts.map(part => part.matrix.clone());
  assert(parts.every(part => part.parent === group));
  assert.equal(f.rig.parent, f.head, 'The head pivot must not take the drinking arms with it');
  f.reset(); poseDrink(f.nodes, held, { kind: 'bottle', tilt: 1.25 }, .8); f.update(held, 1 / 60);
  const position = group.position.clone(), rotation = group.quaternion.clone();
  assert(position.length() > .05 && rotation.angleTo(new THREE.Quaternion()) > .1);
  for (let i = 0; i < 6; i++) {
    f.reset(); relaxSipHead(f.nodes, 1 / 60); poseDrink(f.nodes, held, { kind: 'bottle', tilt: 1.25 }, .8); f.update(held, 1 / 60);
    assert(group.position.distanceTo(position) < 1e-8 && group.quaternion.angleTo(rotation) < 1e-7, 'Repeated sip frames must not accumulate head offsets');
  }
  let previousPosition = group.position.length(), previousAngle = group.quaternion.angleTo(new THREE.Quaternion());
  for (let i = 0; i < 90; i++) {
    relaxSipHead(f.nodes, 1 / 60);
    const length = group.position.length(), angle = group.quaternion.angleTo(new THREE.Quaternion());
    assert(length <= previousPosition + 1e-12 && angle <= previousAngle + 1e-12, 'An interrupted sip returns smoothly, without overshoot or a pose snap');
    previousPosition = length; previousAngle = angle;
  }
  assert(group.position.length() < 1e-6 && group.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
  parts.forEach((part, i) => { part.updateMatrix(); assert(part.matrix.equals(local[i]), 'Head, lips and glasses retain their authored local transforms'); });
  f.reset(); poseDrink(f.nodes, held, { kind: 'bottle', tilt: 1.25 }, 1);
  relaxSipHead(f.nodes, 0, true);
  assert.deepEqual(group.position.toArray(), [0, 0, 0]); assert.deepEqual(group.quaternion.toArray(), [0, 0, 0, 1]);
});
