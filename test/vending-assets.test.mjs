import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createVendingMachine, DRINKS } from '../src/vending-machine.js';
import { fitDrink, poseDrink, anchorShoulders, relaxSipHead } from '../src/drink-pose.js';
import { createDrinkDiscard, DISCARD_DURATION } from '../src/drink-discard.js';
import { planSip, sipTargets } from '../src/sip.js';

const keys = Object.keys(DRINKS);
const assetURL = name => new URL(`../assets/${name}.glb`, import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const near = (actual, expected, message, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) < tolerance, `${message}: ${actual} vs ${expected}`);
const vectorNear = (actual, expected, message) => expected.forEach((value, i) => near(actual[i], value, `${message}[${i}]`));

async function readAsset(name) {
  const bytes = await readFile(assetURL(name));
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, `${name} is a GLB`);
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // Node has no image decoder. Keep the real GLB geometry, materials, extras,
  // transforms and Meshopt decoding; substitute only image pixel decoding.
  loader.register(parser => {
    parser.loadTextureImage = async () => new THREE.Texture();
    return { name: 'AssetContractImageStub' };
  });
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return { bytes, json, model: gltf.scene };
}

function localBounds(root) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(), bounds = new THREE.Box3();
  root.traverseVisible(node => {
    if (!node.isMesh) return;
    bounds.union(new THREE.Box3().setFromBufferAttribute(node.geometry.attributes.position)
      .applyMatrix4(inverse.clone().multiply(node.matrixWorld)));
  });
  return bounds;
}

function geometryBytes(geometry) {
  const digest = createHash('sha256');
  const add = attribute => {
    const data = attribute.isInterleavedBufferAttribute ? attribute.data.array : attribute.array;
    digest.update(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  };
  if (geometry.index) add(geometry.index);
  for (const name of Object.keys(geometry.attributes).sort()) add(geometry.attributes[name]);
  for (const name of Object.keys(geometry.morphAttributes).sort()) geometry.morphAttributes[name].forEach(add);
  return digest.digest('hex');
}

function geometrySnapshot(root) {
  const geometries = new Map();
  root.traverse(node => { if (node.isMesh) geometries.set(node.geometry, geometryBytes(node.geometry)); });
  return geometries;
}

function assertGeometryUnchanged(snapshot) {
  for (const [geometry, before] of snapshot) assert.equal(geometryBytes(geometry), before, 'shared source geometry remains unchanged');
}

async function runtimeFixture(t) {
  const [cabinet, frog] = await Promise.all([readAsset('vending-machine'), readAsset('mascot')]);
  const dom = new JSDOM(`<div class="stage"></div><nav class="tabs">${keys.map(key => `<button class="tab-btn" data-tab="${key}">${key}</button>`).join('')}</nav>`);
  const previousDocument = globalThis.document;
  globalThis.document = dom.window.document;
  t.after(() => {
    dom.window.close();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1.5, .1, 100);
  camera.position.set(2, 2, 10); camera.lookAt(0, 0, 0); scene.add(camera, frog.model);
  const nodes = {};
  frog.model.traverse(node => { nodes[node.name] = node; });
  frog.model.position.set(1.1, -.4, .7); frog.model.rotation.set(.12, -.22, .04);
  scene.updateMatrixWorld(true);
  const originalGeometry = geometrySnapshot(frog.model);
  const originalCarton = ['Box', 'Straw', 'Liquid'].map(key => ({ node: nodes[key], parent: nodes[key].parent,
    matrix: nodes[key].matrix.clone(), geometry: nodes[key].geometry, material: nodes[key].material }));
  const stage = document.querySelector('.stage');
  Object.defineProperties(stage, { clientWidth: { value: 900 }, clientHeight: { value: 635 } });
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 635 });
  const vending = createVendingMachine({ scene, camera, stage, reduced: () => true, onReady() {},
    loader: { load(_url, onLoad) { onLoad({ scene: cabinet.model }); } } });
  assert.equal(vending.ready, true);
  const state = { nodes, heldDrink: null, drinkProfile: null };
  const discard = createDrinkDiscard({ scene, camera, state });
  const rest = nodes.DrinkRig.matrix.clone();
  const resetRig = () => rest.decompose(nodes.DrinkRig.position, nodes.DrinkRig.quaternion, nodes.DrinkRig.scale);
  async function select(key) {
    let received = 0;
    await vending.select(key, { reduced: true, reach() {}, getHandPose() { throw new Error('reduced selection must not fly'); },
      receive(drink, profile) {
        received++;
        const held = drink.clone(true);
        held.userData.grip = fitDrink(held, profile, nodes.Box, nodes.Straw);
        nodes.DrinkRig.add(held); held.visible = true;
        state.heldDrink = held;
        state.drinkProfile = { ...profile, kind: held.userData.grip.kind };
        nodes.Box.visible = nodes.Straw.visible = nodes.Liquid.visible = false;
      } });
    assert.equal(received, 1);
    return state.heldDrink;
  }
  function back() {
    resetRig();
    discard.begin(true);
    for (const dt of [.15, .16, DISCARD_DURATION]) { resetRig(); discard.update(dt); }
    resetRig();
    assert.equal(discard.active, false);
    assert.equal(state.heldDrink, null);
    assert.equal(state.drinkProfile, null);
    for (const item of originalCarton) {
      assert.equal(item.node.visible, true);
      assert.equal(item.node.parent, item.parent);
      assert.equal(item.node.geometry, item.geometry);
      assert.equal(item.node.material, item.material);
      item.node.updateMatrix();
      assert.ok(item.node.matrix.equals(item.matrix), 'Back preserves each original carton transform');
    }
  }
  return { cabinet, frog, scene, nodes, vending, state, discard, select, back, resetRig, originalGeometry };
}

