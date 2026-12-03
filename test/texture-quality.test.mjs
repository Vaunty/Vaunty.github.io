import test from 'node:test';
import assert from 'node:assert/strict';
import { applyColorMapAnisotropy } from '../src/texture-quality.js';

test('authored colour maps use device-capped anisotropy without changing data maps', () => {
  const shared = { anisotropy: 1 };
  const alreadySharper = { anisotropy: 12 };
  const normalMap = { anisotropy: 1 };
  const roughnessMap = { anisotropy: 1 };
  const nodes = [
    { isMesh: true, material: { map: shared, normalMap } },
    { isMesh: true, material: [{ map: shared }, { map: alreadySharper, roughnessMap }] },
    { isMesh: false, material: { map: { anisotropy: 1 } } },
  ];
  const root = { traverse(callback) { nodes.forEach(callback); } };

  assert.equal(applyColorMapAnisotropy(root, 16), 8);
  assert.equal(shared.anisotropy, 8, 'base-colour maps are sharpened up to the ceiling');
  assert.equal(alreadySharper.anisotropy, 12, 'an existing stronger setting is not reduced');
  assert.equal(normalMap.anisotropy, 1, 'normal maps are outside this targeted pass');
  assert.equal(roughnessMap.anisotropy, 1, 'roughness maps are outside this targeted pass');
});

test('unsupported anisotropy leaves the scene untouched', () => {
  let traversed = false;
  const root = { traverse() { traversed = true; } };
  assert.equal(applyColorMapAnisotropy(root, 1), 1);
  assert.equal(traversed, false);
});
