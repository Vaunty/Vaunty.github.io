import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchVendingKeys } from '../src/vending-key-batch.js';

test('Vending key caps and LEDs batch without replacing their independently moving roots', () => {
  const rig = new THREE.Group();
  const capGeometry = new THREE.BoxGeometry(.4, .3, .12);
  const capMaterial = new THREE.MeshStandardMaterial({ name: 'KeyCap' });
  const ledMaterial = new THREE.MeshBasicMaterial({ name: 'ReadyLED' });
  const entries = ['timeline', 'projects', 'research'].map((key, index) => {
    const root = new THREE.Group();
    root.position.set(index * .5, index * -.4, .2);
    const cap = new THREE.Mesh(capGeometry, capMaterial);
    cap.name = `${key}-cap`;
    const led = new THREE.Mesh(new THREE.SphereGeometry(.03, 8, 4), ledMaterial);
    led.name = `${key}-led`;
    led.position.set(.12, .08, .08);
    root.add(cap, led); rig.add(root);
    return { key, root, cap, led };
  });
  rig.updateWorldMatrix(true, true);

  const batch = batchVendingKeys(rig, entries);
  assert(batch);
  assert.equal(batch.caps.count, entries.length);
  assert.equal(batch.leds.count, entries.length);
  assert(entries.every(entry => !entry.cap.visible && !entry.led.visible));
  assert.equal(batch.keyForHit({ object: batch.caps, instanceId: 1 }), 'projects');
  assert.equal(batch.keyForHit({ object: batch.leds, instanceId: 2 }), 'research');

  const before = new THREE.Matrix4(), after = new THREE.Matrix4();
  batch.caps.getMatrixAt(1, before);
  entries[1].root.position.z -= .012;
  batch.update('projects');
  batch.caps.getMatrixAt(1, after);
  assert(Math.abs(after.elements[14] - (before.elements[14] - .012)) < 1e-7);
  assert(Math.abs(entries[1].root.position.z - .188) < 1e-12, 'The authored key root remains the choreography source of truth');

  batch.dispose();
  assert(entries.every(entry => entry.cap.visible && entry.led.visible));
  capGeometry.dispose(); capMaterial.dispose(); ledMaterial.dispose();
  entries.forEach(entry => entry.led.geometry.dispose());
});
