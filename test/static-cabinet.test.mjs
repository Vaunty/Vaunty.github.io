import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { batchStaticCabinet } from '../src/static-cabinet.js';

function triangle() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Int16BufferAttribute([0, 0, 0, 32767, 0, 0, 0, 32767, 0], 3, true));
  geometry.setAttribute('normal', new THREE.Int16BufferAttribute([0, 0, 32767, 0, 0, 32767, 0, 0, 32767], 3, true));
  geometry.setAttribute('uv', new THREE.Uint16BufferAttribute([0, 0, 65535, 0, 0, 65535], 2, true));
  geometry.setAttribute('color', new THREE.Uint8BufferAttribute([255, 128, 0, 255, 0, 255, 128, 255, 128, 0, 255, 255], 4, true));
  geometry.setAttribute('tangent', new THREE.Float32BufferAttribute([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], 4));
  geometry.setIndex([0, 1, 2]); return geometry;
}

test('Static batches preserve transformed quantized vertices, normals, tangents and source buffers', () => {
  const world = new THREE.Group(); world.position.set(3, 1, -4); world.rotation.set(.1, -.2, .3); world.scale.set(1.1, .8, 1.2);
  const rig = new THREE.Group(); rig.name = 'VendingMachine'; rig.rotation.set(.08, -.4, 0); world.add(rig);
  const nested = new THREE.Group(); nested.position.set(.3, .6, -.2); nested.rotation.set(.15, -.1, .2); rig.add(nested);
  const geometry = triangle(), material = new THREE.MeshStandardMaterial({ vertexColors: true });
  const first = new THREE.Mesh(geometry, material); first.name = 'CabinetSide'; first.position.set(2, -.4, 1); first.rotation.set(.2, .3, -.1); first.scale.set(2, .5, 1.4); nested.add(first);
  const second = new THREE.Mesh(geometry, material); second.name = 'CabinetTrim'; second.position.set(-1.4, .8, .2); second.scale.set(-1, 1.5, .7); rig.add(second);
  first.userData = { detail: 'preserved', grip: [1, 2, 3] };
  const originals = Object.fromEntries(Object.entries(geometry.attributes).map(([name, attr]) => [name, attr.array.slice()]));
  const index = geometry.index.array.slice(); world.updateMatrixWorld(true);
  const matrices = [first.matrixWorld.clone(), second.matrixWorld.clone()], parents = [first.parent, second.parent];
  const result = batchStaticCabinet(rig);
  assert.equal(result.mergedMeshCount, 2); assert.equal(result.batchCount, 1); assert.equal(result.drawCallsSaved, 1);
  const batch = result.batches[0]; world.updateMatrixWorld(true);
  assert.equal(batch.parent, rig); assert.equal(batch.material, material);
  assert.equal(first.visible, false); assert.equal(second.visible, false);
  assert.equal(rig.getObjectByName('CabinetSide'), first); assert.equal(first.parent, parents[0]); assert.equal(second.parent, parents[1]);
  assert.deepEqual(first.userData, { detail: 'preserved', grip: [1, 2, 3] });
  for (const [name, attr] of Object.entries(batch.geometry.attributes)) {
    assert(attr.array instanceof Float32Array, name); assert.equal(attr.normalized, false);
  }
  for (let m = 0; m < 2; m++) for (let i = 0; i < 3; i++) {
    const vertex = new THREE.Vector3().fromBufferAttribute(batch.geometry.attributes.position, m * 3 + i).applyMatrix4(batch.matrixWorld);
    const expected = new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(matrices[m]);
    assert(vertex.distanceTo(expected) < 1e-6, 'Normalized positions must be decoded before translations outside [-1,1]');
    const normal = new THREE.Vector3().fromBufferAttribute(batch.geometry.attributes.normal, m * 3 + i).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(batch.matrixWorld));
    const expectedNormal = new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal, i).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(matrices[m]));
    assert(normal.distanceTo(expectedNormal) < 1e-6);
    assert.equal(batch.geometry.attributes.tangent.getW(m * 3 + i), m ? -1 : 1, 'Mirroring preserves tangent handedness');
    assert(Math.abs(batch.geometry.attributes.color.getY(m * 3 + i) - geometry.attributes.color.getY(i)) < 1e-7);
    assert.equal(batch.geometry.attributes.uv.getX(m * 3 + i), geometry.attributes.uv.getX(i));
  }
  assert.deepEqual([...batch.geometry.index.array], [0, 1, 2, 3, 5, 4], 'A mirrored local transform reverses winding exactly once');
  for (const [name, values] of Object.entries(originals)) assert.deepEqual(geometry.attributes[name].array, values);
  assert.deepEqual(geometry.index.array, index);
  assert.equal(batchStaticCabinet(rig), result, 'Repeated initialization cannot batch batches or duplicate draws');
  let materialDisposed = false, sourceDisposed = false, batchDisposed = 0;
  material.addEventListener('dispose', () => { materialDisposed = true; }); geometry.addEventListener('dispose', () => { sourceDisposed = true; });
  batch.geometry.addEventListener('dispose', () => { batchDisposed++; });
  result.dispose(); result.dispose();
  assert.equal(first.visible, true); assert.equal(second.visible, true); assert.equal(batch.parent, null);
  assert.equal(materialDisposed, false); assert.equal(sourceDisposed, false); assert.equal(batchDisposed, 1);
});

