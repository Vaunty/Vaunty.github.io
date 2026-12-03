import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { readGlb, splitGlbByRoots, packGlbLossless } from '../scripts/pack-glb.mjs';
import { PLAYLIST_THEMES } from '../src/playlist-themes.js';
import { createFrogOutfits, fabricUniforms } from '../src/frog-outfits.js';

const EXT = 'EXT_meshopt_compression';
const EFFECTS = [...new Set(Object.values(PLAYLIST_THEMES).map(theme => theme.effect))];
const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function accessorBytes(json, bin, index) {
  const accessor = json.accessors[index];
  assert.equal(accessor.sparse, undefined, 'Fixture assets have no sparse accessors');
  const view = json.bufferViews[accessor.bufferView];
  const extension = view.extensions?.[EXT];
  let source;
  assert.equal(view.buffer, extension ? 1 : 0);
  if (extension) {
    source = Buffer.alloc(extension.byteStride * extension.count);
    MeshoptDecoder.decodeGltfBuffer(source, extension.count, extension.byteStride,
      bin.subarray(extension.byteOffset, extension.byteOffset + extension.byteLength), extension.mode);
  } else source = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const element = COMPONENT_BYTES[accessor.componentType] * COMPONENTS[accessor.type];
  const stride = extension?.byteStride ?? view.byteStride ?? element;
  const start = accessor.byteOffset ?? 0;
  if (stride === element) return Buffer.from(source.subarray(start, start + element * accessor.count));
  const out = Buffer.alloc(element * accessor.count);
  for (let i = 0; i < accessor.count; i++) source.copy(out, i * element, start + i * stride, start + i * stride + element);
  return out;
}

function accessorSignature(accessor) {
  const { bufferView, byteOffset, ...rest } = accessor;
  return rest;
}

function textureSignature(json, bin, index) {
  const texture = json.textures[index];
  const source = texture.source ?? texture.extensions?.EXT_texture_webp?.source;
  const image = json.images[source];
  const view = json.bufferViews[image.bufferView];
  return {
    sampler: texture.sampler === undefined ? null : json.samplers[texture.sampler],
    webp: Boolean(texture.extensions?.EXT_texture_webp),
    mimeType: image.mimeType, name: image.name,
    sha256: hash(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)),
  };
}

function normalizeMaterial(value, json, bin) {
  if (Array.isArray(value)) return value.map(entry => normalizeMaterial(entry, json, bin));
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key.endsWith('Texture') && entry && Number.isInteger(entry.index)) {
      const { index, ...reference } = entry;
      out[key] = { ...normalizeMaterial(reference, json, bin), texture: textureSignature(json, bin, index) };
    } else out[key] = normalizeMaterial(entry, json, bin);
  }
  return out;
}

function compareMesh(master, chunk, masterMesh, chunkMesh, path) {
  assert.equal(chunkMesh.name, masterMesh.name, `${path} mesh name`);
  assert.deepEqual(chunkMesh.extras, masterMesh.extras, `${path} mesh extras`);
  assert.deepEqual(chunkMesh.weights, masterMesh.weights, `${path} morph weights`);
  assert.equal(chunkMesh.primitives.length, masterMesh.primitives.length, `${path} primitive count`);
  for (const [index, primitive] of chunkMesh.primitives.entries()) {
    const original = masterMesh.primitives[index], at = `${path} primitive ${index}`;
    assert.equal(primitive.mode, original.mode, `${at} mode`);
    assert.deepEqual(primitive.targets?.map(target => Object.keys(target).sort()), original.targets?.map(target => Object.keys(target).sort()), `${at} targets`);
    assert.deepEqual(normalizeMaterial(primitive.material === undefined ? null : master.json.materials[original.material], master.json, master.bin),
      primitive.material === undefined ? null : normalizeMaterial(chunk.json.materials[primitive.material], chunk.json, chunk.bin), `${at} material`);
    assert.deepEqual(Object.keys(primitive.attributes).sort(), Object.keys(original.attributes).sort(), `${at} attributes`);
    for (const name of Object.keys(original.attributes)) {
      const oldIndex = original.attributes[name], newIndex = primitive.attributes[name];
      assert.deepEqual(accessorSignature(chunk.json.accessors[newIndex]), accessorSignature(master.json.accessors[oldIndex]), `${at} ${name} accessor`);
      assert.deepEqual(accessorBytes(chunk.json, chunk.bin, newIndex), accessorBytes(master.json, master.bin, oldIndex), `${at} ${name} bytes`);
    }
    if (original.indices !== undefined) {
      assert.deepEqual(accessorSignature(chunk.json.accessors[primitive.indices]), accessorSignature(master.json.accessors[original.indices]), `${at} indices accessor`);
      assert.deepEqual(accessorBytes(chunk.json, chunk.bin, primitive.indices), accessorBytes(master.json, master.bin, original.indices), `${at} indices bytes`);
    }
    for (const [targetIndex, target] of (original.targets ?? []).entries()) {
      for (const [name, oldIndex] of Object.entries(target)) {
        const newIndex = primitive.targets[targetIndex][name];
        assert.deepEqual(accessorBytes(chunk.json, chunk.bin, newIndex), accessorBytes(master.json, master.bin, oldIndex), `${at} target ${targetIndex} ${name}`);
      }
    }
  }
}

