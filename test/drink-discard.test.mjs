import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDrinkDiscard, DISCARD_DURATION } from '../src/drink-discard.js';

function fixture({ selected = false } = {}) {
  const scene = new THREE.Scene();
  const mascot = new THREE.Group();
  mascot.position.set(1.2, -.7, .4); mascot.rotation.set(.08, -.25, .04); mascot.scale.setScalar(.8);
  scene.add(mascot);
  const rig = new THREE.Group(); rig.position.set(.03, -.49, .94); rig.rotation.set(.12, -.04, .06); mascot.add(rig);
  const nodes = { DrinkRig: rig };
  for (const [i, key] of ['Box', 'Straw', 'Liquid'].entries()) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(.2 + i * .02, .5, .1), new THREE.MeshStandardMaterial());
    mesh.name = key; mesh.position.set(.02 * i, .26 + .1 * i, -.03 * i); mesh.rotation.z = i * .07;
    mesh.scale.setScalar(1 - .1 * i); mesh.visible = !selected; nodes[key] = mesh; rig.add(mesh);
  }
  const held = selected ? new THREE.Group() : null;
  if (held) {
    held.name = 'HeldBottle'; held.position.set(.02, .3, .06); held.rotation.x = -.2; held.scale.setScalar(.9);
    held.add(new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, .85, 12), new THREE.MeshStandardMaterial()));
    rig.add(held);
  }
  const camera = new THREE.PerspectiveCamera(32, 1.5, .1, 100);
  camera.position.set(2, 2, 10); camera.lookAt(0, 0, 0); scene.add(camera); scene.updateMatrixWorld(true);
  const state = { nodes, heldDrink: held, drinkProfile: held ? { kind: 'bottle' } : null };
  let restored = 0;
  const discard = createDrinkDiscard({ scene, camera, state, onRestored: () => { restored++; } });
  const restPosition = rig.position.clone(), restRotation = rig.quaternion.clone();
  // The hero applies its baseline pose before the discard's additive gesture.
  const step = dt => { rig.position.copy(restPosition); rig.quaternion.copy(restRotation); discard.update(dt); scene.updateMatrixWorld(true); };
  const assertOriginalVisibility = visible => {
    for (const key of ['Box', 'Straw', 'Liquid']) assert.equal(nodes[key].visible, visible, key);
  };
  return { scene, mascot, rig, nodes, state, held, discard, step, assertOriginalVisibility, get restored() { return restored; } };
}

test('Preselection discards a matching copy of the default drink and preserves every original node', () => {
  const f = fixture();
  const originals = ['Box', 'Straw', 'Liquid'].map(key => f.nodes[key]);
  const before = originals.map(node => ({ parent: node.parent, matrix: node.matrix.clone(), world: node.matrixWorld.clone(),
    geometry: node.geometry, material: node.material, positions: node.geometry.attributes.position.array.slice() }));
  f.discard.begin(false);
  assert.equal(f.discard.active, true); f.assertOriginalVisibility(false);
  const outgoing = f.rig.children.find(node => node.name === 'DiscardedDefaultDrink');
  assert(outgoing); assert.equal(outgoing.children.length, 3);
  f.scene.updateMatrixWorld(true);
  for (let i = 0; i < originals.length; i++) {
    const copy = outgoing.getObjectByName(originals[i].name);
    assert.notEqual(copy, originals[i]);
    assert(copy.matrixWorld.equals(before[i].world), 'Disposal begins exactly where the visible drink was held');
  }
  f.step(.31);
  assert.equal(outgoing.parent, f.scene, 'The released drink leaves the hand hierarchy');
  assert.equal(f.state.heldDrink, null); assert.equal(f.state.drinkProfile, null);
  f.assertOriginalVisibility(false);
  f.step(DISCARD_DURATION);
  assert.equal(f.discard.active, false); assert.equal(f.discard.remaining, 0); assert.equal(outgoing.parent, null);
  f.assertOriginalVisibility(false); assert.equal(f.restored, 0, 'A new selection must reach its button with empty hands');
  for (let i = 0; i < originals.length; i++) {
    const node = originals[i], old = before[i];
    assert.equal(node.parent, old.parent); assert(node.matrix.equals(old.matrix));
    assert.equal(node.geometry, old.geometry); assert.equal(node.material, old.material);
    assert.deepEqual(node.geometry.attributes.position.array, old.positions);
  }
  f.discard.finish(); f.step(5);
  assert.equal(f.restored, 0); f.assertOriginalVisibility(false);
});

