import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { aimBubbleTail, BUBBLE_SHAPE, cloneModelBubble, createBubbleMotion, createBubbleTextDrift, placeBubbleFace, resizeModelBubble } from '../src/model-bubble.js';

// Read the shipped Blender mesh directly. These checks exercise its actual
// bevel/corner/tail vertices without a browser, texture loader, or Blender run.
const glb = readFileSync(new URL('../assets/mobile-bubble.glb', import.meta.url));
assert.equal(glb.readUInt32LE(0), 0x46546c67);
assert.equal(glb.readUInt32LE(4), 2);
let asset, binary;
for (let offset = 12; offset < glb.length;) {
  const length = glb.readUInt32LE(offset), type = glb.readUInt32LE(offset + 4);
  const chunk = glb.subarray(offset + 8, offset + 8 + length);
  if (type === 0x4e4f534a) asset = JSON.parse(chunk.toString('utf8'));
  if (type === 0x004e4942) binary = chunk;
  offset += 8 + length;
}

function attribute(accessorIndex) {
  const accessor = asset.accessors[accessorIndex];
  assert.equal(accessor.componentType, 5126, 'The authored bubble uses uncompressed float attributes');
  assert.equal(accessor.sparse, undefined);
  const itemSize = { VEC2: 2, VEC3: 3 }[accessor.type];
  assert.ok(itemSize);
  const view = asset.bufferViews[accessor.bufferView];
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = view.byteStride || itemSize * 4;
  const values = new Float32Array(accessor.count * itemSize);
  for (let vertex = 0; vertex < accessor.count; vertex++) {
    for (let axis = 0; axis < itemSize; axis++) {
      values[vertex * itemSize + axis] = binary.readFloatLE(start + vertex * stride + axis * 4);
    }
  }
  return new THREE.BufferAttribute(values, itemSize);
}

function authoredRig() {
  const build = index => {
    const definition = asset.nodes[index];
    let node;
    if (definition.mesh !== undefined) {
      const primitives = asset.meshes[definition.mesh].primitives;
      assert.equal(primitives.length, 1);
      const geometry = new THREE.BufferGeometry();
      for (const [semantic, accessor] of Object.entries(primitives[0].attributes)) {
        const name = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv' }[semantic];
        if (name) geometry.setAttribute(name, attribute(accessor));
      }
      node = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    } else node = new THREE.Group();
    node.name = definition.name;
    if (definition.translation) node.position.fromArray(definition.translation);
    if (definition.rotation) node.quaternion.fromArray(definition.rotation);
    if (definition.scale) node.scale.fromArray(definition.scale);
    if (definition.matrix) node.applyMatrix4(new THREE.Matrix4().fromArray(definition.matrix));
    for (const child of definition.children || []) node.add(build(child));
    return node;
  };
  return build(asset.nodes.findIndex(node => node.name === 'MobileBubbleRig'));
}

const snapshot = rig => {
  const result = new Map();
  rig.traverse(node => {
    if (node.isMesh) result.set(node.name, node.geometry.attributes.position.array.slice());
  });
  return result;
};
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 3e-6, `${message}: ${actual} vs ${expected}`);
const point = (values, index) => new THREE.Vector3().fromArray(values, index * 3);

test('The modeled face and HTML rectangle match during motion and at rest', () => {
  const rig = authoredRig(), face = rig.getObjectByName('MobileBubbleFace');
  const camera = new THREE.PerspectiveCamera(32, 0, .1, 100);
  camera.position.set(2, 3, 10);
  camera.lookAt(0, 1, 0);
  camera.add(rig);
  const motion = createBubbleMotion();
  for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
    camera.aspect = width / height;
    camera.zoom = 1.15;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] = .03;
    camera.projectionMatrix.elements[9] = -.04;
    const rect = { left: 25, top: 12, width: 330, height: 275 };
    motion.retarget({ ...rect, height: 140 }, false);
    motion.retarget(rect, true);
    near(motion.sy * rect.height, 140, 'Resize starts at the currently visible height');
    resizeModelBubble(rig, BUBBLE_SHAPE.width, 2.9);
    const box = face.geometry.boundingBox;
    const project = (x, y) => new THREE.Vector3(x, y, box.max.z).applyMatrix4(face.matrixWorld).project(camera);
    for (const elapsed of [0, .04, .06, .13]) {
      motion.step(elapsed, false);
      const lift = motion.lift;
      placeBubbleFace(rig, box, camera, width, height, rect, motion.sx, motion.sy, lift);
      camera.updateMatrixWorld(true);
      const topLeft = project(box.min.x, box.max.y);
      const bottomRight = project(box.max.x, box.min.y);
      near((topLeft.x + 1) * width / 2, rect.left + lift, 'Face left');
      near((1 - topLeft.y) * height / 2, rect.top - 3 * lift, 'Face top');
      near((bottomRight.x + 1) * width / 2, rect.left + lift + rect.width * motion.sx, 'Face right');
      near((1 - bottomRight.y) * height / 2, rect.top - 3 * lift + rect.height * motion.sy, 'Face bottom');
    }
    assert.equal(motion.sx, 1);
    assert.equal(motion.sy, 1);
  }
});