function compareNode(master, chunk, masterNode, chunkNode, path) {
  const metadata = node => {
    const { children, mesh, ...rest } = node;
    return rest;
  };
  assert.deepEqual(metadata(chunkNode), metadata(masterNode), `${path} node`);
  if (masterNode.mesh !== undefined) compareMesh(master, chunk, master.json.meshes[masterNode.mesh], chunk.json.meshes[chunkNode.mesh], path);
  const masterChildren = masterNode.children ?? [], chunkChildren = chunkNode.children ?? [];
  assert.deepEqual(chunkChildren.map(index => chunk.json.nodes[index].name), masterChildren.map(index => master.json.nodes[index].name), `${path} children`);
  for (const [index, child] of masterChildren.entries()) compareNode(master, chunk, master.json.nodes[child], chunk.json.nodes[chunkChildren[index]], `${path}/${master.json.nodes[child].name}`);
}

async function parseGlb(bytes) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoImageDecode' }; });
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}

let assetsPromise;
function worldAssets() {
  assetsPromise ??= (async () => {
    await MeshoptDecoder.ready;
    const result = { props: new Map(), outfits: new Map() };
    for (const [kind, file, prefix] of [['props', 'playlist-props.glb', 'Prop_'], ['outfits', 'frog-outfits.glb', 'Outfit_']]) {
      const source = await readFile(new URL(`../assets/${file}`, import.meta.url));
      const chunks = splitGlbByRoots(source, { prefix });
      result[kind].source = source;
      result[kind].chunks = chunks;
      result[kind].total = 0;
      for (const chunk of chunks) {
        const effect = kind === 'props' ? chunk.name.slice(5).toLowerCase().replaceAll('_', '-') : chunk.name.slice(7).toLowerCase();
        const packed = await packGlbLossless(chunk.bytes);
        result[kind].total += packed.bytes.length;
        result[kind].set(effect, {
          name: chunk.name, raw: chunk.bytes, packed: packed.bytes,
          json: readGlb(chunk.bytes).json, parsed: (await parseGlb(packed.bytes)).scene,
        });
      }
    }
    return result;
  })();
  return assetsPromise;
}

test('Every playlist world splits into exactly its authored prop and outfit subtree with byte-identical accessors, images and materials', async t => {
  const assets = await worldAssets();
  assert.equal(EFFECTS.length, 8);
  assert.deepEqual([...assets.props.keys()].sort(), [...EFFECTS].sort(), 'prop groups cover every world');
  assert.deepEqual([...assets.outfits.keys()].sort(), [...EFFECTS].sort(), 'outfit groups cover every world');
  for (const kind of ['props', 'outfits']) {
    const asset = assets[kind], master = { json: readGlb(asset.source).json, bin: readGlb(asset.source).bin };
    const roots = new Map(master.json.scenes[master.json.scene ?? 0].nodes.map(index => [master.json.nodes[index].name, index]));
    const again = splitGlbByRoots(asset.source, { prefix: kind === 'props' ? 'Prop_' : 'Outfit_' });
    assert.deepEqual(again.map(chunk => chunk.bytes), asset.chunks.map(chunk => chunk.bytes), `${kind} split is deterministic`);
    for (const [effect, packed] of asset) {
      const chunk = asset.chunks.find(candidate => candidate.name === packed.name);
      const parsed = readGlb(packed.packed);
      const entry = { json: parsed.json, bin: parsed.bin };
      assert.equal(entry.json.scenes.length, 1);
      assert.deepEqual(entry.json.scenes[0].nodes, [0], `${effect} has one scene root`);
      assert.equal(entry.json.nodes[0].name, packed.name, `${effect} root name`);
      assert.equal(entry.json.animations, undefined, `${effect} carries no unrelated animation`);
      assert.equal(entry.json.skins, undefined, `${effect} carries no unrelated skin`);
      const masterRoot = roots.get(packed.name);
      assert.notEqual(masterRoot, undefined, `${packed.name} exists in the master`);
      compareNode(master, entry, master.json.nodes[masterRoot], entry.json.nodes[0], `${kind}/${effect}`);
      assert.deepEqual((await packGlbLossless(chunk.bytes)).bytes, packed.packed, `${effect} pack is deterministic`);
      assert.equal(packed.parsed.children.filter(node => node.name === packed.name).length, 1, `${effect} loads its authored root with GLTFLoader`);
      assert(packed.packed.length < asset.source.length / 4, `${effect} is a small lazy download (${packed.packed.length} bytes)`);
    }
    const share = (asset.total / asset.source.length * 100).toFixed(1);
    t.diagnostic(`${kind}: ${asset.source.length} bytes across ${asset.chunks.length} worlds -> ${asset.total} packed bytes (${share}%)`);
  }
});

