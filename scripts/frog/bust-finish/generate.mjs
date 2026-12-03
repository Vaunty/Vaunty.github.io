// Rebuild the compact paint transfer after editing the arm-review sculpt.
// The build itself needs only the resulting palette, never the review rigs.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readGlb, writeGlb } from '../../pack-glb.mjs';

const assets = new URL('../../../assets/', import.meta.url);
const readAsset = name => readFile(new URL(name + '.glb', assets));

async function geometryScene(bytes) {
  const { json, bin } = readGlb(bytes);
  // The vertex transfer runs in Node and does not need a texture decoder.
  json.materials = json.materials.map(() => ({}));
  const geometry = writeGlb(json, bin);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(geometry.buffer.slice(geometry.byteOffset, geometry.byteOffset + geometry.byteLength), '');
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}

function transfer(bust, original, painted) {
  const source = original.geometry.attributes.position;
  const target = bust.geometry.attributes.position;
  const color = painted.geometry.attributes.color;
  const oldColor = bust.geometry.attributes.color;
  if (target.count !== source.count || source.count !== color.count) throw Error(bust.name + ' topology changed');
  const cells = new Map();
  const p = new Vector3(), q = new Vector3();
  const key = (x, y, z) => x + ',' + y + ',' + z;
  const cell = p => p.toArray().map(axis => Math.round(axis * 1000));
  for (let i = 0; i < source.count; i++) {
    const k = key(...cell(p.fromBufferAttribute(source, i)));
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
  }
  const rgba = new Uint8Array(target.count * 4);
  for (let i = 0; i < target.count; i++) {
    // Lips stay under HeadSquash in both rigs. The original sleeves and
    // hands live under DrinkRig, while their skinned donor is in body space.
    p.fromBufferAttribute(target, i).applyMatrix4(bust.name === 'Lips' ? bust.matrix : bust.matrixWorld);
    const [x, y, z] = cell(p);
    let nearest, distance = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const group = cells.get(key(x + dx, y + dy, z + dz));
      if (!group) continue;
      for (const id of group) {
        const d = q.fromBufferAttribute(source, id).distanceToSquared(p);
        if (d < distance) { nearest = id; distance = d; }
      }
    }
    if (distance > 3e-7) throw Error(bust.name + ' lost its bind-space match at vertex ' + i + ' (' + Math.sqrt(distance) + ')');
    for (let j = 0; j < 3; j++) rgba[4 * i + j] = Math.round(color.getComponent(nearest, j) * 255);
    rgba[4 * i + 3] = Math.round(oldColor.getW(i) * 255);
  }
  return Buffer.from(MeshoptEncoder.encodeGltfBuffer(rgba, target.count, 4, 'ATTRIBUTES')).toString('base64');
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const original = await readAsset('mascot');
const [bust, bindPose, review] = await Promise.all([
  geometryScene(original), readAsset('mascot-rigged').then(geometryScene),
  readAsset('mascot-rigged-arm-review').then(geometryScene),
]);
const palette = { sourceSha256: createHash('sha256').update(original).digest('hex'), colors: {} };
for (const name of ['Lips', 'Hand', 'Sleeves', 'Base']) {
  palette.colors[name] = transfer(bust.getObjectByName(name), bindPose.getObjectByName(name), review.getObjectByName(name));
}
await writeFile(new URL('palette.json', import.meta.url), JSON.stringify(palette, null, 2) + '\n');
