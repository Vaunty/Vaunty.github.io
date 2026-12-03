import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MeshoptDecoder } from 'meshoptimizer';
import { readGlb } from '../scripts/pack-glb.mjs';
import { finishBustSurfaces } from '../scripts/frog/bust-finish/apply.mjs';

function encoded(view, bin) {
  const span = view.extensions?.EXT_meshopt_compression ?? view;
  return bin.subarray(span.byteOffset ?? 0, (span.byteOffset ?? 0) + span.byteLength);
}

test('Legless surface pass preserves every geometry, morph, texture and alpha mask', async () => {
  const original = await readFile(new URL('../assets/mascot.glb', import.meta.url));
  const finished = finishBustSurfaces(original);
  assert(finished.length <= original.length, 'surface paint adds no download bytes');
  const before = readGlb(original), after = readGlb(finished);
  assert(after.json.nodes.find(node => node.name === 'Mascot').extras.polishedBustSurfaces);
  assert.deepEqual(after.json.animations, before.json.animations);
  assert.deepEqual(after.json.meshes, before.json.meshes);
  assert.deepEqual(after.json.accessors, before.json.accessors);
  assert.deepEqual(after.json.nodes.map(({extras, ...node}) => node), before.json.nodes.map(({extras, ...node}) => node));
  await MeshoptDecoder.ready;
  const paint = new Map();
  for (const name of ['Lips', 'Hand', 'Base', 'Sleeves']) {
    const n = before.json.nodes.find(node => node.name === name);
    const index = before.json.meshes[n.mesh].primitives[0].attributes.COLOR_0;
    paint.set(before.json.accessors[index].bufferView, name);
  }
  for (const [i, oldView] of before.json.bufferViews.entries()) {
    const newView = after.json.bufferViews[i];
    const oldBytes = encoded(oldView, before.bin), newBytes = encoded(newView, after.bin);
    if (!paint.has(i)) { assert.deepEqual(newBytes, oldBytes, 'untouched stream ' + i); continue; }
    const { count, byteStride, mode } = oldView.extensions.EXT_meshopt_compression;
    const decode = bytes => {
      const out = new Uint8Array(count * byteStride);
      MeshoptDecoder.decodeGltfBuffer(out, count, byteStride, bytes, mode);
      return out;
    };
    const oldRGB = decode(oldBytes), newRGB = decode(newBytes);
    assert.notDeepEqual(newBytes, oldBytes);
    for (let vertex = 0; vertex < count; vertex++) {
      assert.equal(newRGB[4 * vertex + 3], oldRGB[4 * vertex + 3]);
      if (paint.get(i) === 'Lips') assert(newRGB[4 * vertex] >= 115, 'lip seam retains a warm shadow');
      if (paint.get(i) === 'Hand') assert(newRGB[4 * vertex + 1] >= 59, 'carton shadow is removed from the palm');
    }
  }
  assert.strictEqual(finishBustSurfaces(finished), finished, 'custom and already-finished GLBs pass through');
});