test('Dynamic and unsafe subtrees retain their nodes and meshes; only compatible opaque surfaces merge', () => {
  const rig = new THREE.Group(), opaque = new THREE.MeshStandardMaterial(), base = triangle();
  const add = (name, material = opaque, parent = rig, geometry = base) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; parent.add(mesh); return mesh;
  };
  const staticA = add('ShellA'), staticB = add('ShellB');
  const excluded = [];
  for (const name of ['ScreenPanel', 'Selection_projects', 'DispenseFlap', 'DisplayGlass', 'DispensedDrink', 'DrinkLibrary']) {
    const group = new THREE.Group(); group.name = name; rig.add(group); excluded.push(add(`${name}_Child`, opaque, group));
  }
  const customRoot = new THREE.Group(); customRoot.name = 'AnimatedExtra'; rig.add(customRoot);
  excluded.push(add('AnimatedExtraChild', opaque, customRoot));
  const namedRoot = new THREE.Group(); namedRoot.name = 'NamedExclusion'; rig.add(namedRoot); excluded.push(add('NamedChild', opaque, namedRoot));
  excluded.push(add('Glass', new THREE.MeshPhysicalMaterial({ transparent: true, opacity: .3 })));
  excluded.push(add('Transmission', new THREE.MeshPhysicalMaterial({ transmission: .8 })));
  excluded.push(add('CustomShader', new THREE.ShaderMaterial()));
  const customMaterial = new THREE.MeshStandardMaterial(); customMaterial.onBeforeCompile = () => {};
  excluded.push(add('CustomCompile', customMaterial));
  const customNode = add('CustomRender'); customNode.onBeforeRender = () => {}; excluded.push(customNode);
  const morph = base.clone(); morph.morphAttributes.position = [morph.attributes.position.clone()]; excluded.push(add('Morph', opaque, rig, morph));
  const skinned = new THREE.SkinnedMesh(base, opaque); rig.add(skinned); excluded.push(skinned);
  const instanced = new THREE.InstancedMesh(base, opaque, 3); rig.add(instanced); excluded.push(instanced);
  const meshParent = add('ParentSurface'); excluded.push(meshParent); excluded.push(add('Selection_nested', opaque, meshParent));
  const partial = base.clone(); partial.setDrawRange(0, 2); excluded.push(add('PartialGeometry', opaque, rig, partial));
  const hidden = add('Hidden'); hidden.visible = false;
  const sourceData = JSON.stringify(rig.userData);
  const result = batchStaticCabinet(rig, { excludeRoots: [customRoot, 'NamedExclusion'] });
  assert.equal(result.mergedMeshCount, 2); assert.deepEqual(result.sourceMeshes, [staticA, staticB]);
  assert(excluded.every(mesh => mesh.visible), 'No excluded geometry or visible descendant can be hidden by batching its parent');
  assert.equal(hidden.visible, false); assert.equal(JSON.stringify(rig.userData), sourceData);
});

test('Batches separate material/layout/render settings and merge indexed with unindexed equivalents', () => {
  const rig = new THREE.Group(), material = new THREE.MeshStandardMaterial();
  const add = (name, geometry, properties = {}) => {
    const node = new THREE.Mesh(geometry, material); node.name = name; Object.assign(node, properties); rig.add(node); return node;
  };
  const indexed = triangle(), unindexed = triangle().toNonIndexed();
  const a = add('Indexed', indexed), b = add('Unindexed', unindexed);
  const withoutUV = triangle(); withoutUV.deleteAttribute('uv');
  const differentLayout = add('OtherLayout', withoutUV);
  const ordered = add('Ordered', triangle(), { renderOrder: 2 });
  const shadow = add('Shadow', triangle(), { castShadow: true });
  const result = batchStaticCabinet(rig);
  assert.equal(result.mergedMeshCount, 2); assert.deepEqual(result.sourceMeshes, [a, b]);
  assert(differentLayout.visible && ordered.visible && shadow.visible);
  assert.equal(result.batches[0].geometry.index.count, 6);
});

test('Normalized interleaved attributes decode without altering shared packed storage', () => {
  const rig = new THREE.Group(), material = new THREE.MeshStandardMaterial();
  const packed = new Int16Array([0, 0, 0, 0, 0, 32767, 32767, 0, 0, 0, 0, 32767, 0, 32767, 0, 0, 0, 32767]);
  const original = packed.slice(), buffer = new THREE.InterleavedBuffer(packed, 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0, true));
  geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(buffer, 3, 3, true));
  const a = new THREE.Mesh(geometry, material), b = new THREE.Mesh(geometry, material);
  a.position.x = 4; b.position.y = 3; rig.add(a, b);
  const result = batchStaticCabinet(rig), merged = result.batches[0].geometry;
  assert.equal(result.drawCallsSaved, 1);
  assert.deepEqual([...merged.attributes.position.array], [4, 0, 0, 5, 0, 0, 4, 1, 0, 0, 3, 0, 1, 3, 0, 0, 4, 0]);
  assert.deepEqual(packed, original);
  for (let i = 0; i < merged.attributes.normal.count; i++) assert.equal(merged.attributes.normal.getZ(i), 1);
});