test('Reading holds the bubble precisely in place and reduced motion returns it to rest', () => {
  const motion = createBubbleMotion();
  motion.retarget({ left: 10, width: 320, height: 200 }, false);
  motion.step(1.45, false);
  near(motion.lift, .5, 'Breath halfway up');
  motion.step(2, false, true);
  near(motion.lift, .5, 'Pointer or keyboard hold');
  motion.step(1.45, false);
  near(motion.lift, 1, 'Breath resumes from the held position');
  motion.step(0, true, true);
  assert.equal(motion.lift, 0);
});

test('Switching native speech surfaces releases the old translation and supports a static fallback', () => {
  const makeHost = () => ({
    style: { translate: '' }, effects: [],
    animate(frames) {
      assert.deepEqual(frames, [{ translate: '0px 0px' }, { translate: '1px -3px' }]);
      const effect = { pause() { this.paused = true; }, cancel() { this.canceled = true; } };
      this.effects.push(effect);
      return effect;
    },
  });
  const text = createBubbleTextDrift(), note = makeHost(), answer = makeHost();
  assert.equal(text.apply(note, .25), .25);
  assert.equal(text.apply(note, .5), .5);
  assert.equal(note.effects.length, 1);
  assert.equal(note.effects[0].paused, true);
  assert.equal(note.effects[0].currentTime, 500);
  text.apply(answer, .75);
  assert.equal(note.effects[0].canceled, true);
  assert.equal(answer.effects[0].currentTime, 750);
  text.clear();
  assert.equal(answer.effects[0].canceled, true);
  assert.equal(text.apply({ style: {} }, .5), 0);
  assert.equal(text.apply(null, .5), 0);
});

function assertFeatureShape(original, resized, select, label) {
  const indices = [];
  for (let index = 0; index < original.length / 3; index++) {
    if (select(point(original, index))) indices.push(index);
  }
  assert.ok(indices.length > 8, `${label} must cover a real curved/beveled feature`);
  const beforeOrigin = point(original, indices[0]), afterOrigin = point(resized, indices[0]);
  for (const index of indices.slice(1)) {
    const before = point(original, index).sub(beforeOrigin);
    const after = point(resized, index).sub(afterOrigin);
    near(after.distanceTo(before), 0, `${label} changes only by translation`);
    near(after.length(), before.length(), `${label} preserves edge distances`);
  }
}

test('The actual Blender bubble expands its middle while keeping depth, corners, and tail intact', () => {
  const rig = authoredRig(), original = snapshot(rig);
  const frame = rig.getObjectByName('MobileBubbleFrame');
  frame.geometry.computeBoundingBox();
  const initialBounds = frame.geometry.boundingBox.clone();
  assert.ok(frame.geometry.attributes.position.count > 2000, 'Exercise the authored beveled mesh');
  for (const [width, height] of [[6.4, 4.2], [2, .65]]) {
    resizeModelBubble(rig, width, height);
    const bounds = frame.geometry.boundingBox;
    near(bounds.max.x - bounds.min.x, width, 'Requested width');
    near(bounds.max.y - bounds.min.y, initialBounds.max.y - initialBounds.min.y + height - BUBBLE_SHAPE.height, 'Requested height retains tail depth');
    for (const [name, before] of original) {
      const after = rig.getObjectByName(name).geometry.attributes.position.array;
      for (let index = 2; index < before.length; index += 3) assert.equal(after[index], before[index], `${name} bevel depth`);
    }
    for (const name of ['MobileBubbleFrame', 'MobileBubbleInset']) {
      const before = original.get(name), after = rig.getObjectByName(name).geometry.attributes.position.array;
      assertFeatureShape(before, after, p => p.x > 1.45 && p.y > .55, `${name} upper-right corner`);
      assertFeatureShape(before, after, p => p.x < -1.45 && p.y < -.25, `${name} lower-left corner`);
      assertFeatureShape(before, after, p => p.x > .5 && p.x < 1.2 && p.y < -.44, `${name} downward tail`);
    }
  }
});

