import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { packGlbLossless, readGlb } from '../scripts/pack-glb.mjs';

const EXT = 'EXT_meshopt_compression';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceUrl = new URL('../assets/vending-machine.glb', import.meta.url);

async function assertBuffersIdentical(source, result) {
  await MeshoptDecoder.ready;
  const before = readGlb(source), after = readGlb(result);
  assert.equal(after.json.bufferViews.length, before.json.bufferViews.length);
  for (const [index, view] of after.json.bufferViews.entries()) {
    const old = before.json.bufferViews[index];
    const expected = before.bin.subarray(old.byteOffset ?? 0, (old.byteOffset ?? 0) + old.byteLength);
    const extension = view.extensions?.[EXT];
    let actual;
    if (extension) {
      assert.equal(extension.buffer, 0); assert.equal(view.buffer, 1);
      assert.equal(extension.byteStride * extension.count, view.byteLength);
      if (view.byteStride) assert.equal(extension.byteStride, view.byteStride);
      assert.equal(extension.filter, undefined, 'No quantization filter is allowed');
      actual = Buffer.alloc(view.byteLength);
      MeshoptDecoder.decodeGltfBuffer(actual, extension.count, extension.byteStride,
        after.bin.subarray(extension.byteOffset, extension.byteOffset + extension.byteLength), extension.mode);
      assert.equal(view.byteOffset, old.byteOffset, 'Decoded buffer offsets stay unchanged');
    } else {
      assert.equal(view.buffer, 0);
      actual = after.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    }
    assert.deepEqual(actual, expected, `bufferView ${index} must be byte-for-byte identical after decoding`);
    const metadata = value => Object.fromEntries(Object.entries(value).filter(([key]) => !['buffer', 'byteOffset', 'extensions'].includes(key)));
    assert.deepEqual(metadata(view), metadata(old), 'Targets, strides, names and extras survive');
    assert.deepEqual(extension ? undefined : view.extensions, old.extensions);
  }
}

function fixture() {
  const bin = Buffer.alloc(4096 + 2048 + 4 + 1024 + 256 + 3);
  for (let index = 0; index < 256; index++) {
    // Interleaved normalized attributes, including arbitrary padding bytes.
    bin.writeInt16LE(index - 128, index * 16); bin.writeInt16LE(index * 3, index * 16 + 2);
    bin.writeFloatLE(index / 32, index * 16 + 8); bin.writeUInt32LE(0x3f800000, index * 16 + 12);
  }
  // Rotating the first vertex of these triangles would be detectable.
  for (let index = 0; index < 1024; index++) bin.writeUInt16LE([2, 0, 1, 7, 3, 5][index % 6], 4096 + index * 2);
  bin.fill(0xa5, 6144, 6148);
  for (let index = 0; index < 256; index++) bin.writeFloatLE(index % 11, 6148 + index * 4);
  bin.fill(0x71, 7172, 7428); bin.set([91, 57, 29], 7428);
  const json = {
    asset: { version: '2.0', generator: 'Lossless packaging regression fixture' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 4096, byteStride: 16, target: 34962, name: 'Shared vertices', extras: { keep: true } },
      { buffer: 0, byteOffset: 4096, byteLength: 2048, target: 34963 },
      { buffer: 0, byteOffset: 6148, byteLength: 1024, target: 34962 },
      { buffer: 0, byteOffset: 7172, byteLength: 256 },
      { buffer: 0, byteOffset: 7428, byteLength: 3, target: 34962 },
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5122, normalized: true, type: 'VEC2', count: 256 },
      { bufferView: 0, byteOffset: 8, componentType: 5126, type: 'VEC2', count: 256 },
      { bufferView: 1, byteOffset: 0, componentType: 5123, type: 'SCALAR', count: 1024 },
      { bufferView: 2, componentType: 5126, type: 'SCALAR', count: 256 },
      { bufferView: 4, componentType: 5121, type: 'VEC3', count: 1 },
    ],
    images: [{ bufferView: 3, mimeType: 'image/webp' }],
    nodes: [{ name: 'KeepMe', extras: { grip: [0, -.08, 0] }, translation: [1, 2, 3] }],
  };
  const text = Buffer.from(JSON.stringify(json)), jsonLength = Math.ceil(text.length / 4) * 4, binLength = Math.ceil(bin.length / 4) * 4;
  const bytes = Buffer.alloc(28 + jsonLength + binLength);
  bytes.writeUInt32LE(0x46546c67); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(jsonLength, 12); bytes.writeUInt32LE(0x4e4f534a, 16);
  bytes.fill(0x20, 20, 20 + jsonLength); text.copy(bytes, 20);
  bytes.writeUInt32LE(binLength, 20 + jsonLength); bytes.writeUInt32LE(0x004e4942, 24 + jsonLength); bin.copy(bytes, 28 + jsonLength);
  return bytes;
}