test('A selected bottle leaves the hands before the discard finishes and Back restores the original carton once', () => {
  const f = fixture({ selected: true });
  f.discard.begin(true);
  assert.equal(f.state.heldDrink, f.held, 'The bottle remains owned while the hand winds up');
  f.step(.15);
  assert.equal(f.held.parent, f.rig); assert.equal(f.held.visible, true); f.assertOriginalVisibility(false);
  f.step(.16);
  assert.equal(f.held.parent, f.scene); assert.equal(f.state.heldDrink, null); assert.equal(f.state.drinkProfile, null);
  assert.equal(f.discard.active, true); f.assertOriginalVisibility(false);
  f.step(DISCARD_DURATION);
  assert.equal(f.held.parent, null); assert.equal(f.discard.active, false);
  f.assertOriginalVisibility(true); assert.equal(f.restored, 1);
  f.discard.finish(); f.discard.finish(); f.step(3);
  assert.equal(f.restored, 1, 'Settlement may be called repeatedly without restoring or notifying again');
});

for (const elapsed of [.1, .5]) {
  test(`Selecting during Back reuses the same throw at ${elapsed}s and never restores a transient carton`, () => {
    const f = fixture({ selected: true });
    f.discard.begin(true); f.step(elapsed);
    const remaining = f.discard.remaining, owner = f.held.parent;
    f.discard.begin(false);
    assert.equal(f.discard.remaining, remaining, 'A selection must not restart the existing throw');
    assert.equal(f.held.parent, owner); assert.equal(f.rig.getObjectByName('DiscardedDefaultDrink'), undefined);
    f.step(remaining + .01);
    assert.equal(f.discard.active, false); assert.equal(f.held.parent, null);
    assert.equal(f.state.heldDrink, null); assert.equal(f.state.drinkProfile, null);
    f.assertOriginalVisibility(false); assert.equal(f.restored, 0);
  });
}

test('Immediate settlement removes the outgoing drink with the requested final visibility', () => {
  for (const selected of [false, true]) for (const restore of [false, true]) {
    const f = fixture({ selected });
    f.discard.begin(restore);
    const outgoing = f.held || f.rig.getObjectByName('DiscardedDefaultDrink');
    f.discard.finish();
    assert.equal(outgoing.parent, null); assert.equal(f.state.heldDrink, null); assert.equal(f.state.drinkProfile, null);
    assert.equal(f.discard.active, false); assert.equal(f.discard.remaining, 0);
    f.assertOriginalVisibility(restore); assert.equal(f.restored, restore ? 1 : 0);
    f.discard.finish(); assert.equal(f.restored, restore ? 1 : 0);
  }
});

test('Discarding empty hands is harmless and cannot create a phantom drink', () => {
  const f = fixture();
  f.discard.begin(false); f.discard.finish();
  const children = [...f.rig.children];
  f.discard.begin(false); f.step(2); f.discard.finish();
  assert.equal(f.discard.active, false); assert.equal(f.discard.remaining, 0);
  assert.deepEqual(f.rig.children, children); f.assertOriginalVisibility(false); assert.equal(f.restored, 0);
  f.discard.begin(true);
  assert.equal(f.discard.active, false); f.assertOriginalVisibility(true); assert.equal(f.restored, 1);
});

test('Mid-frame fast-pacing detach preserves remaining sub-frame dt without dropping or double-stepping', () => {
  const f = fixture({ selected: true });
  f.state.skeletal = {
    fastPacing: true,
    throwLaunchAt: 0.64,
    discard() {},
    finishDiscard() {},
  };
  const throwRate = 1.6;
  f.discard.begin(false);
  // Advance to 0.38s wall time (0.608s clip time, 0.02s before throwLaunchAt = 0.64).
  const frameDt = 0.05;
  f.discard.update(0.38 * throwRate, false);
  const posBefore = f.held.position.clone();
  assert.equal(f.held.parent, f.scene, 'Drink is already released in flight before throwLaunchAt');
  // Mid-frame launch: 0.02s finishes throw preparation, 0.03s carries over into detached flight.
  const used = 0.02, carryDt = frameDt - used;
  f.discard.update(used * throwRate, false);
  const posAtLaunch = f.held.position.clone();
  f.discard.finish(false, carryDt);
  const posAfterCarry = f.held.position.clone();
  assert.equal(f.discard.active, false);
  assert.equal(f.held.parent, f.scene, 'Detached prop stays in scene during offscreen flight');
  assert(posAtLaunch.distanceTo(posBefore) > 1e-4, 'Drink moved during the preparation part of the frame');
  assert(posAfterCarry.distanceTo(posAtLaunch) > 1e-4, 'Remaining sub-frame carryDt advances the detached drink immediately');
  // Verify next frame advances smoothly and eventually removes the prop when FLIGHT ends.
  f.discard.updateFlying(frameDt);
  const posNextFrame = f.held.position.clone();
  assert(posNextFrame.distanceTo(posAfterCarry) > 1e-4, 'Subsequent updateFlying advances the detached drink');
  // Total flight time needed from release (0.533333) is 0.62s; stepping another 0.6s completes flight.
  f.discard.updateFlying(0.6);
  assert.equal(f.held.parent, null, 'Detached prop cleans up from the scene once offscreen flight ends');
});