test('Repeated tall, short, wide, and narrow bubble resizes do not accumulate geometry error', () => {
  const rig = authoredRig(), original = snapshot(rig);
  const sequence = [[6.4, 4.2], [2, .65], [8.2, 11.5], [3.6, 1.35]];
  for (let cycle = 0; cycle < 12; cycle++) {
    for (const [width, height] of sequence) resizeModelBubble(rig, width, height);
  }
  for (const [name, positions] of original) {
    assert.deepEqual(rig.getObjectByName(name).geometry.attributes.position.array, positions, `${name} returns exactly to the authored shape`);
  }
  const direct = authoredRig();
  resizeModelBubble(direct, 5.1, 3.7);
  resizeModelBubble(rig, 5.1, 3.7);
  for (const [name, positions] of snapshot(direct)) {
    assert.deepEqual(rig.getObjectByName(name).geometry.attributes.position.array, positions, `${name} final dimensions do not depend on resize history`);
  }
});

test('Text stays planar across every triangle as the authored bubble grows and shrinks', () => {
  const rig = authoredRig();
  for (const [width, height] of [[3.6, 8.2], [2.5, .8], [6.4, 4.2], [3.6, 1.35]]) {
    resizeModelBubble(rig, width, height);
    const geometry = rig.getObjectByName('MobileBubbleFace').geometry;
    const { min, max } = geometry.boundingBox;
    const positions = geometry.attributes.position, uv = geometry.attributes.uv;
    for (let i = 0; i < positions.count; i++) {
      near(uv.getX(i), (positions.getX(i) - min.x) / (max.x - min.x), 'Horizontal text projection');
      near(uv.getY(i), (max.y - positions.getY(i)) / (max.y - min.y), 'Vertical text projection');
    }
  }
});

test('Repeated layout notifications do not rebuild or reupload an unchanged bubble mesh', () => {
  const rig = authoredRig();
  resizeModelBubble(rig, 3.6, 7.2);
  const geometry = rig.getObjectByName('MobileBubbleFace').geometry;
  const before = snapshot(rig), positions = geometry.attributes.position.version, uv = geometry.attributes.uv.version;
  let boundsRebuilds = 0;
  rig.traverse(node => {
    if (!node.isMesh) return;
    const original = node.geometry.computeBoundingBox;
    node.geometry.computeBoundingBox = function () { boundsRebuilds++; return original.call(this); };
  });
  for (let notification = 0; notification < 60; notification++) resizeModelBubble(rig, 3.6, 7.2);
  assert.equal(boundsRebuilds, 0, 'Unchanged answer width/height must not scan thousands of bevel vertices again');
  assert.equal(geometry.attributes.position.version, positions, 'No duplicate GPU position upload');
  assert.equal(geometry.attributes.uv.version, uv, 'No duplicate GPU UV upload');
  resizeModelBubble(rig, 3.6, 4.1);
  assert.ok(boundsRebuilds > 0, 'A shorter answer still changes the mesh immediately');
  assert.ok(geometry.attributes.position.version > positions);
  assert.ok(geometry.attributes.uv.version > uv);
  resizeModelBubble(rig, 3.6, 7.2);
  for (const [name, values] of before) assert.deepEqual(rig.getObjectByName(name).geometry.attributes.position.array, values);
});