test('Current cabinet packs losslessly with every node, drink marker, material and image preserved', async t => {
  const source = await readFile(sourceUrl), sourceHash = hash(source), untouched = Buffer.from(source);
  const { bytes, stats } = await packGlbLossless(source);
  const before = readGlb(source).json, after = readGlb(bytes).json;
  assert(bytes.length < source.length * .7, 'The real model must save at least 30% without quantization');
  assert(stats.compressedViews > 0);
  assert.deepEqual(source, untouched); assert.equal(hash(await readFile(sourceUrl)), sourceHash);
  for (const key of Object.keys(before).filter(key => !['buffers', 'bufferViews', 'extensionsUsed', 'extensionsRequired'].includes(key))) {
    assert.deepEqual(after[key], before[key], `${key} is preserved exactly`);
  }
  assert.deepEqual(after.extensionsUsed, [...before.extensionsUsed, EXT]);
  assert.deepEqual(after.extensionsRequired, [...before.extensionsRequired, EXT]);
  assert.equal(after.buffers[1].byteLength, before.buffers[0].byteLength);
  assert.deepEqual(after.buffers[1].extensions, { [EXT]: { fallback: true } });
  const drinks = after.nodes.filter(node => node.extras?.drink);
  assert.deepEqual(drinks.map(node => node.extras.drink.key).sort(), ['activity', 'experience', 'industry', 'projects', 'research', 'research_resume', 'security', 'timeline']);
  assert.equal(drinks.find(node => node.extras.drink.key === 'activity').extras.drink.kind, 'bottle');
  for (const { extras: { drink } } of drinks) {
    assert(drink.grip.length === 3 && drink.spout.length === 3 && drink.height > 0 && drink.diameter > 0);
    for (const field of ['capNode', 'tabNode', 'bodyNode']) if (drink[field]) assert(after.nodes.some(node => node.name === drink[field]), `${field} resolves`);
  }
  await assertBuffersIdentical(source, bytes);
  assert.deepEqual((await packGlbLossless(source)).bytes, bytes, 'Pinned encoder output is deterministic');
  t.diagnostic(JSON.stringify({ ...stats, nodes: after.nodes.length, sourceSha256: sourceHash, packedSha256: hash(bytes) }));
});

test('Interleaved/shared attributes, exact index order, images and unaligned short views survive', async () => {
  const source = fixture(), snapshot = Buffer.from(source);
  const { bytes } = await packGlbLossless(source), json = readGlb(bytes).json;
  assert.equal(json.bufferViews[0].extensions[EXT].byteStride, 16);
  assert.equal(json.bufferViews[1].extensions[EXT].mode, 'INDICES');
  assert.equal(json.bufferViews[3].extensions, undefined, 'Do not recompress embedded images');
  assert.equal(json.bufferViews[4].extensions, undefined, 'Unsupported three-byte layouts remain raw');
  assert.deepEqual(json.accessors, readGlb(source).json.accessors);
  assert.deepEqual(json.nodes, readGlb(source).json.nodes);
  assert.deepEqual(source, snapshot);
  await assertBuffersIdentical(source, bytes);
});

test('Full-body review frog preserves every animation, skin, morph and decoded byte', async t => {
  const url = new URL('../assets/mascot-rigged.glb', import.meta.url);
  const source = await readFile(url), sourceHash = hash(source);
  const { bytes, stats } = await packGlbLossless(source);
  const before = readGlb(source).json, after = readGlb(bytes).json;
  assert(bytes.length < source.length * .7, 'The actual rig saves at least 30% without changing geometry');
  for (const key of Object.keys(before).filter(key => !['buffers', 'bufferViews', 'extensionsUsed', 'extensionsRequired'].includes(key))) {
    assert.deepEqual(after[key], before[key], `${key} is preserved exactly`);
  }
  assert.equal(after.animations.length, 11);
  assert.equal(after.skins.length, 1);
  await assertBuffersIdentical(source, bytes);
  assert.equal(hash(await readFile(url)), sourceHash, 'The Blender source is never rewritten');
  t.diagnostic(JSON.stringify({ ...stats, sourceSha256: sourceHash, packedSha256: hash(bytes) }));
});

test('Malformed, truncated and already compressed inputs fail instead of silently rewriting them', async () => {
  const source = fixture();
  await assert.rejects(packGlbLossless(source.subarray(0, source.length - 1)), /complete glTF/);
  const invalid = Buffer.from(source); invalid.writeUInt32LE(0, 16);
  await assert.rejects(packGlbLossless(invalid), /JSON and BIN/);
  await assert.rejects(packGlbLossless((await packGlbLossless(source)).bytes), /one embedded/);
});