test('Both frog bodies can wear all eight real split outfits with no missing mesh or material', async () => {
  const assets = await worldAssets();
  const loads = [];
  for (const [effect, chunk] of assets.outfits) loads.push([effect, chunk.parsed]);

  function frog(halfWidth) {
    const mascot = new THREE.Group(); mascot.name = 'Mascot';
    const nodes = { Mascot: mascot };
    const add = (name, position = [0, 0, 0]) => {
      const node = new THREE.Bone(); node.name = name; node.position.fromArray(position); mascot.add(node); nodes[name] = node;
    };
    const head = new THREE.Group(); head.name = 'HeadSquash'; head.position.set(0, 0.6, 0); mascot.add(head); nodes.HeadSquash = head;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1.5), new THREE.MeshBasicMaterial()); base.name = 'Base';
    base.geometry.userData.fabricHalfWidth = halfWidth; base.position.set(0, -0.55, 0); mascot.add(base); nodes.Base = base;
    const mounts = ['FootL', 'FootR', 'ThighL', 'ShinL', 'ThighR', 'ShinR', 'Chest', 'Pelvis', 'UpperArmR', 'ForearmR', 'HandR', 'UpperArmL', 'ForearmL'];
    for (const name of mounts) add(name, [0, -0.2, 0]);
    mascot.updateMatrixWorld(true);
    return nodes;
  }

  for (const [body, halfWidth] of [['tailored', 0.91], ['wide', 1.17]]) {
    const nodes = frog(halfWidth), uniforms = fabricUniforms(THREE);
    let requests = 0;
    const controller = createFrogOutfits({
      THREE, nodes, uniforms,
      load: (url, done) => {
        requests++;
        const effect = url.slice(url.lastIndexOf('/') + 1, -'.glb'.length);
        const entry = loads.find(([key]) => key === effect);
        assert(entry, `Requested a real split outfit for ${effect}`);
        done({ scene: entry[1].clone(true) });
      },
    });
    assert.equal(controller?.body, body);
    for (const effect of EFFECTS) {
      controller.setEffect(effect);
      await new Promise(resolve => setImmediate(resolve));
      for (let i = 0; i < 60; i++) controller.update(1 / 30);
      assert.equal(controller.effect, effect, `${body} shows ${effect}`);
      const chunk = assets.outfits.get(effect);
      const root = chunk.parsed.getObjectByName(chunk.name);
      const rawChildren = root.children;
      const rawNames = new Set(rawChildren.map(child => child.userData.name));
      const attached = new Map();
      nodes.Mascot.traverse(node => { if (rawNames.has(node.userData?.name)) attached.set(node.userData.name, node); });
      const expected = rawChildren.filter(child => !child.userData.body || child.userData.body === body);
      assert(expected.length > 0, `${effect} has ${body} pieces`);
      for (const child of expected) {
        const clone = attached.get(child.userData.name);
        assert(clone, `${body} ${effect} ${child.name} is attached`);
        assert(clone.visible, `${body} ${effect} ${child.name} is visible`);
        clone.traverse(mesh => {
          if (!mesh.isMesh) return;
          assert(mesh.geometry.attributes.position?.count > 0, `${mesh.name} has vertices`);
          assert(mesh.material, `${mesh.name} has a material`);
        });
      }
      for (const clone of attached.values()) {
        assert(clone.userData.body === undefined || clone.userData.body === body, `${effect} never attaches the opposite body`);
      }
      for (const child of rawChildren) {
        if (child.userData.body && child.userData.body !== body) {
          const clone = attached.get(child.userData.name);
          assert(!clone || !clone.visible, `${effect} keeps the ${child.userData.body} body hidden`);
        }
      }
    }
    assert.equal(requests, EFFECTS.length, `${body} downloaded each world once`);
    controller.setEffect(null);
    for (let i = 0; i < 60; i++) controller.update(1 / 30);
    assert.equal(controller.effect, null);
  }
});