test('A model answer cloned after home resizing starts from the authored geometry and stays independent', () => {
  const home = authoredRig(), authored = snapshot(home);
  resizeModelBubble(home, 6.4, 4.2);
  home.position.set(2, 3, -8); home.rotation.set(.1, .2, .3); home.scale.setScalar(1.7); home.visible = false;
  const homeBefore = snapshot(home);
  const answer = cloneModelBubble(home);
  assert.equal(answer.visible, true);
  assert.deepEqual(answer.position.toArray(), [0, 0, 0]);
  assert.deepEqual(answer.scale.toArray(), [1, 1, 1]);
  assert.deepEqual(answer.quaternion.toArray(), [0, 0, 0, 1]);
  for (const [name, positions] of authored) {
    const copy = answer.getObjectByName(name), source = home.getObjectByName(name);
    assert.notEqual(copy.geometry, source.geometry);
    assert.notEqual(copy.geometry.attributes.position.array, source.geometry.attributes.position.array);
    assert.deepEqual(copy.geometry.attributes.position.array, positions, `${name} restores canonical shape instead of using a stretched baseline`);
  }
  resizeModelBubble(answer, 2.7, 8.3);
  for (const [name, positions] of homeBefore) {
    assert.deepEqual(home.getObjectByName(name).geometry.attributes.position.array, positions, `${name} home geometry is unchanged by answering`);
  }
  const answerBefore = snapshot(answer);
  resizeModelBubble(home, 4.7, 1.1);
  for (const [name, positions] of answerBefore) {
    assert.deepEqual(answer.getObjectByName(name).geometry.attributes.position.array, positions, `${name} answer geometry is unchanged by the home scene`);
  }
});

// Matthew's bubble belongs to the frog: on phones its tail moves along the
// straight bottom edge to point at the frog's head. Only the authored tail of
// the frame and inset moves, rigidly; the text face and every corner keep the
// plain resize; no cap triangle folds over; out-of-range targets clamp.
test('The tail can point at the frog anywhere along the straight bottom edge without folding the mesh', async () => {
  const { BUBBLE_TAIL_SHAPE, bubbleTailRange } = await import('../src/model-bubble.js');
  const indices = name => {
    const mesh = asset.meshes[asset.nodes.find(node => node.name === name).mesh], accessor = asset.accessors[mesh.primitives[0].indices];
    const view = asset.bufferViews[accessor.bufferView], start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const size = { 5121: 1, 5123: 2, 5125: 4 }[accessor.componentType];
    return Array.from({ length: accessor.count }, (_, i) => size === 4 ? binary.readUInt32LE(start + i * 4) : size === 2 ? binary.readUInt16LE(start + i * 2) : binary.readUInt8(start + i));
  };
  const plain = authoredRig(), reference = new Map();
  resizeModelBubble(plain, BUBBLE_SHAPE.width, 2);
  plain.traverse(node => { if (node.isMesh) reference.set(node.name, node.geometry.attributes.position.array.slice()); });
  const original = snapshot(authoredRig()), range = bubbleTailRange(BUBBLE_SHAPE.width);
  const inTail = (values, i, name) => name !== 'MobileBubbleFace' && values[i * 3] > BUBBLE_TAIL_SHAPE.region.x0 && values[i * 3] < BUBBLE_TAIL_SHAPE.region.x1 && values[i * 3 + 1] < BUBBLE_TAIL_SHAPE.region.y;
  const zArea = (p, [a, b, c]) => (p[b * 3] - p[a * 3]) * (p[c * 3 + 1] - p[a * 3 + 1]) - (p[b * 3 + 1] - p[a * 3 + 1]) * (p[c * 3] - p[a * 3]);
  for (const target of [range.min, -1, 0, BUBBLE_TAIL_SHAPE.tip, range.max, -5, 5]) {
    const rig = authoredRig();
    resizeModelBubble(rig, BUBBLE_SHAPE.width, 2, target);
    const tip = Math.min(range.max, Math.max(range.min, target)), shift = tip - BUBBLE_TAIL_SHAPE.tip;
    for (const name of ['MobileBubbleFrame', 'MobileBubbleInset', 'MobileBubbleFace']) {
      const before = original.get(name), plainAfter = reference.get(name), after = rig.getObjectByName(name).geometry.attributes.position.array;
      let moved = 0;
      for (let i = 0; i < after.length / 3; i++) {
        const tail = inTail(before, i, name);
        near(after[i * 3], plainAfter[i * 3] + (tail ? shift : 0), `${name} vertex ${i} x for tail ${target}`);
        near(after[i * 3 + 1], plainAfter[i * 3 + 1], `${name} vertex ${i} y`);
        assert.equal(after[i * 3 + 2], plainAfter[i * 3 + 2], `${name} bevel depth`);
        if (tail) moved++;
      }
      if (name === 'MobileBubbleFace') assert.equal(moved, 0, 'The text face never moves with the tail');
      else assert(moved > 8, `${name} moves its real tail`);
      // Cap triangles (those with real area in the bubble plane) keep their winding.
      const tris = indices(name);
      for (let k = 0; k < tris.length; k += 3) {
        const triangle = [tris[k], tris[k + 1], tris[k + 2]], was = zArea(plainAfter, triangle), now = zArea(after, triangle);
        if (Math.abs(was) > 1e-5) assert(Math.sign(was) === Math.sign(now) || Math.abs(now) < 1e-7, `${name} triangle ${k / 3} folds over for tail ${target}`);
      }
    }
    assertFeatureShape(original.get('MobileBubbleFrame'), rig.getObjectByName('MobileBubbleFrame').geometry.attributes.position.array, p => p.x > .5 && p.x < 1.2 && p.y < -.44, `tail at ${target}`);
  }
  assert(range.min < -1 && range.max > 1.3, 'The tail can reach from the left third to the right of the bubble');
});