test('Delivered cabinet GLB has the deep envelope, eight aligned keys and complete authored drink metadata', async () => {
  const { model, json } = await readAsset('vending-machine');
  const rig = model.getObjectByName('VendingMachine');
  for (const name of ['ScreenPanel', 'DispensedDrink', 'DispenseFlap', 'DisplayGlass', 'DrinkLibrary']) assert.ok(rig.getObjectByName(name), name);
  const panel = rig.getObjectByName('ScreenPanel');
  vectorNear(panel.position.toArray(), [.75, -.25, .788], 'panel center');
  vectorNear(localBounds(panel).getSize(new THREE.Vector3()).toArray(), [1.20, 1.52, .024], 'panel size');
  for (const [i, key] of keys.entries()) {
    const button = rig.getObjectByName(`Selection_${key}`);
    assert.ok(button, key);
    vectorNear(button.position.toArray(), [.45 + i % 2 * .60, .32 - Math.floor(i / 2) * .38, .80], `${key} button center`);
    vectorNear(localBounds(button).getSize(new THREE.Vector3()).toArray(), [.54, .32, .0715], `${key} button size`);
  }
  vectorNear(rig.getObjectByName('DispensedDrink').position.toArray(), [-.75, -1.90, 1.00], 'delivery location');
  rig.getObjectByName('DrinkLibrary').visible = false;
  rig.getObjectByName('DispensedDrink').visible = false;
  vectorNear(localBounds(rig).getSize(new THREE.Vector3()).toArray(), [3.16, 5.6, 3.01], 'deep cabinet envelope');

  const templates = json.nodes.filter(node => node.extras?.drink);
  assert.deepEqual(templates.map(node => node.extras.drink.key).sort(), [...keys].sort());
  assert.equal(json.images.length, 8);
  assert.ok(json.images.every(image => image.mimeType === 'image/webp' && Number.isInteger(image.bufferView)), 'all branded labels are embedded WebP');
  for (const key of keys) {
    const template = rig.getObjectByName(`Drink_${key}`), data = template.userData.drink;
    assert.equal(data.key, key); assert.equal(data.kind, DRINKS[key].kind); assert.equal(data.name, DRINKS[key].name);
    for (const field of ['diameter', 'height', 'bodyRadius']) assert.ok(Number.isFinite(data[field]) && data[field] > 0, `${key}.${field}`);
    near(data.bodyRadius * 2, data.diameter, `${key} body diameter`);
    for (const field of ['grip', 'spout', 'spoutNormal']) assert.ok(data[field].length === 3 && data[field].every(Number.isFinite), `${key}.${field}`);
    near(new THREE.Vector3().fromArray(data.spoutNormal).length(), 1, `${key} normalized spout`);
    assert.ok(data.spout[1] > data.grip[1] && Math.abs(data.spout[1] - data.height / 2) < .04, `${key} spout is at the upper opening`);
    assert.ok(template.getObjectByName(data.bodyNode), `${key} body node resolves`);
    if (data.kind === 'bottle') {
      assert.ok(template.getObjectByName(data.capNode), `${key} cap node resolves`);
      assert.ok(data.capHeight > 0 && data.capHeight < .06);
      assert.equal(data.tabNode, null);
    } else {
      assert.equal(data.capNode, null);
      assert.ok(template.getObjectByName(data.tabNode), `${key} raised tab resolves`);
    }
  }
  const activity = rig.getObjectByName('Drink_activity'), bottle = activity.userData.drink;
  vectorNear([bottle.diameter, bottle.height, bottle.bodyRadius], [.32, .80, .16], 'glass Yoo-hoo proportions');
  vectorNear(bottle.spout, [0, .392, 0], 'glass Yoo-hoo mouth');
  assert.equal(bottle.sipStyle, 'straw');
  assert.equal(bottle.strawNode, 'Drink_activity_Straw');
  vectorNear(bottle.strawTip, [0, .5888, -.1597], 'glass Yoo-hoo straw tip');
  vectorNear(bottle.strawNormal, [0, .6691, -.7431], 'glass Yoo-hoo straw direction');
  assert.ok(activity.getObjectByName(bottle.strawNode)?.isMesh, 'Straw is its own removable accessory');
  assert.ok(Math.abs(new THREE.Vector3().fromArray(bottle.strawNormal).length() - 1) < 1e-4, 'Authored straw normal is unit length to its stored precision');
  assert.ok(rig.getObjectByName('Stock_activity'));
  assert.equal(rig.getObjectByName('Stock_activity').getObjectByName(bottle.strawNode), undefined, 'Capped display stock contains no straw accessory');
  activity.updateWorldMatrix(true, true);
  const straw = activity.getObjectByName(bottle.strawNode);
  const strawToTemplate = activity.matrixWorld.clone().invert().multiply(straw.matrixWorld);
  const tip = new THREE.Vector3().fromArray(bottle.strawTip), normal = new THREE.Vector3().fromArray(bottle.strawNormal).normalize();
  const strawVertices = Array.from({ length: straw.geometry.attributes.position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(straw.geometry.attributes.position, i).applyMatrix4(strawToTemplate));
  const end = Math.max(...strawVertices.map(point => point.clone().sub(tip).dot(normal)));
  assert.ok(Math.abs(end) < .0001, 'Authored straw marker sits at the actual tube end plane');
  const mouthpieceRing = new THREE.Box3().setFromPoints(strawVertices.filter(point => Math.abs(point.clone().sub(tip).dot(normal) - end) < .0001));
  assert.ok(mouthpieceRing.getCenter(new THREE.Vector3()).distanceTo(tip) < .0001, 'Contact marker is centered inside the actual straw end ring');
  assert.ok(straw.material.transparent && straw.geometry.attributes.position.count >= 1000, 'Glass Yoo-hoo straw uses smooth translucent plastic geometry matching the carton straw');
  const strawLiquid = straw.getObjectByName(`${bottle.strawNode}Liquid`);
  assert.ok(strawLiquid?.isMesh && strawLiquid.userData.strawLiquid === true, 'Glass Yoo-hoo straw carries its concentric inner liquid mesh');
  assert.ok(Number.isFinite(strawLiquid.userData.t_box) && strawLiquid.userData.t_box > .1 && strawLiquid.userData.t_box < .5, 'Straw liquid t_box sits at the bottle meniscus');
  assert.ok(Number.isFinite(strawLiquid.userData.t_mouth) && strawLiquid.userData.t_mouth >= .9 && strawLiquid.userData.t_mouth <= 1, 'Straw liquid t_mouth reaches the mouthpiece');
  const slUv = strawLiquid.geometry.attributes.uv;
  assert.ok(slUv && slUv.count > 2000, 'Straw liquid carries dense 0..1 axial UVs for shader flow animation');
  let slMinU = Infinity, slMaxU = -Infinity;
  for (let i = 0; i < slUv.count; i++) { slMinU = Math.min(slMinU, slUv.getX(i)); slMaxU = Math.max(slMaxU, slUv.getX(i)); }
  assert.ok(slMinU <= 1e-4 && slMaxU >= 1 - 1e-4, `Straw liquid UV.x covers [0, 1] (${slMinU}..${slMaxU})`);
  const materials = [];
  activity.traverse(node => { if (node.isMesh) materials.push(...(Array.isArray(node.material) ? node.material : [node.material])); });
  assert.ok(materials.some(material => material.name === 'Glass_activity' && material.transparent), 'Off duty is the glass bottle');
  assert.ok(materials.some(material => material.name === 'Liquid_activity'));
  assert.ok(materials.some(material => material.name === 'Label_activity' && material.map), 'glass bottle retains its branded wrap');
});

test('All eight actual drinks fit the original palms uniformly, open only their dispensed copies, and survive Back without shared-buffer damage', async t => {
  const f = await runtimeFixture(t), templates = f.vending.nodes.DrinkLibrary;
  const templateGeometry = geometrySnapshot(templates), stockGeometry = geometrySnapshot(f.cabinet.model);
  const templateMetadata = JSON.stringify(keys.map(key => f.vending.nodes[`Drink_${key}`].userData));
  let disposed = 0;
  for (const geometry of stockGeometry.keys()) geometry.addEventListener('dispose', () => { disposed++; });
  f.nodes.Box.updateMatrix();
  const original = new THREE.Box3().setFromBufferAttribute(f.nodes.Box.geometry.attributes.position).applyMatrix4(f.nodes.Box.matrix);
  const palm = original.getCenter(new THREE.Vector3()), originalSize = original.getSize(new THREE.Vector3());
  for (const key of keys) {
    const template = f.vending.nodes[`Drink_${key}`], data = template.userData.drink;
    const held = await f.select(key), markers = held.userData.grip;
    assert.equal(markers.authored, true, `${key} uses authored grip/spout, never fallback bounds`);
    assert.equal(markers.kind, DRINKS[key].kind);
    assert.ok(Number.isFinite(markers.fitScale) && markers.fitScale > 0);
    near(held.scale.x, held.scale.y, `${key} uniform XY fit`); near(held.scale.x, held.scale.z, `${key} uniform XZ fit`);
    assert.ok(markers.gripPoint.clone().applyMatrix4(held.matrix).distanceTo(palm) < 1e-6, `${key} grip lands in the actual carton/palm center`);
    const bottle = markers.kind === 'bottle';
    assert.ok(markers.diameter * markers.fitScale <= originalSize.x * (bottle ? .81 : .92) + 1e-6);
    assert.ok(markers.height * markers.fitScale <= originalSize.y * (bottle ? 1.92 : 1.55) + 1e-6);
    if (data.capNode) {
      assert.equal(held.getObjectByName(data.capNode), undefined, `${key} held bottle is opened`);
      assert.equal(f.vending.nodes.DispensedDrink.getObjectByName(data.capNode), undefined);
      assert.ok(template.getObjectByName(data.capNode)?.visible, `${key} library bottle still has its cap`);
    } else assert.ok(held.getObjectByName(data.tabNode), `${key} keeps its raised can tab`);
    if (key === 'activity') {
      assert.equal(markers.sipStyle, 'straw');
      assert.equal(markers.strawNode, data.strawNode);
      assert.ok(held.getObjectByName(data.strawNode)?.visible, 'The dispensed glass bottle exposes its straw');
      assert.ok(f.vending.nodes.DispensedDrink.getObjectByName(data.strawNode)?.visible);
      assert.ok(markers.strawTip.distanceTo(markers.rim) > .20, 'Straw contact must not overwrite the physical glass mouth');
      near(markers.strawNormal.length(), 1, 'Transformed straw normal');
    } else assert.equal(markers.sipStyle, 'rim', `${key} retains the pour sip`);
    const sourceBody = template.getObjectByName(data.bodyNode), heldBody = held.getObjectByName(data.bodyNode);
    assert.notEqual(sourceBody, heldBody, 'the selected model is an instance');
    assert.equal(sourceBody.geometry, heldBody.geometry, 'selected copies safely share source geometry');
    assert.equal(f.vending.nodes.DispensedDrink.visible, false, 'delivery copy cannot remain as a second held drink');
    f.back();
    assert.equal(held.parent, null, 'Back removes the outgoing instance');
    assertGeometryUnchanged(templateGeometry); assertGeometryUnchanged(stockGeometry); assertGeometryUnchanged(f.originalGeometry);
  }
  assert.equal(disposed, 0, 'Back never disposes geometry used by library or display stock');
  assert.equal(JSON.stringify(keys.map(key => f.vending.nodes[`Drink_${key}`].userData)), templateMetadata);
  assert.equal(hash(await readFile(assetURL('vending-machine'))), hash(f.cabinet.bytes));
  assert.equal(hash(await readFile(assetURL('mascot'))), hash(f.frog.bytes));
  assert.equal(hash(f.frog.bytes), 'b48f3455e59f7b350901c4a667f7238b35ab64fb4153113dfb96206062fa114d', 'original frog and carton asset remain intact');
});

function dualMatrix(real, dual) {
  const rotation = new THREE.Quaternion(real.x, real.y, real.z, real.w).normalize();
  const translation = new THREE.Quaternion(dual.x, dual.y, dual.z, dual.w).multiply(rotation.clone().conjugate());
  return new THREE.Matrix4().compose(new THREE.Vector3(translation.x, translation.y, translation.z).multiplyScalar(2), rotation, new THREE.Vector3(1, 1, 1));
}

// Index the actual morphed face triangles in XY. A front-facing straw point
// must be ahead of every surface under it, rather than merely outside a
// bounding box whose empty corners can hide a face intersection.
function frontSurface(mesh) {
  const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
  const vertices = Array.from({ length: position.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()));
  const grid = new Map(), pitch = .12;
  const count = index?.count ?? position.count;
  for (let i = 0; i < count; i += 3) {
    const triangle = [0, 1, 2].map(j => vertices[index ? index.getX(i + j) : i + j]);
    const [a, b, c] = triangle;
    const determinant = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(determinant) < 1e-12) continue;
    for (let x = Math.floor(Math.min(a.x, b.x, c.x) / pitch); x <= Math.floor(Math.max(a.x, b.x, c.x) / pitch); x++) {
      for (let y = Math.floor(Math.min(a.y, b.y, c.y) / pitch); y <= Math.floor(Math.max(a.y, b.y, c.y) / pitch); y++) {
        const key = `${x},${y}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push({ triangle, determinant });
      }
    }
  }
  return point => {
    let front = -Infinity;
    for (const { triangle: [a, b, c], determinant } of grid.get(`${Math.floor(point.x / pitch)},${Math.floor(point.y / pitch)}`) || []) {
      const u = ((b.y - c.y) * (point.x - c.x) + (c.x - b.x) * (point.y - c.y)) / determinant;
      const v = ((c.y - a.y) * (point.x - c.x) + (a.x - c.x) * (point.y - c.y)) / determinant;
      if (u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8) front = Math.max(front, u * a.z + v * b.z + (1 - u - v) * c.z);
    }
    return front;
  };
}

test('Actual glass Yoo-hoo straw stays below the visor and clear of the face throughout rest, sipping and return', async t => {
  const f = await runtimeFixture(t), updateArms = anchorShoulders(f.nodes);
  const held = await f.select('activity'), profile = f.state.drinkProfile, markers = held.userData.grip;
  const straw = held.getObjectByName(markers.strawNode), positions = straw.geometry.attributes.position;
  const rest = { position: held.position.clone(), rotation: held.quaternion.clone(), scale: held.scale.clone() };
  let minimumFaceClearance = Infinity, minimumVisorClearance = Infinity;
  for (const kind of ['normal', 'empty', 'dry']) {
    const plan = planSip({ kind, rng: () => .5 });
    relaxSipHead(f.nodes, 0, true);
    for (let frame = 0; frame <= Math.ceil(plan.duration * 30); frame++) {
      const time = frame / 30, targets = sipTargets(plan, time);
      const lift = THREE.MathUtils.smootherstep(time, 0, .45) * (1 - THREE.MathUtils.smootherstep(time, plan.release, plan.release + .45));
      for (const [name, value] of [['CheekPuff', targets.cheek], ['Pucker', targets.pucker], ['SwallowHigh', targets.swallowHi], ['SwallowLow', targets.swallowLo]]) {
        f.nodes.Head.morphTargetInfluences[f.nodes.Head.morphTargetDictionary[name]] = value;
      }
      f.resetRig(); relaxSipHead(f.nodes, 1 / 30);
      poseDrink(f.nodes, held, profile, lift); updateArms(held, 1 / 30);
      f.scene.updateMatrixWorld(true);
      const headInverse = f.nodes.SipHead.matrixWorld.clone().invert();
      const mouth = f.nodes.Lips.localToWorld(new THREE.Vector3(.06, .035, .37)).applyMatrix4(headInverse);
      const tip = held.localToWorld(markers.strawTip.clone()).applyMatrix4(headInverse);
      assert.ok(tip.y <= mouth.y + .01, `${kind}/${time} resting or returning tip cannot rise toward the nose`);
      assert.ok(tip.z >= mouth.z - 1e-6, `${kind}/${time} mouthpiece stays in front of the lip contact plane`);
      const face = frontSurface(f.nodes.Head);
      const strawToFace = f.nodes.Head.matrixWorld.clone().invert().multiply(straw.matrixWorld);
      const strawToHead = headInverse.clone().multiply(straw.matrixWorld);
      let strawTop = -Infinity;
      for (let i = 0; i < positions.count; i++) {
        const vertex = new THREE.Vector3().fromBufferAttribute(positions, i);
        strawTop = Math.max(strawTop, vertex.clone().applyMatrix4(strawToHead).y);
        vertex.applyMatrix4(strawToFace);
        const clearance = vertex.z - face(vertex);
        minimumFaceClearance = Math.min(minimumFaceClearance, clearance);
        assert.ok(clearance > .004, `${kind}/${time} actual straw vertex ${i} clears the morphed face by ${clearance}`);
      }
      const visor = new THREE.Box3();
      f.nodes.Visor.traverse(node => {
        if (node.isMesh) visor.union(new THREE.Box3().setFromBufferAttribute(node.geometry.attributes.position)
          .applyMatrix4(headInverse.clone().multiply(node.matrixWorld)));
      });
      minimumVisorClearance = Math.min(minimumVisorClearance, visor.min.y - strawTop);
      assert.ok(visor.min.y - strawTop > .2, `${kind}/${time} complete straw stays below the actual visor`);
      assert.ok(held.position.equals(rest.position) && held.quaternion.equals(rest.rotation) && held.scale.equals(rest.scale), 'Sipping cannot drift the fitted bottle inside the palms');
    }
  }
  assert.ok(Number.isFinite(minimumFaceClearance), 'The test samples actual straw points over the face silhouette');
  t.diagnostic(`Minimum morphed-face clearance ${minimumFaceClearance.toFixed(4)} in face-local units; visor clearance ${minimumVisorClearance.toFixed(4)} in head-local units`);
  f.back();
});

test('Every actual drink contacts the lips with connected fixed-length arms through normal, empty and dry sipping', async t => {
  const f = await runtimeFixture(t);
  const updateArms = anchorShoulders(f.nodes);
  const shader = { uniforms: {}, vertexShader: '#include <defaultnormal_vertex>\n#include <skinning_vertex>' };
  f.nodes.Hand.material.onBeforeCompile(shader);
  const restRotation = f.nodes.DrinkRig.quaternion.clone();
  const sourcePositions = ['Box', 'Hand', 'Sleeves'].map(name => [f.nodes[name].geometry.attributes.position,
    f.nodes[name].geometry.attributes.position.array.slice()]);
  for (const key of keys) {
    const held = await f.select(key), profile = f.state.drinkProfile;
    for (const kind of ['normal', 'empty', 'dry']) {
      const plan = planSip({ kind, rng: () => .5 });
      let contactFrames = 0;
      const previousElbows = [null, null];
      relaxSipHead(f.nodes, 0, true);
      for (let frame = 0; frame <= Math.ceil(plan.duration * 30); frame++) {
        const time = frame / 30;
        const lift = THREE.MathUtils.smootherstep(time, 0, .45) * (1 - THREE.MathUtils.smootherstep(time, plan.release, plan.release + .45));
        f.resetRig(); relaxSipHead(f.nodes, 1 / 30);
        poseDrink(f.nodes, held, profile, lift); updateArms(held, 1 / 30);
        f.scene.updateMatrixWorld(true);
        assert.ok(f.nodes.DrinkRig.matrixWorld.elements.every(Number.isFinite), `${key}/${kind} finite rig`);
        assert.ok(held.matrixWorld.elements.every(Number.isFinite), `${key}/${kind} finite held model`);
        const uniforms = shader.uniforms;
        for (const [index, side] of [-1, 1].entries()) {
          const first = side < 0 ? 1 : 4;
          const [upper, forearm, hand] = [0, 1, 2].map(i => dualMatrix(uniforms.uSipReal.value[first + i], uniforms.uSipDual.value[first + i]));
          const shoulder = new THREE.Vector3(side * .86, .24, -.96), elbow = new THREE.Vector3(side * 1.06, -.04, -.35), wrist = new THREE.Vector3(side * .46, .17, .04);
          const joint = elbow.clone().applyMatrix4(upper), end = wrist.clone().applyMatrix4(forearm);
          assert.ok(shoulder.clone().applyMatrix4(upper).distanceTo(shoulder) < 1e-8, `${key}/${kind} shoulder stays attached`);
          assert.ok(joint.distanceTo(elbow.clone().applyMatrix4(forearm)) < 1e-8, `${key}/${kind} elbow segments meet`);
          near(shoulder.distanceTo(joint), shoulder.distanceTo(elbow), `${key}/${kind} fixed upper-arm length`, 1e-8);
          near(joint.distanceTo(end), elbow.distanceTo(wrist), `${key}/${kind} fixed forearm length`, 1e-8);
          assert.ok(end.distanceTo(wrist.clone().applyMatrix4(hand)) < 1e-6, `${key}/${kind} wrist meets the hand without unreachable-target separation`);
          if (previousElbows[index]) assert.ok(joint.distanceTo(previousElbows[index]) < .30, `${key}/${kind} elbow does not flip between 30Hz frames`);
          previousElbows[index] = joint;
        }
        if (key === 'activity') assert.ok(restRotation.angleTo(f.nodes.DrinkRig.quaternion) <= .12 + 1e-7, 'The actual glass Yoo-hoo stays upright during a straw sip');
        if (lift >= 1 - 1e-12) {
          const mouth = f.nodes.Lips.localToWorld(new THREE.Vector3(.06, .035, .37));
          const marker = key === 'activity' ? held.userData.grip.strawTip : held.userData.grip.rim;
          const spout = held.localToWorld(marker.clone());
          assert.ok(spout.distanceTo(mouth) < 1e-6, `${key}/${kind} ${key === 'activity' ? 'straw tip' : 'spout'} contacts the actual lips at ${time}s`);
          if (key === 'activity') {
            assert.ok(held.localToWorld(held.userData.grip.rim.clone()).distanceTo(mouth) > .2, 'The bottle neck does not replace the raised straw as the contact point');
            const template = held.getObjectByName('Drink_activity');
            const authoredTip = template.localToWorld(new THREE.Vector3().fromArray(template.userData.drink.strawTip));
            assert.ok(authoredTip.distanceTo(mouth) < 1e-6, 'The actual accessory marker, not only the fitted metadata copy, meets the mouth');
          }
          contactFrames++;
        }
      }
      assert.ok(contactFrames > 5, `${key}/${kind} exercised sustained contact`);
    }
    f.back(); relaxSipHead(f.nodes, 0, true);
  }
  for (const [attribute, original] of sourcePositions) assert.deepEqual(attribute.array, original, 'sip deformation leaves authored position bytes intact');
});