async function loadedRig() {
  const bytes = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
  return (await new GLTFLoader().parseAsync(bytes, '')).scene.getObjectByName('MobileBubbleRig');
}

test('The authored tip points toward on-screen targets on every edge and the text stays upright', async t => {
  const rig = await loadedRig(), frame = rig.getObjectByName('MobileBubbleFrame').geometry;
  const face = rig.getObjectByName('MobileBubbleFace').geometry;
  const position = frame.attributes.position;
  function nearest(x, y) {
    let best = 0, distance = Infinity;
    for (let i = 0; i < position.count; i++) {
      const d = Math.hypot(position.getX(i) - x, position.getY(i) - y);
      if (d < distance) { distance = d; best = i; }
    }
    return best;
  }
  const leftRoot = nearest(.68, -.525), rightRoot = nearest(1.08, -.525), tipIndex = nearest(.97, -.78);
  const rect = { left: 250, top: 200, width: 330, height: 143 };
  const width = BUBBLE_SHAPE.width, height = rect.height * BUBBLE_SHAPE.faceWidth / rect.width + BUBBLE_SHAPE.frameInset;
  resizeModelBubble(rig, width, height);
  const faceBefore = face.attributes.position.array.slice(), uvBefore = face.attributes.uv.array.slice();
  const camera = new THREE.PerspectiveCamera(35, 800 / 600, .1, 100);
  camera.add(rig);
  camera.projectionMatrix.elements[8] = .02;
  placeBubbleFace(rig, face.boundingBox, camera, 800, 600, rect, 1, 1);
  camera.updateMatrixWorld(true);
  const pixel = index => {
    const v = new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(rig.matrixWorld).project(camera);
    return new THREE.Vector2((1 + v.x) * 400, (1 - v.y) * 300);
  };
  let maxAngle = 0;
  for (const [side, x, y] of [
    ['bottom', 415, 510], ['bottom', 535, 510], ['top', 415, 35], ['top', 495, 45],
    ['left', 70, 270], ['left', 40, 340], ['right', 740, 270], ['right', 760, 195],
  ]) {
    const target = new THREE.Vector2(x, y), aim = aimBubbleTail(rect, target);
    assert.equal(aim.side, side);
    resizeModelBubble(rig, width, height, aim);
    const base = pixel(leftRoot).lerp(pixel(rightRoot), .5), tip = pixel(tipIndex);
    const direction = tip.clone().sub(base), angle = direction.angleTo(target.sub(base)) * 180 / Math.PI;
    assert(direction.length() > 18, 'The protruding authored tip survives orientation changes');
    assert(angle < 3, `${side} misses its projected target by ${angle.toFixed(2)} degrees`);
    maxAngle = Math.max(maxAngle, angle);
    assert.deepEqual(face.attributes.position.array, faceBefore);
    assert.deepEqual(face.attributes.uv.array, uvBefore);
  }
  t.diagnostic(`Eight target positions, maximum projected pointer error ${maxAngle.toFixed(2)} degrees.`);
});

test('All GLB triangles and weighted normals keep their winding across corner targets and shallow cards', async t => {
  const rig = await loadedRig(), meshes = [];
  rig.traverse(node => { if (node.isMesh) meshes.push(node); });
  const materials = meshes.map(node => node.material);
  const baseline = meshes.map(node => node.geometry.attributes.position.clone());
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), n = a.clone(), normal = a.clone();
  const cross = (p, i, j, k) => {
    a.fromBufferAttribute(p, i);
    return b.fromBufferAttribute(p, j).sub(a).cross(c.fromBufferAttribute(p, k).sub(a));
  };
  let triangles = 0;
  for (const [width, height] of [[2, .65], [3.6, .8], [3.6, 1.35], [3.6, 4.1], [3.6, 8.2], [6.4, 1]]) {
    for (const side of ['bottom', 'top', 'left', 'right']) {
      for (const tangent of [-1.6, -.5, 0, .5, 1.6]) {
        resizeModelBubble(rig, width, height, { side, tangent, outward: .8 });
        for (const [id, mesh] of meshes.entries()) {
          const { index, attributes } = mesh.geometry, { position, normal: normals } = attributes;
          assert.equal(mesh.material, materials[id]);
          for (let f = 0; f < index.count; f += 3) {
            const i = index.getX(f), j = index.getX(f + 1), k = index.getX(f + 2);
            const originalZ = cross(baseline[id], i, j, k).z;
            const current = cross(position, i, j, k);
            assert(originalZ * current.z > 0 || Math.abs(originalZ) < 1e-10, `${mesh.name} folded triangle ${f / 3} on ${side} at ${width} x ${height}`);
            n.fromBufferAttribute(normals, i).add(normal.fromBufferAttribute(normals, j)).add(normal.fromBufferAttribute(normals, k));
            assert(current.dot(n) > 0, `${mesh.name} triangle ${f / 3} faces against its weighted normals`);
            triangles++;
          }
          for (let i = 0; i < position.count; i++) {
            near(position.getZ(i), baseline[id].getZ(i), 'Authored bevel depth');
            near(n.fromBufferAttribute(normals, i).length(), 1, 'Unit surface normal');
          }
        }
      }
    }
  }
  t.diagnostic(`${triangles.toLocaleString('en-US')} triangle checks across 120 poses, including the 0.65-unit minimum height.`);
});

test('Camera jitter causes zero mesh uploads and moving an attachment updates only authored tail vertex spans', async t => {
  const rig = await loadedRig(), rect = { left: 110, top: 60, width: 320, height: 140 };
  const head = { x: 510, y: 130 }, meshes = [];
  rig.traverse(node => { if (node.isMesh) meshes.push(node); });
  const versions = () => meshes.flatMap(node => Object.values(node.geometry.attributes).map(attribute => attribute.version));
  const width = BUBBLE_SHAPE.width, height = rect.height * BUBBLE_SHAPE.faceWidth / rect.width + BUBBLE_SHAPE.frameInset;
  resizeModelBubble(rig, width, height, aimBubbleTail(rect, head));
  const initial = versions(), boxes = meshes.map(node => node.geometry.boundingBox.clone());
  for (const node of meshes) {
    for (const attribute of Object.values(node.geometry.attributes)) attribute.clearUpdateRanges();
    node.geometry.computeBoundingBox = () => assert.fail('Aiming on the same side rescanned the body');
    node.geometry.computeBoundingSphere = () => assert.fail('Aiming on the same side rescanned the body');
  }
  const start = performance.now();
  for (let i = 0; i < 10000; i++) {
    const aim = aimBubbleTail(rect, { x: head.x + Math.sin(i) * .02, y: head.y + Math.cos(i) * .02 }, 'right');
    resizeModelBubble(rig, width, height, aim);
  }
  t.diagnostic(`10,000 steady projections in ${(performance.now() - start).toFixed(1)} ms. No GPU buffer versions changed.`);
  assert.deepEqual(versions(), initial);
  resizeModelBubble(rig, width, height, aimBubbleTail(rect, { x: 510, y: 185 }, 'right'));
  for (const [id, node] of meshes.entries()) {
    const { position } = node.geometry.attributes;
    if (node.name === 'MobileBubbleFace') assert.equal(position.updateRanges.length, 0);
    else assert.deepEqual(position.updateRanges.map(r => r.count), [225 * 3, 225 * 3], 'Only the two authored bevel spans are uploaded');
    for (let i = 0; i < position.count; i++) assert(boxes[id].containsPoint(new THREE.Vector3().fromBufferAttribute(position, i)));
  }
  assert.equal(aimBubbleTail(rect, { x: rect.left - 101, y: rect.top - 100 }, 'top').side, 'top');
  assert.equal(aimBubbleTail(rect, { x: rect.left - 115, y: rect.top - 100 }, 'top').side, 'left');
  assert.equal(aimBubbleTail(rect, null), null);
});
