import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createSkeletalFrog, FULL_BODY_LAYOUT, PACE } from '../src/skeletal-frog.js';
import { DRINKS, CABINET_POSE } from '../src/vending-machine.js';
import { fitDrink, prepareServedDrink } from '../src/drink-pose.js';
import { restoreFrogBlushMasks } from '../src/frog-blush-mask.js';

async function asset(name) {
  const bytes = await readFile(new URL(`../assets/${name}.glb`, import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoPixelDecode' }; });
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}
const wp = o => o.getWorldPosition(new THREE.Vector3());
const near = (a, b, tolerance = 1e-4) => assert.ok(Math.abs(a - b) <= tolerance, `${a} versus ${b}`);
// A run's own plan (segment-relative seconds): both feet between a liftoff and
// a touchdown is its flight phase. Walks and every other segment never fly.
const airborne = (segment, t) => segment?.gait === 'run' && ['L', 'R'].every(side => segment.footsteps.some(step => step.side === side && t > step.lift && t < step.land));
// A foot between its own liftoff and touchdown in a run's plan: not a support.
const swinging = (segment, side, t) => segment?.gait === 'run' && segment.footsteps.some(step => step.side === side && t > step.lift && t < step.land);
function plannedFlight(segments, time) {
  const segment = segments.find(s => time >= s.offset && time < s.offset + s.duration);
  return airborne(segment, time - (segment?.offset ?? 0));
}
// The run's flight intervals: Matthew asked for a real run (both feet off the
// floor between strides), not a sped-up walk, but brief and low.
function assertRunFlights(f, segments, label) {
  const runs = segments.filter(s => s.gait === 'run');
  assert(runs.length, `${label}: the trip to the cabinet is a run`);
  for (const run of runs) {
    const intervals = []; let open = null;
    for (let t = 0; t <= run.duration + 1e-9; t += 1 / 240) {
      const up = airborne(run, t);
      if (up && open === null) open = t;
      if (!up && open !== null) { intervals.push(t - open); open = null; }
    }
    const total = intervals.reduce((a, b) => a + b, 0), full = run.distance >= 2.4 * f.nodes.Mascot.scale.x;
    // A full run from home flies between every stride; a short run from a
    // previous station still leaves the floor at least once.
    assert(full ? intervals.length >= 2 && total >= .15 : intervals.length >= 1 && total >= .05, `${label}: a run has flight phases (${intervals.length}, ${total.toFixed(3)} s over ${run.distance.toFixed(2)})`);
    assert(intervals.every(x => x <= .14), `${label}: each flight stays brief (${intervals.map(x => x.toFixed(3))})`);
  }
}
// vending-machine.js layoutGrounded(): the cabinet's visible-bounds centre
// (served drink and drink library hidden, as at page load) goes to
// (x, floor + (centre.y - min.y) * scale, z) under the resting yaw. Placing
// the rig origin there instead put the whole cabinet 0.3 units too far back.
function groundCabinet(machine, { x, z = 0, scale, floor = 0 }) {
  machine.getObjectByName('DispensedDrink').visible = false;
  const library = machine.getObjectByName('DrinkLibrary'); if (library) library.visible = false;
  machine.position.set(0, 0, 0); machine.quaternion.identity(); machine.scale.setScalar(1); machine.updateWorldMatrix(true, true);
  const inverse = machine.matrixWorld.clone().invert(), bounds = new THREE.Box3();
  machine.traverseVisible(o => { if (o.isMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bounds.union(o.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld))); } });
  const center = bounds.getCenter(new THREE.Vector3());
  machine.scale.setScalar(scale); machine.quaternion.setFromEuler(new THREE.Euler(0, CABINET_POSE.yaw, 0, 'YXZ'));
  machine.position.set(x, floor + (center.y - bounds.min.y) * scale, z).sub(center.multiplyScalar(scale).applyQuaternion(machine.quaternion));
  machine.updateWorldMatrix(true, true);
}
// The page's serving (vending select + hero choreography): the beverage in the
// tray, the frog's plan with the served drink's matrix, base and tray floor,
// and the served drink re-posed exactly as the page lands it. Like the page's
// select(), every serving starts from the dispenser's own transform: land()
// re-poses that node, and serving the next drink from there drifted each
// tray point ~4 cm farther into the cabinet (about 30 cm by the eighth).
function serve(f, key) {
  const served = f.machine.getObjectByName('DispensedDrink');
  served.userData.servingHome ??= { p: served.position.clone(), q: served.quaternion.clone(), s: served.scale.clone() };
  served.position.copy(served.userData.servingHome.p); served.quaternion.copy(served.userData.servingHome.q); served.scale.copy(served.userData.servingHome.s);
  served.clear();
  const beverage = f.machine.getObjectByName(`Drink_${key}`).clone(true);
  beverage.position.set(0, 0, 0); beverage.visible = true; served.add(beverage); prepareServedDrink(beverage);
  f.scene.updateMatrixWorld(true);
  const tray = wp(served), meshes = [];
  f.machine.traverseVisible(o => { if (o.isMesh) meshes.push(o); });
  const floor = new THREE.Raycaster(tray.clone().add(new THREE.Vector3(0, .05, 0)), new THREE.Vector3(0, -1, 0), 0, 3).intersectObjects(meshes, false)[0]?.point.y;
  const fitted = served.clone(true), grip = fitDrink(fitted, DRINKS[key], f.nodes.Box, f.nodes.Straw); fitted.updateMatrix();
  const info = { matrix: served.matrixWorld.clone(), bottom: new THREE.Box3().setFromObject(served).min.y, floor };
  return { served, tray, fitted, grip, info, floor,
    land(sequence) {
      served.parent.matrixWorld.clone().invert().multiply(sequence.servedMatrix).decompose(served.position, served.quaternion, served.scale);
      served.updateMatrixWorld(true);
    },
    hold() { const held = served.clone(true); held.userData.grip = fitDrink(held, DRINKS[key], f.nodes.Box, f.nodes.Straw); return held; },
  };
}
async function fixture({ phone = false, frogAsset = 'mascot-rigged' } = {}) {
  const [frog, cabinet] = await Promise.all([asset(frogAsset), asset('vending-machine')]);
  const nodes = {}; frog.scene.traverse(o => nodes[o.name] = o);
  const driver = createSkeletalFrog(nodes, frog.animations);
  const scene = new THREE.Scene(); scene.add(frog.scene, cabinet.scene);
  // The page's actual full-body layout: frog home and the cabinet farther right.
  const layout = FULL_BODY_LAYOUT[phone ? 'phone' : 'desktop'];
  driver.setHome(layout.frog);
  const machine = cabinet.scene.getObjectByName('VendingMachine');
  groundCabinet(machine, layout.cabinet);
  scene.updateMatrixWorld(true);
  function contact(key) {
    const node = machine.getObjectByName(`Selection_${key}`);
    node.updateWorldMatrix(true, true);
    const inverse = node.matrixWorld.clone().invert(), box = new THREE.Box3();
    node.traverse(o => { if (o.isMesh) box.union(new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(inverse.clone().multiply(o.matrixWorld))); });
    const point = box.getCenter(new THREE.Vector3()); point.z = box.max.z;
    return { point: node.localToWorld(point), normal: new THREE.Vector3(0, 0, 1).transformDirection(node.matrixWorld) };
  }
  return { scene, nodes, driver, machine, contact };
}
function assertLengths(f) {
  for (const c of [...Object.values(f.driver.arms), ...Object.values(f.driver.legs)]) {
    const scale = f.nodes.Mascot.scale.x;
    near(wp(c.upper).distanceTo(wp(c.lower)), c.lengthA * scale);
    near(wp(c.lower).distanceTo(wp(c.end)), c.lengthB * scale);
  }
}
test('Repaired derivative uses real skinning with one bone owner and protected lengths', async () => {
  const f = await fixture(); assert(f.driver); assert.equal(f.nodes.Hand.isSkinnedMesh, true);
  assert.equal(f.driver.bones.length, 22);
  for (const clip of ['WalkCycle', 'TurnLeft90', 'Press', 'Pickup', 'Discard', 'Sip']) {
    for (let t = 0; t < 1; t += .1) { f.driver.sample(clip, t); assertLengths(f); }
  }
});
// The arm-review derivative presses with its pose-space shapes on (the pressing hand's fingers straighten
// into a flat pad as it reaches the key): the same contact and no-penetration bounds hold for it.
for (const frogAsset of ['mascot-rigged', 'mascot-rigged-arm-review']) for (const phone of [false, true]) test(`Each actual cabinet key has fixed-length contact on ${phone ? 'phone' : 'desktop'}${frogAsset === 'mascot-rigged' ? '' : ` (${frogAsset})`}`, async t => {
  const f = await fixture({ phone, frogAsset });
  for (const key of Object.keys(DRINKS)) {
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, new THREE.Vector3());
    const press = f.driver.action.segments.find(s => s.type === 'press');
    // Peak contact of the retimed authored press (its 0.733 s event).
    sequence.update(press.offset + .733333 / f.driver.action.pressRate, target.point, target.normal); f.scene.updateMatrixWorld(true);
    assertLengths(f);
    f.nodes.Hand.skeleton.update();
    let min = Infinity; const point = new THREE.Vector3();
    for (const i of f.driver.rightVertices) {
      f.nodes.Hand.getVertexPosition(i, point).applyMatrix4(f.nodes.Hand.matrixWorld);
      min = Math.min(min, point.sub(target.point).dot(target.normal));
    }
    const pad = wp(f.nodes.PressContact), padDistance = pad.distanceTo(target.point);
    t.diagnostic(`${key}: ${sequence.duration.toFixed(2)}s, pad ${padDistance.toFixed(4)}, plane ${min.toFixed(4)}`);
    assert.ok(min > -.004, `${key}: palm/fingers penetrate key by ${min}`);
    assert.ok(padDistance < .015, `${key}: contact too far from key ${padDistance}`);
    // Retraction can cross the panel even when peak contact is correct.
    for (let frame = 0; frame <= Math.ceil(press.duration * 60); frame++) {
      sequence.update(press.offset + Math.min(press.duration, frame / 60), target.point, target.normal);
      f.scene.updateMatrixWorld(true); f.nodes.Hand.skeleton.update();
      for (const i of f.driver.rightVertices) {
        f.nodes.Hand.getVertexPosition(i, point).applyMatrix4(f.nodes.Hand.matrixWorld);
        const clearance = point.sub(target.point).dot(target.normal);
        assert(clearance > -.001, `${key} palm crosses key plane at ${frame / 60}s by ${clearance}`);
      }
    }
    sequence.finish();
  }
});
test('All authored drinks keep their spout/straw at the actual mouth with rigid arm lengths', async t => {
  const f = await fixture();
  for (const [key, profile] of Object.entries(DRINKS)) {
    const held = f.machine.getObjectByName(`Drink_${key}`).clone(true); held.position.set(0, 0, 0); held.visible = true;
    prepareServedDrink(held); held.userData.grip = fitDrink(held, profile, f.nodes.Box, f.nodes.Straw);
    f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
    f.driver.idle(0, 1, profile); f.scene.updateMatrixWorld(true); assertLengths(f);
    const g = held.userData.grip, straw = g.sipStyle === 'straw';
    const tip = held.localToWorld((straw ? g.strawTip : g.rim).clone());
    const mouth = wp(f.nodes[straw ? 'StrawMouth' : 'MouthContact']);
    const error = tip.distanceTo(mouth); t.diagnostic(`${key} mouth error ${error.toFixed(5)}`);
    assert.ok(error < .025, `${key}: contact ${error}`);
    held.removeFromParent(); f.driver.setDrink(null);
  }
});
test('Walk and turn transitions keep at least one foot on the physical floor', async t => {
  const f = await fixture(), target = f.contact('activity');
  const sequence = f.driver.makeSequence(target.point, target.normal, new THREE.Vector3());
  let lowest = Infinity, highestSupport = 0, worstAt = '', drift = 0, driftAt = '', plantedDrift = 0, plantedAt = '';
  for (const segment of f.driver.action.segments.filter(s => ['walk', 'turn'].includes(s.type))) {
    const previous = new Map();
    for (let time = 0; time <= segment.duration; time += 1 / 120) {
      sequence.update(segment.offset + time, target.point, target.normal); f.scene.updateMatrixWorld(true); assertLengths(f);
      let support = Infinity, stationaryContact = Infinity;
      for (const side of ['L', 'R']) for (const name of ['Heel', 'Sole', 'ToeTip']) {
        const marker = `${name}${side}`, p = wp(f.nodes[marker]), y = p.y; lowest = Math.min(lowest, y); support = Math.min(support, Math.abs(y));
        const before = previous.get(marker);
        if (before && Math.abs(before.y) < .006 && Math.abs(y) < .006 && !swinging(segment, side, time)) stationaryContact = Math.min(stationaryContact, Math.hypot(p.x - before.x, p.z - before.z));
        if (before && Math.abs(before.y) < .0015 && Math.abs(y) < .0015) {
          const move = Math.hypot(p.x - before.x, p.z - before.z);
          if (move > drift) { drift = move; driftAt = `${marker} ${segment.type} ${time.toFixed(4)} y ${y.toFixed(5)}/${before.y.toFixed(5)}`; }
        }
        previous.set(marker, p);
      }
      if (!airborne(segment, time) && support > highestSupport) { highestSupport = support; worstAt = `${segment.type} ${time.toFixed(3)}`; }
      if (Number.isFinite(stationaryContact) && stationaryContact > plantedDrift) { plantedDrift = stationaryContact; plantedAt = `${segment.type} ${time.toFixed(4)} offset ${segment.offset.toFixed(4)}`; }
    }
  }
  t.diagnostic(`floor minimum ${lowest}, maximum support gap ${highestSupport} at ${worstAt}, contact drift/frame ${drift} ${driftAt}`);
  assert.ok(lowest > -.012, `foot penetrates floor: ${lowest}`);
  assert.ok(highestSupport < .025, `both feet float outside a run's flight: ${highestSupport} at ${worstAt}`);
  assertRunFlights(f, f.driver.action.segments, 'activity');
  // A toe that is lifting can legitimately move while still close to Y=0.
  // The support assertion below checks that the other foot remains planted.
  t.diagnostic(`Maximum support-foot XZ speed ${plantedDrift * 120} at ${plantedAt}`);
  const normalizedSpeed = plantedDrift * 120 / (f.nodes.Mascot.scale.x * 1.30 / .9);
  assert.ok(normalizedSpeed < .015, `support foot slides at ${normalizedSpeed} authored units/s`);
  for (const segment of f.driver.action.segments.slice(1)) {
    sequence.update(segment.offset - .00001, target.point, target.normal);
    const before = f.driver.bones.map(wp);
    sequence.update(segment.offset + .00001, target.point, target.normal);
    f.driver.bones.forEach((bone, i) => assert.ok(wp(bone).distanceTo(before[i]) < .004,
      `${segment.type} boundary jumps ${bone.name} ${wp(bone).distanceTo(before[i])}`));
  }
});
for (const phone of [false, true]) test(`Stitched approach/return retains support and continuous joints on ${phone ? 'phone' : 'desktop'}`, async t => {
  const f = await fixture({ phone }), tray = wp(f.machine.getObjectByName('DispensedDrink'));
  for (const key of ['timeline', 'activity']) {
    const drink = f.machine.getObjectByName(`Drink_${key}`).clone(true); drink.position.set(0, 0, 0); drink.visible = true;
    prepareServedDrink(drink); drink.userData.grip = fitDrink(drink, DRINKS[key], f.nodes.Box, f.nodes.Straw); drink.updateMatrix();
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, tray, drink.matrix, drink.userData.grip.bodyRadius * drink.scale.x);
    const segments = f.driver.action.segments;
    // Matthew asked for a shorter wait: Press/Pickup are retimed as whole
    // authored clips (every event keeps its place), never truncated.
    const action = f.driver.action;
    near(segments.find(s => s.type === 'press').duration, PACE.press);
    near(segments.find(s => s.type === 'pickup').duration, PACE.pickup);
    near(PACE.press * action.pressRate, 1.6, 1e-9); near(PACE.pickup * action.pickupRate, 1.6, 1e-9);
    assert.ok(PACE.press >= .85 && PACE.pickup >= 1, 'The press and catch stay readable');
    assert.ok(sequence.duration < (phone ? 5.8 : 6.8), `The route stays materially shorter than the old 9-10 s wait: ${sequence.duration}`);
    let maxSupportSpeed = 0, minimum = Infinity, maxSupportGap = 0;
    for (const segment of segments.filter(s => ['turn', 'walk', 'step'].includes(s.type))) {
      const previous = new Map();
      for (let time = 0; time <= segment.duration; time += 1 / 120) {
        sequence.update(segment.offset + time, target.point, target.normal); assertLengths(f);
        let movement = Infinity, gap = Infinity;
        for (const side of ['L', 'R']) for (const prefix of ['Heel', 'Sole', 'ToeTip']) {
          const name = prefix + side, current = wp(f.nodes[name]), old = previous.get(name);
          minimum = Math.min(minimum, current.y); gap = Math.min(gap, Math.abs(current.y));
          if (old && Math.abs(old.y) < .006 && Math.abs(current.y) < .006 && !swinging(segment, side, time)) movement = Math.min(movement, Math.hypot(current.x - old.x, current.z - old.z) * 120);
          previous.set(name, current);
        }
        if (!airborne(segment, time)) maxSupportGap = Math.max(maxSupportGap, gap);
        if (Number.isFinite(movement)) maxSupportSpeed = Math.max(maxSupportSpeed, movement);
      }
    }
    assert.ok(minimum > -.002 && maxSupportGap < .002, `ground support outside a run's flight: ${minimum}/${maxSupportGap}`);
    assertRunFlights(f, segments, key);
    const normalized = maxSupportSpeed / (f.nodes.Mascot.scale.x * 1.30 / .9);
    assert.ok(normalized < .015, `planted contact slides at ${normalized}`);
    for (const segment of segments.slice(1)) {
      const afterCatch = segment.offset > segments.find(s => s.type === 'pickup').offset + .733333;
      if (afterCatch && !drink.parent) { f.nodes.DrinkRig.add(drink); f.driver.setDrink(drink); }
      if (!afterCatch && drink.parent) { drink.removeFromParent(); f.driver.setDrink(null); }
      sequence.update(segment.offset - .00001, target.point, target.normal); const before = f.driver.bones.map(wp);
      sequence.update(segment.offset + .00001, target.point, target.normal);
      f.driver.bones.forEach((bone, i) => assert.ok(wp(bone).distanceTo(before[i]) < .004, `${segment.type} ${bone.name} jumps at transition ${wp(bone).distanceTo(before[i])}`));
    }
    t.diagnostic(`${key}: duration ${sequence.duration.toFixed(3)}s, normalized contact speed ${normalized.toFixed(6)}`);
    sequence.finish(); drink.removeFromParent(); f.driver.setDrink(null);
  }
});
test('Original alpha masks are restored without recoloring or changing source geometry', async () => {
  const [original, current] = await Promise.all([asset('mascot'), asset('mascot-rigged')]);
  const nodes = {}; current.scene.traverse(o => nodes[o.name] = o);
  const before = new Map(['Head', 'Hand'].map(name => [name, nodes[name].geometry]));
  restoreFrogBlushMasks(nodes);
  for (const name of ['Head', 'Hand']) {
    const source = original.scene.getObjectByName(name).geometry.attributes.color;
    const next = nodes[name].geometry.attributes.color, rgb = before.get(name).attributes.color;
    assert.equal(next.itemSize, 4); assert.equal(rgb.itemSize, 3);
    const sourceHistogram = new Uint32Array(256), nextHistogram = new Uint32Array(256);
    for (let i = 0; i < next.count; i++) {
      for (let j = 0; j < 3; j++) near(next.getComponent(i, j), rgb.getComponent(i, j), 1e-8);
      sourceHistogram[Math.round(source.getW(i) * 255)]++;
      nextHistogram[Math.round(next.getW(i) * 255)]++;
    }
    assert.deepEqual(nextHistogram, sourceHistogram, `${name} preserves the original complete alpha distribution`);
    assert(nextHistogram[0] > next.count * .5, 'Most skin is excluded from blush');
  }
});
// The catch is in view now (three-quarter stance), so the served drink must
// already be the drink the hands will hold: on the hand-off frame the held
// drink equals the served drink in position, heading and size, standing on
// the tray floor inside the tray. Before, it snapped 180 degrees and changed
// size by up to 25 % behind the frog's back.
for (const phone of [false, true]) test(`The visible catch takes the served drink from the tray floor without a snap on ${phone ? 'phone' : 'desktop'}`, async t => {
  const f = await fixture({ phone });
  for (const key of Object.keys(DRINKS)) {
    const s = serve(f, key), contact = f.contact(key);
    const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
    assert.ok(sequence.servedMatrix, 'The plan lands the served drink');
    s.land(sequence);
    // Upright, standing on the tray floor, near the cabinet's tray point.
    const box = new THREE.Box3().setFromObject(s.served), base = new THREE.Vector3().setFromMatrixPosition(s.served.matrixWorld);
    near(box.min.y, s.floor, .004);
    assert.ok(Math.hypot(base.x - s.tray.x, base.z - s.tray.z) < .07 * f.machine.scale.x, `${key}: served drink left the tray`);
    assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(s.served.getWorldQuaternion(new THREE.Quaternion())).y > .9999, `${key}: served drink is not upright`);
    const { catchAt } = f.driver.action;
    assert.equal(sequence.update(catchAt - .02, contact.point, contact.normal).flight, 0, 'Drink stays in the tray until hand contact');
    assert.equal(sequence.update(catchAt + 1e-6, contact.point, contact.normal).flight, 1);
    f.scene.updateMatrixWorld(true); assertLengths(f);
    const handBefore = wp(f.nodes.HandL), handRBefore = wp(f.nodes.HandR), socketBefore = wp(f.nodes.DrinkRig);
    const held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held); f.scene.updateMatrixWorld(true);
    const a = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }, b = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
    s.served.matrixWorld.decompose(a.p, a.q, a.s); held.matrixWorld.decompose(b.p, b.q, b.s);
    t.diagnostic(`${key}: catch pop ${a.p.distanceTo(b.p).toFixed(5)} / ${THREE.MathUtils.radToDeg(a.q.angleTo(b.q)).toFixed(3)} deg / scale ${(b.s.x / a.s.x).toFixed(4)}; shortfall ${f.driver.action.shortfall.toFixed(4)}`);
    assert.ok(a.p.distanceTo(b.p) < .002, `${key}: drink jumps ${a.p.distanceTo(b.p)} at the catch`);
    assert.ok(a.q.angleTo(b.q) < THREE.MathUtils.degToRad(.5), `${key}: drink turns ${THREE.MathUtils.radToDeg(a.q.angleTo(b.q))} deg at the catch`);
    near(b.s.x / a.s.x, 1, .002);
    assert.ok(f.driver.action.shortfall < .002, `${key}: a hand falls ${f.driver.action.shortfall} short of the grip`);
    // setDrink keeps the pickup's elbows: no hand or elbow jump at attachment.
    assert.ok(wp(f.nodes.HandL).distanceTo(handBefore) < .001 && wp(f.nodes.HandR).distanceTo(handRBefore) < .001, 'Grip closes before catch, without a hand jump at attachment');
    assert.ok(wp(f.nodes.DrinkRig).distanceTo(socketBefore) < .001, 'Attachment preserves the actual socket transform');
    sequence.finish(); held.removeFromParent(); f.driver.setDrink(null);
  }
});

// The torso must keep moving with the gait for every stride, not freeze after
// the first steps. The run counter-rotates the shoulders against the hips at
// each touchdown (alternate sides on alternate touchdowns); a walk keeps the
// authored torso cycle (equal a cycle apart, different half a cycle apart).
test('The torso keeps its gait cadence through every stride of the run and the walks', async t => {
  const f = await fixture(), tray = wp(f.machine.getObjectByName('DispensedDrink')), key = 'projects';
  const drink = f.machine.getObjectByName(`Drink_${key}`).clone(true); drink.position.set(0, 0, 0);
  prepareServedDrink(drink); drink.userData.grip = fitDrink(drink, DRINKS[key], f.nodes.Box, f.nodes.Straw); drink.updateMatrix();
  const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, tray, drink.matrix, drink.userData.grip.bodyRadius * drink.scale.x);
  const segments = f.driver.action.segments;
  // Signed turn (degrees) of the shoulder line about the vertical, relative to the body's heading.
  const twist = () => {
    f.scene.updateMatrixWorld(true);
    const line = wp(f.nodes.UpperArmL).sub(wp(f.nodes.UpperArmR)).setY(0), left = new THREE.Vector3(1, 0, 0).applyQuaternion(f.nodes.Mascot.quaternion).setY(0);
    return THREE.MathUtils.radToDeg(Math.atan2(left.x * line.z - left.z * line.x, left.x * line.x + left.z * line.z));
  };
  const run = segments.find(s => s.gait === 'run');
  // Touchdowns while the body still travels: with a turning start's open step
  // the braking print lands just as the body comes to rest, where no stride
  // remains to counter-rotate against (the closing print lands after it).
  const travelling = run.landings.slice(0, -1).filter(({ time }) => time < run.travelTime - .02);
  const values = travelling.map(({ time }) => { sequence.update(run.offset + time, target.point, target.normal); return twist(); });
  t.diagnostic(`run touchdown twists: ${values.map(v => v.toFixed(2)).join(' ')} deg (${travelling.length} of ${run.landings.length} touchdowns while travelling)`);
  assert(values.length >= 3, 'The run has several touchdowns while travelling');
  for (let k = 0; k + 1 < values.length; k++) {
    assert(values[k] * values[k + 1] < 0 && Math.abs(values[k] - values[k + 1]) > 2, `run: the shoulders counter-rotate to alternate sides at touchdowns ${k} and ${k + 1} (${values[k].toFixed(2)} / ${values[k + 1].toFixed(2)})`);
  }
  // Once the body has stopped, the shoulders settle square to the hips.
  sequence.update(run.offset + run.duration, target.point, target.normal);
  assert(Math.abs(twist()) < .5, `run: the shoulders settle square at the stop (${twist().toFixed(2)} deg)`);
  const walk = segments.filter(s => s.gait === 'walk' && s.distance > .3).sort((a, b) => b.steps - a.steps)[0];
  assert(walk && walk.steps >= 4, 'The reposition to the tray walks several steps');
  const period = walk.duration * 2 / walk.steps, chestAt = cycle => { sequence.update(walk.offset + period * cycle, target.point, target.normal); return f.nodes.Chest.quaternion.clone().normalize(); };
  // Inside the walk's constant-speed part, a cycle apart repeats and half a cycle apart differs.
  const from = .2 / period, first = chestAt(from + .1), repeated = chestAt(from + 1.1), opposite = chestAt(from + .6);
  t.diagnostic(`walk: ${walk.steps} steps, repeat ${THREE.MathUtils.radToDeg(first.angleTo(repeated)).toFixed(4)} deg, half-cycle ${THREE.MathUtils.radToDeg(first.angleTo(opposite)).toFixed(3)} deg`);
  assert(first.angleTo(repeated) < 1e-4, 'Subsequent steps preserve the authored torso cycle');
  assert(first.angleTo(opposite) > .01, 'The torso keeps moving after the first steps');
  sequence.finish();
});

for (const phone of [false, true]) test(`Every route limits angular steps and remains deterministic after missed frames on ${phone ? 'phone' : 'desktop'}`, async t => {
  const f = await fixture({ phone }), tray = wp(f.machine.getObjectByName('DispensedDrink'));
  let peakAngle = 0, peakBoundary = 0, worst = '';
  for (const key of Object.keys(DRINKS)) {
    const drink = f.machine.getObjectByName(`Drink_${key}`).clone(true); drink.position.set(0, 0, 0);
    prepareServedDrink(drink); drink.userData.grip = fitDrink(drink, DRINKS[key], f.nodes.Box, f.nodes.Straw); drink.updateMatrix();
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, tray, drink.matrix, drink.userData.grip.bodyRadius * drink.scale.x);
    const segments = f.driver.action.segments, catchTime = segments.find(s => s.type === 'pickup').offset + .733333;
    const snapshot = () => f.driver.bones.map(b => ({ p: wp(b), q: b.getWorldQuaternion(new THREE.Quaternion()).normalize() }));
    const update = time => {
      sequence.update(time, target.point, target.normal);
      if (time >= catchTime && !drink.parent) { f.nodes.DrinkRig.add(drink); f.driver.setDrink(drink); }
      assertLengths(f);
    };
    const sparseTimes = [], denseTimes = [], reference = new Map();
    let slowTime = 0, slowFrame = 0;
    while (slowTime < sequence.duration) {
      slowTime = Math.min(sequence.duration, slowTime + [1 / 30, 1 / 15, .15, 1 / 24][slowFrame++ % 4]);
      sparseTimes.push(slowTime);
    }
    for (let time = 0; time < sequence.duration; time += 1 / 120) denseTimes.push(time);
    const sparseSet = new Set(sparseTimes);
    let previous;
    for (const time of [...new Set([...denseTimes, ...sparseTimes])].sort((a, b) => a - b)) {
      update(time); const current = snapshot();
      if (sparseSet.has(time)) reference.set(time, current);
      if (previous) current.forEach((bone, i) => {
        const angle = bone.q.angleTo(previous[i].q);
        if (angle > peakAngle) { peakAngle = angle; worst = `${key} ${f.driver.bones[i].name} ${time.toFixed(3)}s`; }
        assert(angle < THREE.MathUtils.degToRad(6.2), `${key} ${f.driver.bones[i].name} rotates abruptly by ${THREE.MathUtils.radToDeg(angle)} degrees`);
      });
      previous = current;
    }
    for (const segment of segments.slice(1)) {
      // Preserve drink ownership for the boundary being measured.
      if (segment.offset < catchTime && drink.parent) { drink.removeFromParent(); f.driver.setDrink(null); }
      update(segment.offset - .00001); const before = snapshot();
      update(segment.offset + .00001); snapshot().forEach((bone, i) => {
        const angle = bone.q.angleTo(before[i].q); peakBoundary = Math.max(peakBoundary, angle);
        assert(angle < .005, `${segment.type} rotates ${f.driver.bones[i].name} at its boundary`);
      });
    }
    // Compare a slow, hitching timeline against the dense reference at those
    // exact timestamps. Repeating one timestamp alone only proves idempotence.
    drink.removeFromParent(); f.driver.setDrink(null);
    for (const time of sparseTimes) {
      update(time); const dense = reference.get(time);
      snapshot().forEach((bone, i) => {
        assert(bone.p.distanceTo(dense[i].p) < 1e-5 && bone.q.angleTo(dense[i].q) < 1e-4, `${key} ${time.toFixed(4)} ${f.driver.bones[i].name} depends on history p=${bone.p.distanceTo(dense[i].p)} q=${bone.q.angleTo(dense[i].q)}`);
      });
      const support = Math.min(...['HeelL', 'HeelR', 'ToeTipL', 'ToeTipR'].map(name => Math.abs(wp(f.nodes[name]).y)));
      if (!plannedFlight(segments, time)) assert(support < .002, `${key} loses grounded support after a slow frame`);
    }
    sequence.finish(); drink.removeFromParent(); f.driver.setDrink(null);
  }
  t.diagnostic(`All 8 routes: peak angle ${THREE.MathUtils.radToDeg(peakAngle).toFixed(3)} deg/frame at ${worst}; boundary ${peakBoundary.toFixed(6)} rad`);
});

// Matthew: after the old drink is thrown the arms lower to the sides, the frog
// walks empty-handed, raises only the pressing hand to the key, catches the new
// drink and only then holds again. Wrists are compared in the frog's own frame
// with the authored carton-hold wrists (the rest pose) and the relaxed targets.
// Mascot-local coordinates are the unscaled glTF rest frame of the contract.
const wristsLocal = f => ['L', 'R'].map(side => f.nodes.Mascot.worldToLocal(wp(f.nodes[`Hand${side}`])));
for (const phone of [false, true]) test(`Empty hands walk, press and reach relaxed until the actual catch on ${phone ? 'phone' : 'desktop'}`, async t => {
  const f = await fixture({ phone }), tray = wp(f.machine.getObjectByName('DispensedDrink'));
  const joints = f.driver.contract.skeleton.joints;
  const hold = ['L', 'R'].map(side => new THREE.Vector3().fromArray(joints[`Hand.${side}`].head));
  for (const key of ['timeline', 'activity']) {
    const drink = f.machine.getObjectByName(`Drink_${key}`).clone(true); drink.position.set(0, 0, 0);
    prepareServedDrink(drink); drink.userData.grip = fitDrink(drink, DRINKS[key], f.nodes.Box, f.nodes.Straw); drink.updateMatrix();
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, tray, drink.matrix, drink.userData.grip.bodyRadius * drink.scale.x);
    const { segments, catchAt } = f.driver.action, press = segments.find(s => s.type === 'press');
    let nearestHold = Infinity, leftDuringPress = Infinity;
    for (let time = 0; time < catchAt; time += 1 / 60) {
      sequence.update(time, target.point, target.normal); f.scene.updateMatrixWorld(true); assertLengths(f);
      const segment = segments.find(s => time < s.offset + s.duration);
      const wrists = wristsLocal(f);
      const distances = wrists.map((w, i) => w.distanceTo(hold[i]));
      if (['walk', 'settle'].includes(segment.type)) nearestHold = Math.min(nearestHold, ...distances);
      if (segment === press) leftDuringPress = Math.min(leftDuringPress, distances[0]);
    }
    t.diagnostic(`${key}: nearest empty-walk wrist to the carton hold ${nearestHold.toFixed(3)}, left wrist during press ${leftDuringPress.toFixed(3)}`);
    assert.ok(nearestHold > .6, `${key}: an empty-handed stage restored the invisible-drink hold (${nearestHold})`);
    assert.ok(leftDuringPress > .6, `${key}: the non-pressing arm left its relaxed pose during the press (${leftDuringPress})`);
    // After the catch the hands hold the new drink again on the way home.
    f.nodes.DrinkRig.add(drink); f.driver.setDrink(drink);
    const home = segments.at(-1);
    sequence.update(home.offset + home.duration * .5, target.point, target.normal); f.scene.updateMatrixWorld(true);
    const grip = new THREE.Vector3().setFromMatrixPosition(f.nodes.DrinkRig.matrixWorld.clone().multiply(drink.matrix));
    assert.ok(wp(f.nodes.HandL).distanceTo(grip) < .6 && wp(f.nodes.HandR).distanceTo(grip) < .6, `${key}: both hands carry the caught drink home`);
    sequence.finish(); drink.removeFromParent(); f.driver.setDrink(null);
  }
});

// Selection accelerates the authored clip; sample both real playback rates
// on a 120 Hz page clock so the speed-up cannot bypass the joint-step guard.
for (const rate of [1, PACE.discardRate]) test(`The throw lowers both arms to the sides; Back raises them smoothly into the returning carton hold (${rate}x playback)`, async t => {
  const f = await fixture(), joints = f.driver.contract.skeleton.joints;
  const hold = ['L', 'R'].map(side => new THREE.Vector3().fromArray(joints[`Hand.${side}`].head));
  const snapshot = () => f.driver.bones.map(b => b.getWorldQuaternion(new THREE.Quaternion()).normalize());
  let previous = null, peak = 0;
  for (let time = 0; time <= 1.2 + 1e-9; time += rate / 120) {
    f.driver.discard(time); f.scene.updateMatrixWorld(true); assertLengths(f);
    const current = snapshot();
    if (previous) current.forEach((q, i) => { peak = Math.max(peak, q.angleTo(previous[i])); });
    previous = current;
  }
  const lowered = wristsLocal(f).map((w, i) => w.distanceTo(hold[i]));
  assert.ok(lowered.every(d => d > .9), `after the throw both arms hang at the sides, not in the carton hold: ${lowered}`);
  f.driver.finishDiscard();
  for (let time = 0; time <= 1 + 1e-9; time += 1 / 120) {
    f.driver.idle(10 + time); f.scene.updateMatrixWorld(true); assertLengths(f);
    const current = snapshot();
    if (time > 0) current.forEach((q, i) => { peak = Math.max(peak, q.angleTo(previous[i])); });
    previous = current;
    if (time === 0) assert.ok(wristsLocal(f).every((w, i) => w.distanceTo(hold[i]) > .9), 'the carton returns to relaxed hands first');
  }
  const raised = wristsLocal(f).map((w, i) => w.distanceTo(hold[i]));
  t.diagnostic(`peak ${THREE.MathUtils.radToDeg(peak).toFixed(3)} deg/sample; held wrists ${raised.map(d => d.toFixed(4))}`);
  assert.ok(raised.every(d => d < .08), `the arms finish in the original carton hold: ${raised}`);
  assert.ok(peak < THREE.MathUtils.degToRad(6.2), 'the throw, lowering and raise stay smooth');
});

for (const phone of [false, true]) test(`The press stance stands beside the key so the hand reaches out past the head on ${phone ? 'phone' : 'desktop'}`, async () => {
  const f = await fixture({ phone });
  for (const key of Object.keys(DRINKS)) {
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, new THREE.Vector3());
    const press = f.driver.action.segments.find(s => s.type === 'press');
    sequence.update(press.offset + .733333 / f.driver.action.pressRate, target.point, target.normal); f.scene.updateMatrixWorld(true);
    // Along the panel (perpendicular to its normal), the key is more than the
    // head's half width to the frog's right: the head cannot hide the contact.
    const tangent = new THREE.Vector3(target.normal.z, 0, -target.normal.x).normalize();
    const lateral = target.point.clone().sub(wp(f.nodes.HeadBone)).dot(tangent);
    assert.ok(lateral > 1.15 * f.nodes.Mascot.scale.x, `${key}: key only ${lateral.toFixed(3)} beside the head centre`);
    sequence.finish();
  }
});

// Matthew asked for a deep look at the body. The old pickup dropped the hips
// straight down by up to 0.7 extra (knees folded to 6-24 degrees, ankles 6,
// shins hidden under the shorts) and gave the left hand ~100 degrees of wrist
// twist. The catch now squats near the authored depth while the shoulders
// reach forward, and the forearm shares the hand's twist, for every drink.
for (const phone of [false, true]) test(`The pickup keeps open knees and ankles and an untwisted wrist for every drink on ${phone ? 'phone' : 'desktop'}`, async t => {
  const f = await fixture({ phone }), deg = THREE.MathUtils.radToDeg, worst = { knee: 180, ankle: 180, wrist: 0 };
  const rel = side => f.nodes[`Forearm${side}`].getWorldQuaternion(new THREE.Quaternion()).invert().multiply(f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion()));
  f.scene.updateMatrixWorld(true);
  const rest = { L: rel('L'), R: rel('R') };
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome();
    const s = serve(f, key), contact = f.contact(key);
    const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
    s.land(sequence);
    const { segments, catchAt } = f.driver.action, pickup = segments.find(x => x.type === 'pickup');
    let held = null;
    for (let time = pickup.offset - .3; time <= pickup.offset + pickup.duration; time += 1 / 60) {
      sequence.update(time, contact.point, contact.normal);
      if (!held && time >= catchAt) { held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held); sequence.update(time, contact.point, contact.normal); }
      f.scene.updateMatrixWorld(true);
      for (const side of ['L', 'R']) {
        const hip = wp(f.nodes[`Thigh${side}`]), knee = wp(f.nodes[`Shin${side}`]), ankle = wp(f.nodes[`Foot${side}`]), toe = wp(f.nodes[`Toes${side}`]);
        worst.knee = Math.min(worst.knee, deg(hip.clone().sub(knee).angleTo(ankle.clone().sub(knee))));
        worst.ankle = Math.min(worst.ankle, deg(knee.clone().sub(ankle).angleTo(toe.clone().sub(ankle))));
        const delta = rest[side].clone().invert().multiply(rel(side)), twist = new THREE.Quaternion(0, delta.y, 0, delta.w).normalize();
        worst.wrist = Math.max(worst.wrist, deg(2 * Math.atan2(Math.abs(twist.y), Math.abs(twist.w))));
      }
    }
    assert(f.driver.action.shortfall < .002, `${key}: both hands reach the drink`);
    sequence.finish(); held?.removeFromParent(); f.driver.setDrink(null);
  }
  t.diagnostic(`worst knee ${worst.knee.toFixed(1)}, ankle ${worst.ankle.toFixed(1)}, wrist twist ${worst.wrist.toFixed(1)} deg`);
  assert(worst.knee >= 45, `knees stay open (${worst.knee})`);
  assert(worst.ankle >= 24, `ankles stay open (${worst.ankle})`);
  assert(worst.wrist <= 40, `wrists stay untwisted (${worst.wrist})`);
});

// Skinned triangle pairs (segment/triangle intersections) between two
// triangle lists, counting only B triangles near A (spatial grid). A grid of
// all of B built once (crossingCounter) may be passed in.
function trianglePairs(A, B, prebuilt = null, prebuiltCells = null) {
  const box = new THREE.Box3(); A.forEach(t => box.union(t.box));
  const near = prebuilt ? B : B.filter(t => t.box.intersectsBox(box)), CELL = .06, grid = prebuilt || new Map(), key = (x, y, z) => `${x},${y},${z}`;
  const cells = prebuiltCells || ((b, f) => { for (let x = Math.floor(b.min.x / CELL); x <= Math.floor(b.max.x / CELL); x++) for (let y = Math.floor(b.min.y / CELL); y <= Math.floor(b.max.y / CELL); y++) for (let z = Math.floor(b.min.z / CELL); z <= Math.floor(b.max.z / CELL); z++) f(key(x, y, z)); });
  if (!prebuilt) near.forEach((t, id) => cells(t.box, k => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id); }));
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3();
  const hit = (p0, p1, a, b, c) => {
    d.subVectors(p1, p0); const len = d.length(); if (len < 1e-10) return false; d.divideScalar(len);
    e1.subVectors(b, a); e2.subVectors(c, a); p.crossVectors(d, e2); const det = e1.dot(p); if (Math.abs(det) < 1e-12) return false;
    s.subVectors(p0, a); const u = s.dot(p) / det; if (u < 0 || u > 1) return false;
    q.crossVectors(s, e1); const v = d.dot(q) / det; if (v < 0 || u + v > 1) return false; const t = e2.dot(q) / det; return t >= 0 && t <= len;
  };
  let pairs = 0;
  for (const t of A) {
    const seen = new Set();
    cells(t.box, k => { for (const id of grid.get(k) || []) {
      if (seen.has(id)) continue; seen.add(id); const u = near[id]; if (!u.box.intersectsBox(t.box)) continue;
      const P = [t.a, t.b, t.c], R = [u.a, u.b, u.c];
      for (let i = 0; i < 3; i++) if (hit(P[i], P[(i + 1) % 3], u.a, u.b, u.c) || hit(R[i], R[(i + 1) % 3], t.a, t.b, t.c)) { pairs++; break; }
    } });
  }
  return pairs;
}
function skinnedTriangles(mesh, keep = null) {
  mesh.updateWorldMatrix(true, false); if (mesh.isSkinnedMesh) mesh.skeleton.update();
  const g = mesh.geometry, index = g.index.array, cache = new Map(), out = [];
  const at = i => { let v = cache.get(i); if (!v) { v = mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld); cache.set(i, v); } return v; };
  for (let k = 0; k < index.length; k += 3) {
    if (keep && !keep[index[k]]) continue;
    const a = at(index[k]), b = at(index[k + 1]), c = at(index[k + 2]);
    out.push({ a, b, c, box: new THREE.Box3().setFromPoints([a, b, c]) });
  }
  return out;
}
const dominantBones = mesh => {
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  return Array.from({ length: g.attributes.position.count }, (_, i) => { let best = -1, name = ''; for (let j = 0; j < 4; j++) if (sw.getComponent(i, j) > best) { best = sw.getComponent(i, j); name = mesh.skeleton.bones[si.getComponent(i, j)]?.name || ''; } return name; });
};

// The head is a dome whose underside starts at shoulder height, so a straight
// reach to the top row pushed the right sleeve into it (up to 164 new skinned
// triangle pairs, confirmed by Blender BVH). The body now leans away from the
// reaching arm for keys well above the shoulder: no press, on any key, may
// push a sleeve or the arm into the head, lips or visor beyond the bind pose.
for (const frogAsset of ['mascot-rigged', 'mascot-rigged-arm-review']) for (const phone of [false, true]) test(`No press pushes a sleeve or arm into the head or visor on ${phone ? 'phone' : 'desktop'}${frogAsset === 'mascot-rigged' ? '' : ` (${frogAsset})`}`, async t => {
  const f = await fixture({ phone, frogAsset });
  const sleeveSide = dominantBones(f.nodes.Sleeves), armSide = dominantBones(f.nodes.Hand);
  const keepSleeveR = sleeveSide.map(n => /R$/.test(n)), keepSleeveL = sleeveSide.map(n => /L$/.test(n)), keepArmR = armSide.map(n => /^(UpperArm|Forearm|Hand)R$/.test(n)), keepArmL = armSide.map(n => /^(UpperArm|Forearm|Hand)L$/.test(n));
  const head = () => ['Head', 'Lips', 'VisorFrame', 'VisorLenses'].flatMap(name => skinnedTriangles(f.nodes[name]));
  const measure = () => { f.scene.updateMatrixWorld(true); const h = head(); return [trianglePairs(skinnedTriangles(f.nodes.Sleeves, keepSleeveR), h), trianglePairs(skinnedTriangles(f.nodes.Sleeves, keepSleeveL), h), trianglePairs(skinnedTriangles(f.nodes.Hand, keepArmR), h)]; };
  // The idle (left) arm against the jacket: it must hang plumb while the body leans.
  const idleArm = () => trianglePairs([...skinnedTriangles(f.nodes.Hand, keepArmL), ...skinnedTriangles(f.nodes.Sleeves, keepSleeveL)], skinnedTriangles(f.nodes.Base));
  f.driver.rehome(); const bind = measure();
  let worst = [0, 0, 0], where = '';
  const topRow = Math.max(...Object.keys(DRINKS).map(key => f.contact(key).point.y)), idle = { lean: 0, upright: 0 };
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome();
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, new THREE.Vector3());
    const press = f.driver.action.segments.find(s => s.type === 'press'), leaning = target.point.y > topRow - .05;
    // The reach, contact and early retraction (authored clip 0.40-1.30 s).
    for (let clip = .40; clip <= 1.30 + 1e-9; clip += .10) {
      sequence.update(press.offset + clip / f.driver.action.pressRate, target.point, target.normal);
      const m = measure().map((v, i) => v - bind[i]);
      if (Math.max(...m) > Math.max(...worst)) { worst = m; where = `${key} clip ${clip.toFixed(2)}`; }
      const arm = idleArm(); if (leaning) idle.lean = Math.max(idle.lean, arm); else idle.upright = Math.max(idle.upright, arm);
    }
    sequence.finish();
  }
  t.diagnostic(`bind pairs (sleeve R/L, arm R) ${bind.join('/')}; worst new ${worst.join('/')} ${where}; idle arm vs jacket: leaning ${idle.lean}, upright ${idle.upright}`);
  assert.deepEqual(worst.map(v => Math.max(0, v)), [0, 0, 0], `a press pushes into the head group (${worst.join('/')} at ${where})`);
  assert(idle.lean <= idle.upright + 10, `the idle arm sinks into the jacket while the body leans (${idle.lean} vs ${idle.upright} upright)`);
});

// A turning start led by the outside foot (for the braking print's parity)
// landed that crossover in front of the planted foot's toes, and the next
// swing scissored through the other leg (feet 0.10 apart, up to 1,991 new
// skinned leg pairs). Turning starts now lead with the inside foot (a short
// open step) and the feet keep apart through every run.
for (const phone of [false, true]) test(`Running starts lead with the inside foot and the feet never cross on ${phone ? 'phone' : 'desktop'}`, async t => {
  const f = await fixture({ phone }), scale = f.nodes.Mascot.scale.x;
  let closest = Infinity, where = '';
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome();
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, new THREE.Vector3());
    const run = f.driver.action.segments.find(s => s.gait === 'run');
    const direction = run.end.clone().sub(run.start), turnIn = Math.atan2(Math.sin(Math.atan2(direction.x, direction.z) - run.yaw), Math.cos(Math.atan2(direction.x, direction.z) - run.yaw));
    if (Math.abs(turnIn) > THREE.MathUtils.degToRad(25)) assert.equal(run.footsteps[0].side, turnIn > 0 ? 'L' : 'R', `${key}: a turning start leads with the inside foot`);
    for (let t = 0; t <= run.duration + 1e-9; t += 1 / 120) {
      sequence.update(run.offset + t, target.point, target.normal); f.scene.updateMatrixWorld(true);
      for (const a of ['Heel', 'Sole', 'ToeTip', 'Foot']) for (const b of ['Heel', 'Sole', 'ToeTip', 'Foot']) {
        const pa = wp(f.nodes[`${a}L`]), pb = wp(f.nodes[`${b}R`]), gap = Math.hypot(pa.x - pb.x, pa.z - pb.z) / scale;
        if (gap < closest) { closest = gap; where = `${key} t ${t.toFixed(3)} ${a}L-${b}R`; }
      }
    }
    sequence.finish();
  }
  t.diagnostic(`closest feet ${closest.toFixed(3)} (${where})`);
  assert(closest >= .115, `the feet stay apart while running (${closest.toFixed(3)} at ${where})`);
});

// A skinned mesh's posed vertices (world) and its triangles over them.
function skinnedPoints(mesh) {
  mesh.updateWorldMatrix(true, false); mesh.skeleton.update();
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
}
function trianglesOver(mesh, points) {
  const index = mesh.geometry.index.array, out = [];
  for (let k = 0; k < index.length; k += 3) { const a = points[index[k]], b = points[index[k + 1]], c = points[index[k + 2]]; out.push({ a, b, c, box: new THREE.Box3().setFromPoints([a, b, c]) }); }
  return out;
}
// Crossing triangle pairs against a static triangle set, gridded once.
function crossingCounter(B) {
  const CELL = .06, grid = new Map(), all = new THREE.Box3(), key = (x, y, z) => `${x},${y},${z}`;
  const cells = (b, f) => { for (let x = Math.floor(b.min.x / CELL); x <= Math.floor(b.max.x / CELL); x++) for (let y = Math.floor(b.min.y / CELL); y <= Math.floor(b.max.y / CELL); y++) for (let z = Math.floor(b.min.z / CELL); z <= Math.floor(b.max.z / CELL); z++) f(key(x, y, z)); };
  B.forEach((t, id) => { all.union(t.box); cells(t.box, k => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id); }); });
  return A => trianglePairs(A.filter(t => t.box.intersectsBox(all)), B, grid, cells);
}
// Whether points are inside a closed triangle shell: the parity of the shell's
// crossings above each point (vertical ray), on an x/z grid of the triangles.
function insideShell(tris) {
  const CELL = .05, grid = new Map(), box = new THREE.Box3();
  tris.forEach((t, id) => {
    box.union(t.box);
    for (let x = Math.floor(t.box.min.x / CELL); x <= Math.floor(t.box.max.x / CELL); x++) for (let z = Math.floor(t.box.min.z / CELL); z <= Math.floor(t.box.max.z / CELL); z++) {
      const k = `${x},${z}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id);
    }
  });
  return p => {
    if (!box.containsPoint(p)) return false;
    let crossings = 0;
    for (const id of grid.get(`${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`) || []) {
      const { a, b, c, box: tb } = tris[id]; if (tb.max.y < p.y) continue;
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (Math.abs(d) < 1e-14) continue;
      const l1 = ((b.z - c.z) * (p.x - c.x) + (c.x - b.x) * (p.z - c.z)) / d, l2 = ((c.z - a.z) * (p.x - c.x) + (a.x - c.x) * (p.z - c.z)) / d, l3 = 1 - l1 - l2;
      if (l1 >= 0 && l2 >= 0 && l3 >= 0 && l1 * a.y + l2 * b.y + l3 * c.y > p.y) crossings++;
    }
    return crossings % 2 === 1;
  };
}
// Matthew held two body defects after the run/body pass. The first: on the
// tray approach the elbow pole followed the cabinet normal, which in the
// diagonal stance pulled the elbows back and inward, so the forearms passed
// through the bell-shaped jacket (up to 1,855 skinned arm vertices, 42 cm
// deep, for every drink). The wrists now go round the jacket and the elbows
// point out; at the 30 degree stance that natural elbow dragged the
// cabinet-side forearm across the dispense opening's corner, so the stance now
// turns 24 degrees. Exact posed skin through the end of the tray walk, the
// reach, catch and lift, for every drink as the page serves it: arm vertices
// inside the jacket's closed shell, and arm/hand/sleeve triangles crossing the
// cabinet. The walk's relaxed swing grazes the jacket's side by up to ~2 cm
// before the reach starts (unchanged since the baseline review); from the
// moment the hands reach for the tray nothing may enter it.
for (const frogAsset of ['mascot-rigged', 'mascot-rigged-arm-review']) for (const phone of [false, true]) test(`The arms reach the tray round the jacket and clear the cabinet for every drink on ${phone ? 'phone' : 'desktop'}${frogAsset === 'mascot-rigged' ? '' : ` (${frogAsset})`}`, async t => {
  const f = await fixture({ phone, frogAsset }), armBones = dominantBones(f.nodes.Hand);
  const armVertices = armBones.flatMap((name, i) => /^(UpperArm|Forearm|Hand)[LR]$/.test(name) ? [i] : []);
  f.scene.updateMatrixWorld(true);
  const tray = wp(f.machine.getObjectByName('DispensedDrink')), cabinet = [];
  f.machine.traverseVisible(o => {
    if (!o.isMesh || /Shadow|DisplayGlass/.test(o.name)) return;
    const pos = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : pos.count;
    for (let k = 0; k < n; k += 3) {
      const [a, b, c] = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(pos, index ? index.getX(k + j) : k + j).applyMatrix4(o.matrixWorld));
      const box = new THREE.Box3().setFromPoints([a, b, c]);
      if (box.distanceToPoint(tray) < 2.2) cabinet.push({ a, b, c, box });
    }
  });
  const crossings = crossingCounter(cabinet), worst = { lead: 0, reach: 0, cabinet: 0, leadAt: '', reachAt: '', cabinetAt: '' };
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome();
    const s = serve(f, key), contact = f.contact(key);
    const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
    s.land(sequence);
    const { segments, catchAt } = f.driver.action, pickup = segments.find(x => x.type === 'pickup');
    let held = null;
    for (let time = pickup.offset - .3; time <= pickup.offset + pickup.duration + 1e-9; time += 1 / 20) {
      sequence.update(time, contact.point, contact.normal);
      if (!held && time >= catchAt) { held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held); sequence.update(time, contact.point, contact.normal); }
      f.scene.updateMatrixWorld(true);
      const inside = insideShell(skinnedTriangles(f.nodes.Base)), hand = skinnedPoints(f.nodes.Hand), where = `${key} pickup t ${(time - pickup.offset).toFixed(2)}`;
      let count = 0;
      for (const i of armVertices) if (inside(hand[i])) count++;
      const phase = time < pickup.offset ? 'lead' : 'reach';
      if (count > worst[phase]) { worst[phase] = count; worst[`${phase}At`] = where; }
      const pairs = crossings([...trianglesOver(f.nodes.Hand, hand), ...skinnedTriangles(f.nodes.Sleeves)]);
      if (pairs > worst.cabinet) { worst.cabinet = pairs; worst.cabinetAt = where; }
    }
    sequence.finish(); held?.removeFromParent(); f.driver.setDrink(null);
  }
  t.diagnostic(`arm vertices inside the jacket: end of the tray walk ${worst.lead} ${worst.leadAt}, reach/catch/lift ${worst.reach} ${worst.reachAt}; arm/sleeve-cabinet pairs ${worst.cabinet} ${worst.cabinetAt}`);
  assert(worst.lead <= 60, `the hands reach into the jacket at the end of the tray walk (${worst.lead} vertices, ${worst.leadAt})`);
  assert(worst.reach <= 8, `the arms pass through the jacket on the reach, catch or lift (${worst.reach} vertices, ${worst.reachAt})`);
  assert.equal(worst.cabinet, 0, `an arm or sleeve crosses the cabinet (${worst.cabinet} pairs, ${worst.cabinetAt})`);
});

// Matthew's second held defect: in the pickup squat each shorts leg tube
// folded into a hanging V. The tube is swept around the hip joint itself, but
// its top band was weighted Pelvis->Thigh, so in hip flexion the band stayed
// while the rest of the tube turned with the thigh (Blender MCP, exact page
// poses: tube edges compressed to 0.05x and stretched to 2.8x; up to 32
// normally hidden thigh vertices exposed, 4 cm). The opt-in body-review
// derivative (assets/mascot-rigged-body-review.glb; only the Shorts tube
// vertices' joints/weights differ) weights each tube to its own thigh, so the
// tubes move rigidly with the legs through every drink's squat, catch and lift.
function shortsTubes(mesh) {
  // Connectivity shells (vertices merged by position across UV seams); the hip
  // block is the shell that spans the body's midline.
  const g = mesh.geometry, pos = g.attributes.position, index = g.index.array, n = pos.count, parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  for (let k = 0; k < index.length; k += 3) { join(index[k], index[k + 1]); join(index[k + 1], index[k + 2]); }
  const byPosition = new Map();
  for (let i = 0; i < n; i++) { const key = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`; if (byPosition.has(key)) join(i, byPosition.get(key)); else byPosition.set(key, i); }
  const range = new Map();
  for (let i = 0; i < n; i++) { const r = find(i), x = pos.getX(i), v = range.get(r) || [Infinity, -Infinity]; range.set(r, [Math.min(v[0], x), Math.max(v[1], x)]); }
  const hip = [...range].find(([, [lo, hi]]) => lo < -.1 && hi > .1)?.[0];
  const tube = Array.from({ length: n }, (_, i) => find(i) !== hip);
  const edges = [];
  for (let k = 0; k < index.length; k += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) if (tube[index[k + a]] && tube[index[k + b]]) edges.push([index[k + a], index[k + b]]);
  return edges;
}
test('The body-review derivative keeps the shorts leg tubes rigid through every drink\'s pickup squat', async t => {
  const result = {};
  // The arm-review derivative is built on the body-review one and keeps its shorts.
  for (const frogAsset of ['mascot-rigged-body-review', 'mascot-rigged-arm-review', 'mascot-rigged']) {
    const f = await fixture({ frogAsset }), shorts = f.nodes.Shorts, edges = shortsTubes(shorts);
    f.driver.rehome(); f.scene.updateMatrixWorld(true);
    const rest = skinnedPoints(shorts), restLength = edges.map(([a, b]) => rest[a].distanceTo(rest[b]));
    const keep = restLength.map(l => l > .012 * f.nodes.Mascot.scale.x);
    let low = Infinity, high = 0, where = '';
    for (const key of Object.keys(DRINKS)) {
      f.driver.rehome();
      const s = serve(f, key), contact = f.contact(key);
      const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
      s.land(sequence);
      const { segments, catchAt } = f.driver.action, pickup = segments.find(x => x.type === 'pickup');
      // Reach, deepest squat at the catch, and the lift.
      for (const time of [pickup.offset + .2, catchAt, pickup.offset + .7]) {
        sequence.update(time, contact.point, contact.normal); f.scene.updateMatrixWorld(true);
        const posed = skinnedPoints(shorts);
        edges.forEach(([a, b], e) => {
          if (!keep[e]) return;
          const ratio = posed[a].distanceTo(posed[b]) / restLength[e];
          if (ratio < low) { low = ratio; where = `${key} pickup t ${(time - pickup.offset).toFixed(2)}`; }
          high = Math.max(high, ratio);
        });
      }
      sequence.finish();
    }
    result[frogAsset] = { low, high, where };
  }
  const d = result['mascot-rigged-body-review'], a = result['mascot-rigged-arm-review'], o = result['mascot-rigged'];
  t.diagnostic(`shorts tube edge length vs bind: derivative ${d.low.toFixed(3)}..${d.high.toFixed(3)}; arm-review ${a.low.toFixed(3)}..${a.high.toFixed(3)}; current rigged candidate ${o.low.toFixed(3)}..${o.high.toFixed(3)} (folds, ${o.where})`);
  assert(d.low > .97 && d.high < 1.03, `the derivative's shorts tubes stretch or fold (${d.low.toFixed(3)}..${d.high.toFixed(3)} at ${d.where})`);
  assert(a.low > .97 && a.high < 1.03, `the arm-review derivative's shorts tubes stretch or fold (${a.low.toFixed(3)}..${a.high.toFixed(3)} at ${a.where})`);
});

// Matthew's 2026-11-18 rear screenshot: on the bottom-row keys the carton
// hold's elbow pole aimed the right forearm straight at the key (5.9-7.6
// degrees above level), i.e. straight away from the page camera behind the
// frog, so the puffy sleeve read as a hook with a hand on its end and no
// forearm. The pressing elbow now hangs (PRESS_ELBOW) and the forearm rises
// to the key on every row, where the page camera sees it.
for (const phone of [false, true]) test(`At the key the pressing forearm rises from a hanging elbow on ${phone ? 'phone' : 'desktop'}`, async t => {
  const f = await fixture({ phone }), rows = [];
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome();
    const target = f.contact(key), sequence = f.driver.makeSequence(target.point, target.normal, new THREE.Vector3());
    const press = f.driver.action.segments.find(s => s.type === 'press');
    sequence.update(press.offset + .733333 / f.driver.action.pressRate, target.point, target.normal); f.scene.updateMatrixWorld(true);
    const forearm = wp(f.nodes.HandR).sub(wp(f.nodes.ForearmR));
    const rise = THREE.MathUtils.radToDeg(Math.asin(forearm.y / forearm.length()));
    rows.push(`${key} ${rise.toFixed(1)}`);
    assert.ok(rise >= 18, `${key}: the forearm points almost level at the key (${rise.toFixed(1)} deg), hidden behind the hand from the page camera`);
    sequence.finish();
  }
  t.diagnostic(`forearm rise to the key (deg): ${rows.join(', ')}`);
});

// Matthew's 2026-11-18 front screenshot: empty hands kept 35 % of the carton
// grip's 36-39 degree wrist bend and flared outward like claws on hanging
// arms. Relaxed hands now continue their forearms (RELAXED_WRIST): after the
// throw, running, and on the walk to the tray (before the reach starts).
test('Relaxed empty hands continue their forearms instead of flaring', async t => {
  const f = await fixture(), joints = f.driver.contract.skeleton.joints;
  f.driver.rehome(); f.scene.updateMatrixWorld(true);
  // Each hand bone's rest direction (contract head -> tail, Mascot frame) in the hand's own frame.
  const local = {}, mascotQ = f.nodes.Mascot.getWorldQuaternion(new THREE.Quaternion());
  for (const side of ['L', 'R']) {
    local[side] = new THREE.Vector3().fromArray(joints[`Hand.${side}`].tail).sub(new THREE.Vector3().fromArray(joints[`Hand.${side}`].head))
      .applyQuaternion(mascotQ).applyQuaternion(f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
  }
  const bend = side => {
    f.scene.updateMatrixWorld(true);
    const forearm = wp(f.nodes[`Hand${side}`]).sub(wp(f.nodes[`Forearm${side}`]));
    return THREE.MathUtils.radToDeg(forearm.angleTo(local[side].clone().applyQuaternion(f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion()))));
  };
  const carton = Math.min(bend('L'), bend('R'));
  assert.ok(carton > 30, `the measure sees the carton grip's wrist bend (${carton.toFixed(1)} deg)`);
  const worst = { bend: 0, where: '' }, check = where => { for (const side of ['L', 'R']) { const b = bend(side); if (b > worst.bend) Object.assign(worst, { bend: b, where: `${where} ${side}` }); } };
  f.driver.discard(1.2); check('after the throw'); f.driver.finishDiscard();
  f.driver.rehome();
  const s = serve(f, 'activity'), target = f.contact('activity');
  const sequence = f.driver.makeSequence(target.point, target.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
  s.land(sequence);
  const walks = f.driver.action.segments.filter(x => x.type === 'walk'), run = walks.find(x => x.gait === 'run'), tray = walks.find(x => x.pickupLead);
  for (const u of [.25, .5, .75]) { sequence.update(run.offset + u * run.duration, target.point, target.normal); check(`run ${u}`); }
  sequence.update(tray.offset + .3 * tray.duration, target.point, target.normal); check('walk to the tray');
  sequence.finish();
  t.diagnostic(`carton grip wrist bend ${carton.toFixed(1)} deg; worst empty-hand wrist bend ${worst.bend.toFixed(1)} deg (${worst.where})`);
  assert.ok(worst.bend <= 6, `relaxed hands flare off their forearms (${worst.bend.toFixed(1)} deg, ${worst.where})`);
});

// Matthew's 2026-11-18 front screenshot: angular forearms ending in
// broken-looking wrists. Blender MCP traced it to a hard, slanted
// Forearm/Hand weight seam: within 0.07-0.17 above each wrist every vertex
// was 100 % one bone, so any rotation of the hand sheared a shelf into the
// wrist (edges across the seam stretched 4-14x in relaxed, press, reach and
// sip poses). The opt-in arm-review derivative
// (assets/mascot-rigged-arm-review.glb; only the Hand's wrist-band
// joints/weights differ from the body-review derivative) blends Forearm into
// Hand along the forearm instead, so the wrist bends as one rounded piece.
function wristBandEdges(mesh, joints) {
  const pos = mesh.geometry.attributes.position, index = mesh.geometry.index.array;
  const near = ['L', 'R'].map(side => {
    const elbow = new THREE.Vector3().fromArray(joints[`Forearm.${side}`].head), wrist = new THREE.Vector3().fromArray(joints[`Hand.${side}`].head);
    const axis = wrist.clone().sub(elbow).normalize();
    return i => { const q = new THREE.Vector3().fromBufferAttribute(pos, i).sub(wrist), a = q.dot(axis); return a > -.30 && a < .05 && q.addScaledVector(axis, -a).length() < .16; };
  });
  const edges = [];
  for (let k = 0; k < index.length; k += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const i = index[k + a], j = index[k + b];
    if (near.some(inside => inside(i) && inside(j))) edges.push([i, j]);
  }
  return edges;
}
test('The arm-review derivative bends the wrists without a weight seam in relaxed, press, reach, carry and sip poses', async t => {
  const result = {};
  for (const frogAsset of ['mascot-rigged-arm-review', 'mascot-rigged-body-review']) {
    const f = await fixture({ frogAsset }), hand = f.nodes.Hand, edges = wristBandEdges(hand, f.driver.contract.skeleton.joints);
    const used = [...new Set(edges.flat())];
    const points = () => { f.scene.updateMatrixWorld(true); hand.skeleton.update(); return new Map(used.map(i => [i, hand.getVertexPosition(i, new THREE.Vector3())])); };
    f.driver.rehome();
    const rest = points(), restLength = edges.map(([a, b]) => rest.get(a).distanceTo(rest.get(b)));
    const keep = restLength.map(l => l > .008 * f.nodes.Mascot.scale.x);
    let high = 0, where = '';
    const measure = label => {
      const p = points();
      edges.forEach(([a, b], e) => { if (!keep[e]) return; const r = p.get(a).distanceTo(p.get(b)) / restLength[e]; if (r > high) { high = r; where = label; } });
    };
    f.driver.discard(1.2); measure('relaxed after the throw'); f.driver.finishDiscard();
    for (const key of Object.keys(DRINKS)) {
      f.driver.rehome();
      const s = serve(f, key), contact = f.contact(key);
      const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
      s.land(sequence);
      const { segments, catchAt } = f.driver.action, press = segments.find(x => x.type === 'press'), pickup = segments.find(x => x.type === 'pickup');
      sequence.update(press.offset + .733333 / f.driver.action.pressRate, contact.point, contact.normal); measure(`${key} press`);
      sequence.update(pickup.offset + .3, contact.point, contact.normal); measure(`${key} reach`);
      sequence.update(catchAt, contact.point, contact.normal);
      const held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
      sequence.update(pickup.offset + .95 * pickup.duration, contact.point, contact.normal); measure(`${key} carry`);
      sequence.finish();
      f.driver.idle(.9, 1, DRINKS[key]); measure(`${key} sip`);
      held.removeFromParent(); f.driver.setDrink(null);
    }
    result[frogAsset] = { high, where, edges: keep.filter(Boolean).length };
  }
  const d = result['mascot-rigged-arm-review'], o = result['mascot-rigged-body-review'];
  t.diagnostic(`wrist-band edge stretch vs bind (${d.edges} edges): arm-review ${d.high.toFixed(2)}x (${d.where}); body-review seam ${o.high.toFixed(2)}x (${o.where})`);
  assert(d.high < 3, `the arm-review wrists shear at a weight seam (${d.high.toFixed(2)}x at ${d.where})`);
});

// Matthew, 2026-11-19: "Keep working on the arms it's still very weird and janky looking". Blender MCP
// inspection of the evaluated skin traced the look to the carton-hold sculpt itself: an S-bowed forearm
// (section centroids up to 0.076 off the bone), an outer-elbow fold when the 102 degree hold elbow opens,
// and flat carton-squeezing hands. The arm-review derivative carries pose-space shape keys for that
// (scripts/frog/arm-review/arm_motion_shapes.py): ArmRelax / ArmBend (the arm re-sculpted at 42 / 74
// degree elbows, both 0 at the hold's own bend) and HandRelax (a relaxed empty hand). The driver weights
// them from the elbow angle and from what each hand is doing.
const shapeWeights = f => Object.fromEntries(Object.entries(f.nodes.Hand.morphTargetDictionary).map(([name, i]) => [name, f.nodes.Hand.morphTargetInfluences[i]]));
test('The arm-review shape keys follow the arms: zero at the carton hold, relaxed when empty, flat to press, gripping when holding', async t => {
  const f = await fixture({ frogAsset: 'mascot-rigged-arm-review' });
  const names = ['HandRelax.L', 'HandRelax.R', 'ArmLine.L', 'ArmLine.R', 'ArmRelax.L', 'ArmRelax.R', 'ArmBend.L', 'ArmBend.R'];
  assert.deepEqual(names.filter(n => !(n in f.nodes.Hand.morphTargetDictionary)), [], 'the derivative carries the shape keys');
  assert.ok(f.nodes.Hand.userData.armShapes?.keyBends, 'with their key angles');
  const rows = [];
  // The carton hold (the bind pose): every arm shape is exactly 0, so the hold keeps its sculpt.
  f.driver.rehome(); f.driver.idle(0); f.driver.idle(1.3); let w = shapeWeights(f); rows.push(`hold ${names.map(n => w[n].toFixed(2))}`);
  assert(names.every(n => w[n] === 0), `the carton hold is not the original sculpt (${JSON.stringify(w)})`);
  // Relaxed after the throw: empty hands relax and the straightened arms take the relaxed key.
  f.driver.discard(1.2); f.scene.updateMatrixWorld(true); w = shapeWeights(f); rows.push(`relaxed ${names.map(n => w[n].toFixed(2))}`);
  assert(w['HandRelax.L'] === 1 && w['HandRelax.R'] === 1, 'empty hands relax after the throw');
  assert(w['ArmRelax.L'] + w['ArmBend.L'] > .99 && w['ArmRelax.R'] + w['ArmBend.R'] > .99, 'the opened arms take their re-sculpted shape');
  f.driver.finishDiscard(); f.driver.rehome();
  const s = serve(f, 'activity'), contact = f.contact('activity');
  const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
  s.land(sequence);
  const { segments, catchAt, pressRate } = f.driver.action, run = segments.find(x => x.gait === 'run'), press = segments.find(x => x.type === 'press');
  sequence.update(run.offset + run.duration * .5, contact.point, contact.normal); w = shapeWeights(f); rows.push(`run ${names.map(n => w[n].toFixed(2))}`);
  assert(w['HandRelax.L'] === 1 && w['HandRelax.R'] === 1, 'running hands are relaxed');
  assert(w['ArmLine.L'] === 1 && w['ArmLine.R'] === 1, 'running forearms are straight, whatever the pumping elbow angle');
  // At the key the pressing hand's fingers straighten into a flat pad; the idle hand stays relaxed.
  sequence.update(press.offset + .733333 / pressRate, contact.point, contact.normal); w = shapeWeights(f); rows.push(`press ${names.map(n => w[n].toFixed(2))}`);
  assert(w['HandRelax.R'] < .01 && w['HandRelax.L'] === 1, `the pressing hand presses flat (${w['HandRelax.R']})`);
  assert(w['ArmLine.R'] === 1, 'the pressing forearm stays straight');
  // At the catch both hands grip; carrying, both stay closed.
  sequence.update(catchAt, contact.point, contact.normal); w = shapeWeights(f);
  assert(w['HandRelax.L'] === 0 && w['HandRelax.R'] === 0, 'the hands grip the drink at the catch');
  const held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
  sequence.update(sequence.duration, contact.point, contact.normal); w = shapeWeights(f); rows.push(`carry ${names.map(n => w[n].toFixed(2))}`);
  assert(w['HandRelax.L'] === 0 && w['HandRelax.R'] === 0 && w['ArmLine.L'] === 0 && w['ArmLine.R'] === 0, 'carried drinks stay gripped in the hold sculpt');
  sequence.finish(); held.removeFromParent(); f.driver.setDrink(null);
  t.diagnostic(`${names.join(' ')}: ${rows.join(' | ')}`);
});

// The forearm's own centreline (bins of forearm-dominant skinned vertices along the elbow-wrist axis):
// its largest distance from the chord between its 0.15 and 0.85 stations, in frog units.
function forearmBow(f, side) {
  const mesh = f.nodes.Hand, g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bone = mesh.skeleton.bones.indexOf(f.nodes[`Forearm${side}`]);
  f.scene.updateMatrixWorld(true); mesh.skeleton.update();
  const E = wp(f.nodes[`Forearm${side}`]), H = wp(f.nodes[`Hand${side}`]), u = H.clone().sub(E), L = u.length(); u.normalize();
  const bins = Array.from({ length: 8 }, () => ({ sum: new THREE.Vector3(), n: 0 })), v = new THREE.Vector3();
  for (let i = 0; i < g.attributes.position.count; i++) {
    let w = 0; for (let j = 0; j < 4; j++) if (si.getComponent(i, j) === bone) w += sw.getComponent(i, j);
    if (w < .5) continue;
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    const tt = v.clone().sub(E).dot(u) / L, k = Math.floor((tt - .1) / .1);
    if (k >= 0 && k < 8) { bins[k].sum.add(v); bins[k].n++; }
  }
  const c = bins.filter(b => b.n > 10).map(b => b.sum.divideScalar(b.n));
  const a = c[0], b = c.at(-1), d = b.clone().sub(a).normalize();
  return Math.max(...c.map(p => { const q = p.clone().sub(a); return q.addScaledVector(d, -q.dot(d)).length(); })) / f.nodes.Mascot.scale.x;
}
test('The arm-review forearms hang and run straight, without the carton sculpt bow, and stay outside the jacket', async t => {
  const result = {};
  for (const frogAsset of ['mascot-rigged-arm-review', 'mascot-rigged-body-review']) {
    const f = await fixture({ frogAsset }), armBones = dominantBones(f.nodes.Hand);
    const armVertices = armBones.flatMap((name, i) => /^(UpperArm|Forearm|Hand)[LR]$/.test(name) ? [i] : []);
    const inside = () => { f.scene.updateMatrixWorld(true); const shell = insideShell(skinnedTriangles(f.nodes.Base)), hand = skinnedPoints(f.nodes.Hand); return armVertices.filter(i => shell(hand[i])).length; };
    const r = { bow: 0, inside: 0 };
    f.driver.rehome(); f.driver.discard(1.2);
    r.bow = Math.max(forearmBow(f, 'L'), forearmBow(f, 'R')); r.inside = inside();
    f.driver.finishDiscard(); f.driver.rehome();
    const s = serve(f, 'activity'), contact = f.contact('activity');
    const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
    s.land(sequence);
    const run = f.driver.action.segments.find(x => x.gait === 'run');
    for (const u of [.3, .5, .7]) {
      sequence.update(run.offset + u * run.duration, contact.point, contact.normal);
      r.bow = Math.max(r.bow, forearmBow(f, 'L'), forearmBow(f, 'R')); r.inside = Math.max(r.inside, inside());
    }
    sequence.finish();
    result[frogAsset] = r;
  }
  const a = result['mascot-rigged-arm-review'], b = result['mascot-rigged-body-review'];
  t.diagnostic(`forearm bow off its chord (frog units), relaxed + run: arm-review ${a.bow.toFixed(4)} vs carton sculpt ${b.bow.toFixed(4)}; arm vertices inside the jacket ${a.inside} vs ${b.inside}`);
  assert(a.bow < .5 * b.bow, `the forearms keep the carton sculpt bow (${a.bow.toFixed(4)} vs ${b.bow.toFixed(4)})`);
  assert(a.inside <= b.inside + 10, `the re-sculpted arms sink into the jacket (${a.inside} vs ${b.inside})`);
});

// The authored throw locked the throwing elbow straight (0.3 degrees), flicked the wrist 75 degrees through
// the follow-through and folded the other forearm to a fist across the chest (133 degree elbow). The
// re-authored arms keep a bent, unlocked elbow through the toss, follow through with a modest wrist, keep
// the off arm from folding, and Back's throw starts from the drink's own (closer) grip.
test('The throw swings an unlocked elbow, follows through without a wrist flick and starts from the held grip', async t => {
  const f = await fixture(), deg = THREE.MathUtils.radToDeg, joints = f.driver.contract.skeleton.joints;
  const bend = side => { const a = wp(f.nodes[`UpperArm${side}`]), b = wp(f.nodes[`Forearm${side}`]), c = wp(f.nodes[`Hand${side}`]); return deg(b.clone().sub(a).angleTo(c.sub(b))); };
  const handDir = {}; f.driver.rehome(); f.scene.updateMatrixWorld(true);
  for (const side of ['L', 'R']) handDir[side] = new THREE.Vector3().fromArray(joints[`Hand.${side}`].tail).sub(new THREE.Vector3().fromArray(joints[`Hand.${side}`].head))
    .applyQuaternion(f.nodes.Mascot.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
  const wrist = side => deg(wp(f.nodes[`Hand${side}`]).sub(wp(f.nodes[`Forearm${side}`])).angleTo(handDir[side].clone().applyQuaternion(f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion()))));
  let lockL = 180, foldR = 0, flick = 0;
  for (let time = 0; time <= 1.2 + 1e-9; time += 1 / 120) {
    f.driver.discard(time); f.scene.updateMatrixWorld(true);
    lockL = Math.min(lockL, bend('L')); foldR = Math.max(foldR, bend('R'));
    if (time >= .6) flick = Math.max(flick, wrist('L'));
  }
  f.driver.finishDiscard();
  let jump = 0;
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome(); f.driver.idle(0); f.driver.idle(10);
    const held = f.machine.getObjectByName(`Drink_${key}`).clone(true); held.position.set(0, 0, 0); held.visible = true;
    prepareServedDrink(held); held.userData.grip = fitDrink(held, DRINKS[key], f.nodes.Box, f.nodes.Straw); f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
    f.driver.idle(13.3, 0, DRINKS[key]); f.scene.updateMatrixWorld(true);
    const before = ['HandL', 'HandR'].map(n => wp(f.nodes[n]));
    f.driver.discard(0); f.scene.updateMatrixWorld(true);
    jump = Math.max(jump, ...['HandL', 'HandR'].map((n, i) => wp(f.nodes[n]).distanceTo(before[i]) / f.nodes.Mascot.scale.x));
    held.removeFromParent(); f.driver.setDrink(null); f.driver.finishDiscard(true);
  }
  t.diagnostic(`throwing elbow min ${lockL.toFixed(1)} deg, off elbow max ${foldR.toFixed(1)} deg, follow-through wrist max ${flick.toFixed(1)} deg; Back start hand jump ${jump.toFixed(4)}`);
  assert(lockL >= 15, `the throwing elbow locks straight (${lockL.toFixed(1)})`);
  assert(foldR <= 110, `the off arm folds across the chest (${foldR.toFixed(1)})`);
  assert(flick <= 30, `the wrist flicks through the follow-through (${flick.toFixed(1)})`);
  assert(jump < .035, `Back's throw jumps from the held grip (${jump.toFixed(4)})`);
});

// The free arm used to cut through the jacket around the throw's release.
// Preserve only the exact vertices already overlapped at the hold/relaxed
// endpoints (the shoulder seam); no new arm skin may enter during the arc.
test('The free arm clears the jacket throughout selection and every drink discard', async t => {
  const f = await fixture({ frogAsset: 'mascot-rigged-arm-review' });
  const armVertices = dominantBones(f.nodes.Hand).flatMap((name, i) => /^(UpperArm|Forearm|Hand)[LR]$/.test(name) ? [i] : []);
  const intersections = () => {
    f.scene.updateMatrixWorld(true);
    const inside = insideShell(skinnedTriangles(f.nodes.Base)), points = skinnedPoints(f.nodes.Hand);
    return armVertices.filter(i => inside(points[i]));
  };
  let worst = { count: 0, key: '', time: 0 };
  for (const key of [null, ...Object.keys(DRINKS)]) {
    f.driver.finishDiscard(); f.driver.rehome();
    let held = null;
    if (key) {
      held = f.machine.getObjectByName(`Drink_${key}`).clone(true); held.position.set(0, 0, 0); held.visible = true;
      prepareServedDrink(held); held.userData.grip = fitDrink(held, DRINKS[key], f.nodes.Box, f.nodes.Straw);
      f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
    }
    const endpointOverlap = new Set();
    for (const time of [0, 1.2]) { f.driver.discard(time); intersections().forEach(i => endpointOverlap.add(i)); }
    for (let frame = 0; frame <= 72; frame++) {
      const time = frame / 60; f.driver.discard(time);
      const count = intersections().filter(i => !endpointOverlap.has(i)).length;
      if (count > worst.count) worst = { count, key: key || 'carton', time };
    }
    held?.removeFromParent(); f.driver.finishDiscard();
  }
  t.diagnostic(`new arm vertices inside jacket: ${worst.count} (${worst.key} at ${worst.time.toFixed(3)} s)`);
  assert.equal(worst.count, 0, `the throw cuts through the jacket (${worst.count} new vertices, ${worst.key} at ${worst.time.toFixed(3)} s)`);
});

// The shapes are part of the pose: a slow, hitching timeline gives the same morph influences as a dense one.
test('Arm shape weights depend only on the moment, not on the frames before it', async () => {
  const f = await fixture({ frogAsset: 'mascot-rigged-arm-review' }), tray = wp(f.machine.getObjectByName('DispensedDrink'));
  const drink = f.machine.getObjectByName('Drink_activity').clone(true); drink.position.set(0, 0, 0);
  prepareServedDrink(drink); drink.userData.grip = fitDrink(drink, DRINKS.activity, f.nodes.Box, f.nodes.Straw); drink.updateMatrix();
  const target = f.contact('activity'), sequence = f.driver.makeSequence(target.point, target.normal, tray, drink.matrix, drink.userData.grip.bodyRadius * drink.scale.x);
  const times = [], reference = new Map();
  for (let time = 0; time < sequence.duration; time += 1 / 120) times.push(time);
  for (const time of times) { sequence.update(time, target.point, target.normal); reference.set(time, f.nodes.Hand.morphTargetInfluences.slice()); }
  for (const time of times.filter((_, i) => i % 7 === 0).reverse()) {
    sequence.update(time, target.point, target.normal);
    f.nodes.Hand.morphTargetInfluences.forEach((v, k) => assert(Math.abs(v - reference.get(time)[k]) < 1e-9, `shape ${k} at ${time.toFixed(3)} depends on history`));
  }
  sequence.finish();
});

// ---------------------------------------------------------------------------------------------------------------
// Arm sleeve / actual-speed pass (2026-11-19). Root's review: the 6.2 degree guard had been met only at 1x while the
// page plays every skeletal throw at PACE.discardRate; the throw also snapped when it began mid-raise. Selection and
// Back both hurry the throw (src/hero.js), so every start and end is measured on that real 120 Hz page clock.
const worldQuats = f => { f.scene.updateMatrixWorld(true); return f.driver.bones.map(b => b.getWorldQuaternion(new THREE.Quaternion()).normalize()); };
const worstStep = (a, b, f, label, worst) => a.forEach((q, i) => { const d = THREE.MathUtils.radToDeg(q.angleTo(b[i])); if (d > worst.deg) Object.assign(worst, { deg: d, at: `${label} ${f.driver.bones[i].name}` }); });
test('Every throw start and end stays continuous on the real page clock: idle, each held drink, mid-raise and the run', async t => {
  const f = await fixture(), step = PACE.discardRate / 120, frames = Math.ceil(1.2 / step), worst = { deg: 0, at: '' };
  const throwFrom = (label, a) => { for (let k = 1; k <= frames; k++) { f.driver.discard(Math.min(1.2, k * step)); const b = worldQuats(f); worstStep(b, a, f, `${label} frame ${k}`, worst); a = b; } };
  // The steady carton idle, then the hurried throw from its very next page frame; and a selection that interrupts a
  // carton sip, whose head lean (sip.js at full lift, x0.75 pitch) hero then eases back to rest each frame.
  f.driver.rehome(); f.driver.idle(0); f.driver.idle(7.9); throwFrom('carton idle', worldQuats(f));
  {
    f.driver.finishDiscard(); f.driver.rehome(); f.driver.idle(0);
    f.nodes.HeadSquash.quaternion.setFromEuler(new THREE.Euler(.75 * (0.040 + 0.018), 0.05, 0)); f.nodes.HeadSquash.updateWorldMatrix(true, true);
    f.driver.idle(7.9); let a = worldQuats(f);
    for (let k = 1; k <= frames; k++) {
      f.nodes.HeadSquash.quaternion.slerp(new THREE.Quaternion(), 1 - Math.exp(-18 / 120)); f.nodes.HeadSquash.updateWorldMatrix(true, true);
      f.driver.discard(Math.min(1.2, k * step)); const b = worldQuats(f); worstStep(b, a, f, `carton sip frame ${k}`, worst); a = b;
    }
    f.nodes.HeadSquash.quaternion.identity(); f.nodes.HeadSquash.updateWorldMatrix(true, true);
  }
  // Back throws each held drink from its own idle grip, resting and anywhere in a sip (it used to start from the
  // resting grip: a 25 degree hand jump with the drink leaping from the mouth when Back came mid-sip).
  for (const key of Object.keys(DRINKS)) for (const lift of [0, .4, .7, 1]) {
    f.driver.finishDiscard(); f.driver.rehome(); f.driver.idle(0);
    const held = f.machine.getObjectByName(`Drink_${key}`).clone(true); held.position.set(0, 0, 0); held.visible = true;
    prepareServedDrink(held); held.userData.grip = fitDrink(held, DRINKS[key], f.nodes.Box, f.nodes.Straw); f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
    f.driver.idle(13.3, lift, DRINKS[key]); throwFrom(`${key} lift ${lift}`, worldQuats(f));
    held.removeFromParent(); f.driver.setDrink(null);
  }
  // A selection clicked while the arms still rise into the returned carton (it used to snap ~120 degrees).
  for (const u of [0, .1, .25, .4]) { f.driver.finishDiscard(); f.driver.idle(30); if (u) f.driver.idle(30 + u); throwFrom(`raise ${u}`, worldQuats(f)); }
  // The throw's last frame -> the selection's run from that station (hero: discard.finish(), then the route).
  f.driver.finishDiscard(); f.driver.rehome();
  const s = serve(f, 'activity'), contact = f.contact('activity');
  f.driver.discard(1.2); const end = worldQuats(f); f.driver.finishDiscard(false);
  const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
  let previous = end;
  for (let k = 0; k <= 12; k++) { sequence.update(k / 120, contact.point, contact.normal); const q = worldQuats(f); worstStep(q, previous, f, `run frame ${k}`, worst); previous = q; }
  sequence.finish();
  // A hitching page clock gives the throw's pose at each moment exactly (no frame history).
  f.driver.finishDiscard(); f.driver.rehome(); const dense = new Map(); let clock = 0;
  for (let k = 0; k <= frames; k++) { const time = Math.min(1.2, k * step); f.driver.discard(time); dense.set(time.toFixed(6), worldQuats(f)); }
  f.driver.finishDiscard(); f.driver.rehome();
  for (const dt of [1, 2, 4, 1, 3, 2, 5, 1, 1, 6, 2, 3, 1, 4, 2, 1, 2, 3, 4, 5, 1]) {
    clock = Math.min(frames, clock + dt); const time = Math.min(1.2, clock * step); f.driver.discard(time);
    worldQuats(f).forEach((q, i) => assert(q.angleTo(dense.get(time.toFixed(6))[i]) < 1e-6, `the throw depends on its frame history at ${time.toFixed(4)} s`));
  }
  f.driver.finishDiscard();
  t.diagnostic(`worst page-frame step over every throw start/end: ${worst.deg.toFixed(3)} deg (${worst.at})`);
  assert(worst.deg < 6.2, `a throw start or end jumps ${worst.deg.toFixed(3)} degrees in one 120 Hz page frame (${worst.at})`);
});

// The held-shape contract, as the driver actually does it (an earlier report wrongly said every key is 0 while
// holding). Holding or sipping: the empty-hand keys (HandRelax, ArmLine) are 0; the elbow correctives (the green
// ArmRelax / ArmBend and the sleeve's SleeveRelax / SleeveBend, same weights) follow the elbow angle -- 0 at the
// carton hold's own bend, active when a sip opens the elbows, where they remove an elbow fold and the sleeve's bulge
// (Blender renders, evidence/diag/held-sip-on-off.png). None of them ever moves a rigid palm or finger vertex.
test('Holding and sipping every drink keeps the palms rigid while the elbow and sleeve correctives follow the elbows', async t => {
  const f = await fixture({ frogAsset: 'mascot-rigged-arm-review' }), hand = f.nodes.Hand, sleeves = f.nodes.Sleeves;
  const hd = hand.morphTargetDictionary, sd = sleeves.morphTargetDictionary, hi = hand.morphTargetInfluences, si = sleeves.morphTargetInfluences;
  const elbowKeys = ['ArmRelax.L', 'ArmRelax.R', 'ArmBend.L', 'ArmBend.R'], sleeveKeys = ['SleeveRelax.L', 'SleeveRelax.R', 'SleeveBend.L', 'SleeveBend.R'];
  assert.deepEqual(sleeveKeys.filter(n => !(n in sd)), [], 'the sleeves carry their elbow correctives');
  const g = hand.geometry, sidx = g.attributes.skinIndex, swt = g.attributes.skinWeight, bones = hand.skeleton.bones;
  const rigid = []; for (let i = 0; i < g.attributes.position.count; i++) for (const side of ['L', 'R']) {
    let w = 0; for (let j = 0; j < 4; j++) if (bones[sidx.getComponent(i, j)] === f.nodes[`Hand${side}`]) w += swt.getComponent(i, j); if (w > .98) rigid.push(i);
  }
  const palms = () => { f.scene.updateMatrixWorld(true); hand.skeleton.update(); return rigid.map(i => hand.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(hand.matrixWorld)); };
  f.driver.rehome(); f.driver.idle(0); f.driver.idle(1.3);
  assert([...elbowKeys, 'HandRelax.L', 'HandRelax.R', 'ArmLine.L', 'ArmLine.R'].every(n => hi[hd[n]] === 0) && sleeveKeys.every(n => si[sd[n]] === 0), 'the carton hold keeps the original arm and sleeve sculpt');
  let peak = 0, grip = 0; const rows = [];
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome(); f.driver.idle(0);
    const held = f.machine.getObjectByName(`Drink_${key}`).clone(true); held.position.set(0, 0, 0); held.visible = true;
    prepareServedDrink(held); held.userData.grip = fitDrink(held, DRINKS[key], f.nodes.Box, f.nodes.Straw); f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
    let most = 0;
    for (const lift of [0, .25, .5, .75, 1]) {
      f.driver.idle(9, lift, DRINKS[key]);
      for (const side of ['L', 'R']) {
        assert(hi[hd[`HandRelax.${side}`]] === 0 && hi[hd[`ArmLine.${side}`]] === 0, `${key} lift ${lift}: a holding hand or forearm took an empty-hand key`);
        for (const k of ['Relax', 'Bend']) assert(Math.abs(si[sd[`Sleeve${k}.${side}`]] - hi[hd[`Arm${k}.${side}`]]) < 1e-12, `${key} lift ${lift}: the sleeve's ${k} weight differs from the arm's`);
      }
      most = Math.max(most, ...elbowKeys.map(n => hi[hd[n]]));
      const live = palms(), saved = [hi.slice(), si.slice()];
      elbowKeys.forEach(n => { hi[hd[n]] = 0; }); sleeveKeys.forEach(n => { si[sd[n]] = 0; });
      const without = palms(); saved[0].forEach((v, k) => { hi[k] = v; }); saved[1].forEach((v, k) => { si[k] = v; });
      grip = Math.max(grip, ...live.map((p, i) => p.distanceTo(without[i])));
    }
    peak = Math.max(peak, most); rows.push(`${key} ${most.toFixed(2)}`);
    held.removeFromParent(); f.driver.setDrink(null);
  }
  t.diagnostic(`largest elbow corrective while holding/sipping per drink: ${rows.join(', ')}; rigid palm/finger change from the correctives ${grip.toExponential(2)}`);
  assert(peak > .5, 'sipping opens the elbows enough to engage their correctives (the measured contract)');
  assert(grip < 1e-6, `the elbow/sleeve correctives move a rigid palm or finger vertex (${grip})`);
});

// The carton-hold sleeve bows 0.2 outward over the 102 degree elbow; carried rigidly onto a free arm that bow read as
// a hook. Its elbow correctives relax it toward the bone as the elbow opens, the green upper arm under it follows,
// and the hold keeps its sculpt. Green upper-arm vertices that lie within the sleeve's tube (bind station along the
// upper arm < 0.85; the cuff's inward hem below that is a hollow the forearm passes through) must stay inside the sleeve.
test('The sleeves relax toward the arm as the elbow opens and keep the green upper arm inside them', async t => {
  const result = {};
  for (const frogAsset of ['mascot-rigged-body-review', 'mascot-rigged-arm-review']) {
    const f = await fixture({ frogAsset }), hand = f.nodes.Hand, sleeves = f.nodes.Sleeves, joints = f.driver.contract.skeleton.joints;
    const handBones = dominantBones(hand), sleeveBones = dominantBones(sleeves), bind = hand.geometry.attributes.position, sleeveIndex = sleeves.geometry.index.array;
    const station = (i, side) => { const a = new THREE.Vector3().fromArray(joints[`UpperArm.${side}`].head), d = new THREE.Vector3().fromArray(joints[`Forearm.${side}`].head).sub(a); return new THREE.Vector3().fromBufferAttribute(bind, i).sub(a).dot(d) / d.lengthSq(); };
    const tube = { L: handBones.flatMap((n, i) => n === 'UpperArmL' && station(i, 'L') < .85 ? [i] : []), R: handBones.flatMap((n, i) => n === 'UpperArmR' && station(i, 'R') < .85 ? [i] : []) };
    const measure = () => {
      f.scene.updateMatrixWorld(true);
      const sp = skinnedPoints(sleeves), hp = skinnedPoints(hand), all = trianglesOver(sleeves, sp), out = { poke: 0, bow: 0 };
      for (const side of ['L', 'R']) {
        const inside = insideShell(all.filter((_, k) => sleeveBones[sleeveIndex[3 * k]].endsWith(side)));
        out.poke += tube[side].filter(i => !inside(hp[i])).length;
        const a = wp(f.nodes[`UpperArm${side}`]), b = wp(f.nodes[`Forearm${side}`]), d = b.clone().sub(a).normalize(), L = a.distanceTo(b); let sum = 0, n = 0;
        sleeveBones.forEach((name, i) => { if (name !== `UpperArm${side}`) return; const q = sp[i].clone().sub(a), u = q.dot(d) / L; if (u < .25 || u > .75) return; sum += q.addScaledVector(d, -q.dot(d)).length(); n++; });
        out.bow = Math.max(out.bow, sum / n / f.nodes.Mascot.scale.x);
      }
      return out;
    };
    const r = {}; f.driver.rehome(); f.driver.idle(0); f.driver.idle(1.3); r.hold = measure();
    for (const time of [.6, .9, 1.2]) { f.driver.discard(time); r[`throw ${time}`] = measure(); }
    f.driver.finishDiscard(); f.driver.rehome();
    const s = serve(f, 'activity'), contact = f.contact('activity');
    const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
    s.land(sequence);
    const segs = f.driver.action.segments, run = segs.find(x => x.gait === 'run'), press = segs.find(x => x.type === 'press'), pickup = segs.find(x => x.type === 'pickup');
    for (const u of [.25, .5, .75]) { sequence.update(run.offset + u * run.duration, contact.point, contact.normal); r[`run ${u}`] = measure(); }
    sequence.update(press.offset + .733333 / f.driver.action.pressRate, contact.point, contact.normal); r.press = measure();
    sequence.update(pickup.offset + .3, contact.point, contact.normal); r.reach = measure();
    sequence.finish();
    for (const key of ['projects', 'security']) {
      f.driver.rehome(); f.driver.idle(0);
      const h = f.machine.getObjectByName(`Drink_${key}`).clone(true); h.position.set(0, 0, 0); h.visible = true;
      prepareServedDrink(h); h.userData.grip = fitDrink(h, DRINKS[key], f.nodes.Box, f.nodes.Straw); f.nodes.DrinkRig.add(h); f.driver.setDrink(h);
      f.driver.idle(9, 1, DRINKS[key]); r[`${key} sip`] = measure(); h.removeFromParent(); f.driver.setDrink(null);
    }
    result[frogAsset] = r;
  }
  const o = result['mascot-rigged-body-review'], a = result['mascot-rigged-arm-review'];
  t.diagnostic(Object.keys(a).map(k => `${k}: poke ${a[k].poke} (sculpt ${o[k].poke}), sleeve off the bone ${a[k].bow.toFixed(3)} (sculpt ${o[k].bow.toFixed(3)})`).join('; '));
  assert(a.hold.bow <= o.hold.bow + 1e-4, `the tailored hold sleeve bowed wider than the original sculpt (${a.hold.bow.toFixed(3)} vs ${o.hold.bow.toFixed(3)})`);
  for (const k of Object.keys(a)) assert(a[k].poke <= o[k].poke, `${k}: the green upper arm shows through the sleeve (${a[k].poke} vertices vs ${o[k].poke} on the original sculpt)`);
  assert(a['throw 1.2'].bow < .8 * o['throw 1.2'].bow && a.reach.bow < .85 * o.reach.bow, `the free sleeves keep the carton bow (relaxed ${a['throw 1.2'].bow.toFixed(3)}, reach ${a.reach.bow.toFixed(3)} vs ${o['throw 1.2'].bow.toFixed(3)})`);
});

// Natural empty-arm carriage (Matthew's 2026-11-20 direction): arms stay relaxed close beside the torso
// (~24 deg abduction instead of 38 deg flare), forearms hang downward with soft unlocked elbows and swing
// naturally behind AND ahead of the hip across relaxed hang, full-speed run, tray walk (before the 0.30 s
// pickup lead) and Back return, with zero arm skin entering the jacket.
test('Empty arms stay natural beside the torso with downward forearms and balanced swing through relaxed, run, tray walk and Back', async t => {
  const deg = THREE.MathUtils.radToDeg;
  const worst = {
    relaxAbd: 0, relaxPitch: -90, relaxBendLo: 180, relaxBendHi: 0, relaxWristX: 0,
    runAbd: 0, runPitchMax: -90, runBendLo: 180, runBendHi: 0, runAheadMin: Infinity, runAheadMax: -Infinity, runBelowMin: Infinity,
    trayAbd: 0, trayPitchMax: -90,
    backAbd: 0, backPitchMax: -90, backBendLo: 180, backBendHi: 0,
    inside: 0, insideAt: '', alternate: 0, samples: 0,
  };
  for (const phone of [false, true]) {
    const f = await fixture({ phone, frogAsset: 'mascot-rigged-arm-review' });
    const armVertices = dominantBones(f.nodes.Hand).flatMap((name, i) => /^(UpperArm|Forearm|Hand)[LR]$/.test(name) ? [i] : []);
    f.scene.updateMatrixWorld(true);
    const chestRest = f.nodes.Chest.matrixWorld.clone(), frogRest = f.nodes.Mascot.matrixWorld.clone();
    const toFrogRest = frogRest.clone().invert().multiply(chestRest);
    const measureArm = side => {
      const s = side === 'L' ? 1 : -1, body = toFrogRest.clone().multiply(f.nodes.Chest.matrixWorld.clone().invert());
      const a = wp(f.nodes[`UpperArm${side}`]).applyMatrix4(body);
      const b = wp(f.nodes[`Forearm${side}`]).applyMatrix4(body);
      const c = wp(f.nodes[`Hand${side}`]).applyMatrix4(body);
      const u = b.clone().sub(a), v = c.clone().sub(b);
      return {
        abduction: deg(Math.atan2(s * u.x, Math.hypot(u.y, u.z))),
        pitch: deg(Math.atan2(v.y, Math.hypot(v.x, v.z))),
        bend: deg(u.angleTo(v)),
        ahead: c.z - a.z,
        below: a.y - c.y,
        wristX: s * c.x,
      };
    };
    const checkSkin = label => {
      const shell = insideShell(skinnedTriangles(f.nodes.Base)), hp = skinnedPoints(f.nodes.Hand);
      const c = armVertices.filter(i => shell(hp[i])).length;
      if (c > worst.inside) { worst.inside = c; worst.insideAt = `${phone ? 'phone' : 'desktop'} ${label}`; }
    };
    f.driver.rehome(); f.driver.finishDiscard(false); f.scene.updateMatrixWorld(true);
    for (const side of ['L', 'R']) {
      const m = measureArm(side);
      worst.relaxAbd = Math.max(worst.relaxAbd, m.abduction);
      worst.relaxPitch = Math.max(worst.relaxPitch, m.pitch);
      worst.relaxBendLo = Math.min(worst.relaxBendLo, m.bend);
      worst.relaxBendHi = Math.max(worst.relaxBendHi, m.bend);
      worst.relaxWristX = Math.max(worst.relaxWristX, m.wristX);
    }
    checkSkin('relaxed');
    for (const key of ['timeline', 'projects', 'activity']) {
      f.driver.rehome();
      const s = serve(f, key), contact = f.contact(key);
      const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
      s.land(sequence);
      const segs = f.driver.action.segments, run = segs.find(x => x.gait === 'run'), trayWalk = segs.find(x => x.pickupLead);
      const ease = x => THREE.MathUtils.smootherstep(x, 0, 1);
      const speedAt = time => time <= 0 || time >= run.travelTime ? 0 : run.peak * ease(Math.min(1, time / run.rampIn)) * ease(Math.min(1, (run.travelTime - time) / run.rampOut));
      for (let k = 0; k * (1 / 30) <= run.duration; k++) {
        const time = k / 30;
        sequence.update(run.offset + time, contact.point, contact.normal); f.scene.updateMatrixWorld(true);
        if (speedAt(time) > .9) {
          const L = measureArm('L'), R = measureArm('R');
          for (const m of [L, R]) {
            worst.runAbd = Math.max(worst.runAbd, m.abduction);
            worst.runPitchMax = Math.max(worst.runPitchMax, m.pitch);
            worst.runBendLo = Math.min(worst.runBendLo, m.bend);
            worst.runBendHi = Math.max(worst.runBendHi, m.bend);
            worst.runAheadMin = Math.min(worst.runAheadMin, m.ahead);
            worst.runAheadMax = Math.max(worst.runAheadMax, m.ahead);
            worst.runBelowMin = Math.min(worst.runBelowMin, m.below);
          }
          worst.samples++;
          if (Math.abs(L.ahead - R.ahead) > .15) worst.alternate++;
        }
        if (k % 3 === 0) checkSkin(`${key} run ${time.toFixed(2)}`);
      }
      if (trayWalk) {
        for (let k = 0; k * (1 / 30) < Math.max(0, trayWalk.duration - .30); k++) {
          const time = k / 30;
          sequence.update(trayWalk.offset + time, contact.point, contact.normal); f.scene.updateMatrixWorld(true);
          for (const side of ['L', 'R']) {
            const m = measureArm(side);
            worst.trayAbd = Math.max(worst.trayAbd, m.abduction);
            worst.trayPitchMax = Math.max(worst.trayPitchMax, m.pitch);
          }
          if (k % 3 === 0) checkSkin(`${key} trayWalk ${time.toFixed(2)}`);
        }
      }
      sequence.finish();
      const homeDur = f.driver.planReturn();
      for (let k = 1; k * (1 / 30) <= homeDur; k++) {
        const time = Math.min(homeDur, k / 30);
        f.driver.discard(1.2 + time); f.scene.updateMatrixWorld(true);
        for (const side of ['L', 'R']) {
          const m = measureArm(side);
          worst.backAbd = Math.max(worst.backAbd, m.abduction);
          worst.backPitchMax = Math.max(worst.backPitchMax, m.pitch);
          worst.backBendLo = Math.min(worst.backBendLo, m.bend);
          worst.backBendHi = Math.max(worst.backBendHi, m.bend);
        }
        if (k % 4 === 0) checkSkin(`${key} Back ${time.toFixed(2)}`);
      }
      f.driver.finishDiscard(true);
    }
  }
  t.diagnostic(`relaxed: abd<=${worst.relaxAbd.toFixed(1)}°, pitch<=${worst.relaxPitch.toFixed(1)}°, bend ${worst.relaxBendLo.toFixed(1)}-${worst.relaxBendHi.toFixed(1)}°, wristX<=${worst.relaxWristX.toFixed(2)} | run(${worst.samples}): abd<=${worst.runAbd.toFixed(1)}°, pitch<=${worst.runPitchMax.toFixed(1)}°, bend ${worst.runBendLo.toFixed(1)}-${worst.runBendHi.toFixed(1)}°, ahead ${worst.runAheadMin.toFixed(2)}..${worst.runAheadMax.toFixed(2)}, below>=${worst.runBelowMin.toFixed(2)}, alt ${worst.alternate}/${worst.samples} | tray: abd<=${worst.trayAbd.toFixed(1)}°, pitch<=${worst.trayPitchMax.toFixed(1)}° | Back: abd<=${worst.backAbd.toFixed(1)}°, pitch<=${worst.backPitchMax.toFixed(1)}° | jacket inside ${worst.inside} (${worst.insideAt})`);
  assert(worst.samples > 20, 'the runs reach full speed');
  assert(worst.relaxAbd <= 28, `relaxed shoulders flare outward (${worst.relaxAbd.toFixed(1)} deg)`);
  assert(worst.relaxPitch <= -55, `relaxed forearms do not hang down (${worst.relaxPitch.toFixed(1)} deg)`);
  assert(worst.relaxBendLo >= 15 && worst.relaxBendHi <= 45, `relaxed elbows lock or curl (${worst.relaxBendLo.toFixed(1)}-${worst.relaxBendHi.toFixed(1)} deg)`);
  assert(worst.relaxWristX <= 1.22, `relaxed wrists flare wide (${worst.relaxWristX.toFixed(3)})`);
  assert(worst.runAbd <= 28, `running shoulders flare outward (${worst.runAbd.toFixed(1)} deg)`);
  assert(worst.runPitchMax <= -18, `running forearms lift horizontal/forward (${worst.runPitchMax.toFixed(1)} deg)`);
  assert(worst.runBendLo >= 15 && worst.runBendHi <= 55, `running elbows lock or box-carry (${worst.runBendLo.toFixed(1)}-${worst.runBendHi.toFixed(1)} deg)`);
  assert(worst.runAheadMin <= -0.15, `backswing wrist stays ahead of shoulder (${worst.runAheadMin.toFixed(3)})`);
  assert(worst.runAheadMax <= 0.72, `frontswing wrist reaches too far forward (${worst.runAheadMax.toFixed(3)})`);
  assert(worst.runBelowMin >= 0.85, `running wrists are carried too high (${worst.runBelowMin.toFixed(3)})`);
  assert(worst.alternate >= .6 * worst.samples, `running hands do not alternate (${worst.alternate} of ${worst.samples})`);
  assert(worst.trayAbd <= 28 && worst.trayPitchMax <= -50, `tray-walk carriage flares or lifts (${worst.trayAbd.toFixed(1)} / ${worst.trayPitchMax.toFixed(1)} deg)`);
  assert(worst.backAbd <= 28 && worst.backPitchMax <= -18, `Back return carriage flares or lifts (${worst.backAbd.toFixed(1)} / ${worst.backPitchMax.toFixed(1)} deg)`);
  assert.equal(worst.inside, 0, `empty-handed arm enters the jacket (${worst.inside} vertices at ${worst.insideAt})`);
});

// ---------------------------------------------------------------------------------------------------------------
// Shoulder-cap repair (2026-11-20). Root's review of the exact page camera: while running and throwing, each sleeve's
// top curled over the jacket's shoulder into a separate hooked band (on every full-body model). The rig builder had
// weighted the top 37 % of each sleeve to its Clavicle, blending into the UpperArm across the visible tube, so any
// upper-arm swing away from the carton hold sheared that band: its ring planes tipped up to 77 degrees off the tube's
// own centreline and the cap kept pointing the hold's way. The arm-review sleeves now follow their upper arms
// (scripts/frog/arm-review/arm_shoulder_cap.py). The sleeve's rings are the breadth-first layers of its mesh from the
// shoulder-end pole (47 per sleeve; tube rings of 48 vertices).
function sleeveRings(f) {
  const sleeves = f.nodes.Sleeves, g = sleeves.geometry, index = g.index.array, n = g.attributes.position.count, nb = Array.from({ length: n }, () => new Set());
  // Blender's glTF triangulation emits all 4,128 pure quads of Sleeves as consecutive triangle pairs sharing
  // the quad diagonal; dropping each pair's shared diagonal recovers Blender's exact quad topology (47 rings,
  // 2,066/2,066 exact vertex agreement with Blender's sleeve_side_rings).
  for (let k = 0; k < index.length; k += 6) {
    const t1 = [index[k], index[k + 1], index[k + 2]], t2 = [index[k + 3], index[k + 4], index[k + 5]];
    const shared = t1.filter(v => t2.includes(v));
    const diag = shared.length === 2 ? new Set(shared) : null;
    for (const tri of [t1, t2]) for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      if (diag && diag.has(a) && diag.has(b)) continue;
      nb[a].add(b); nb[b].add(a);
    }
  }
  const joints = f.driver.contract.skeleton.joints, p = i => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i), out = {};
  for (const side of ['L', 'R']) {
    const a = new THREE.Vector3().fromArray(joints[`UpperArm.${side}`].head), d = new THREE.Vector3().fromArray(joints[`Forearm.${side}`].head).sub(a).normalize();
    let pole = -1, best = Infinity;
    for (let i = 0; i < n; i++) { const q = p(i); if (q.x * (side === 'L' ? 1 : -1) <= .3) continue; const t = q.sub(a).dot(d); if (t < best) { best = t; pole = i; } }
    const depth = new Map([[pole, 0]]), queue = [pole];
    for (let h = 0; h < queue.length; h++) for (const j of nb[queue[h]]) if (!depth.has(j)) { depth.set(j, depth.get(queue[h]) + 1); queue.push(j); }
    const rings = []; for (const [i, k] of depth) (rings[k] ||= []).push(i);
    out[side] = rings;
  }
  return out;
}
// Per side: the largest tilt of a ring's plane away from square to the tube's local centreline over rings 8-24, and
// the smallest posed/bind mean ring radius over rings 7-24.
function sleeveBand(f, rings) {
  const sleeves = f.nodes.Sleeves, pts = skinnedPoints(sleeves), bind = sleeves.geometry.attributes.position, scale = f.nodes.Mascot.scale.x, out = {};
  const frame = (list, at) => {
    const c = new THREE.Vector3(); list.forEach(i => c.add(at(i))); c.divideScalar(list.length);
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0]; let r = 0;
    for (const i of list) { const q = at(i).sub(c), v = [q.x, q.y, q.z]; r += q.length(); for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) m[3 * x + y] += v[x] * v[y]; }
    return { c, m, r: r / list.length };
  };
  const normal = (m, guess) => {
    // the covariance's smallest axis: power iteration on (trace I - C)
    const tr = m[0] + m[4] + m[8], v = guess.clone().normalize();
    for (let k = 0; k < 40; k++) { const x = (tr - m[0]) * v.x - m[1] * v.y - m[2] * v.z, y = -m[3] * v.x + (tr - m[4]) * v.y - m[5] * v.z, z = -m[6] * v.x - m[7] * v.y + (tr - m[8]) * v.z; v.set(x, y, z).normalize(); }
    return v;
  };
  for (const side of ['L', 'R']) {
    const posed = rings[side].map(list => frame(list, i => pts[i].clone())), rest = rings[side].map(list => frame(list, i => new THREE.Vector3().fromBufferAttribute(bind, i)));
    let shear = 0, where = 0, collapse = Infinity;
    for (let k = 8; k <= 24; k++) {
      const axis = posed[k + 1].c.clone().sub(posed[k - 1].c).normalize(), n = normal(posed[k].m, axis);
      const tilt = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.abs(n.dot(axis)))));
      if (tilt > shear) { shear = tilt; where = k; }
    }
    for (let k = 7; k <= 24; k++) collapse = Math.min(collapse, posed[k].r / scale / rest[k].r);
    out[side] = { shear, where, collapse };
  }
  return out;
}
test('Each sleeve leaves the shoulder as one tube, without a hooked cap, through throws, runs, reaches, presses and sips', async t => {
  const f = await fixture({ frogAsset: 'mascot-rigged-arm-review' }), rings = sleeveRings(f);
  for (const side of ['L', 'R']) {
    assert.equal(rings[side].length, 47, `${side} sleeve: 47 rings from the shoulder-end pole`);
    assert(rings[side].slice(7, 40).every(r => r.length === 48), `${side} sleeve: the tube rings are whole 48-vertex sections`);
  }
  const worst = { shear: 0, collapse: Infinity, at: '', cat: '' };
  const measure = label => {
    f.scene.updateMatrixWorld(true); const m = sleeveBand(f, rings);
    for (const side of ['L', 'R']) {
      if (m[side].shear > worst.shear) Object.assign(worst, { shear: m[side].shear, at: `${label} ${side} ring ${m[side].where}` });
      if (m[side].collapse < worst.collapse) Object.assign(worst, { collapse: m[side].collapse, cat: `${label} ${side}` });
    }
    return m;
  };
  f.driver.rehome(); f.driver.idle(0); f.driver.idle(1.3); const hold = measure('hold');
  const holdShear = Math.max(hold.L.shear, hold.R.shear); worst.shear = 0; worst.collapse = Infinity;
  for (const time of [.16, .32, .45, .64, .9, 1.2]) { f.driver.discard(time); measure(`throw ${time}`); }
  f.driver.finishDiscard(); f.driver.rehome();
  for (const key of ['activity', 'timeline']) {
    f.driver.rehome();
    const s = serve(f, key), contact = f.contact(key);
    const sequence = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info); s.land(sequence);
    const segs = f.driver.action.segments, run = segs.find(x => x.gait === 'run'), press = segs.find(x => x.type === 'press'), pickup = segs.find(x => x.type === 'pickup');
    for (const u of [.15, .35, .55, .75, .95]) { sequence.update(run.offset + u * run.duration, contact.point, contact.normal); measure(`${key} run ${u}`); }
    for (const clip of [.4, .733333, 1.1]) { sequence.update(press.offset + clip / f.driver.action.pressRate, contact.point, contact.normal); measure(`${key} press ${clip}`); }
    for (const time of [.3, .6, .9]) { sequence.update(pickup.offset + time * pickup.duration, contact.point, contact.normal); measure(`${key} pickup ${time}`); }
    let held = null;
    for (let time = 0; time <= sequence.duration + 1e-9; time += 1 / 60) { const o = sequence.update(time, contact.point, contact.normal); if (!held && o.flight >= 1) { held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held); } }
    sequence.finish();
    // Back: the throw, then the run home (the pose depends on the moment only).
    const home = f.driver.planReturn();
    for (const time of [.3, .9, 1.2 + .3 * home, 1.2 + .6 * home]) { f.driver.discard(time); measure(`${key} Back ${time.toFixed(2)}`); }
    held?.removeFromParent(); f.driver.setDrink(null); f.driver.finishDiscard(true);
    // the arms rising back into the returned carton
    f.driver.idle(20); f.driver.idle(20.25); measure(`${key} carton raise`); f.driver.rehome();
  }
  for (const key of ['projects', 'timeline', 'activity']) {
    f.driver.rehome(); f.driver.idle(0);
    const h = f.machine.getObjectByName(`Drink_${key}`).clone(true); h.position.set(0, 0, 0); h.visible = true;
    prepareServedDrink(h); h.userData.grip = fitDrink(h, DRINKS[key], f.nodes.Box, f.nodes.Straw); f.nodes.DrinkRig.add(h); f.driver.setDrink(h);
    for (const lift of [.5, 1]) { f.driver.idle(9, lift, DRINKS[key]); measure(`${key} sip ${lift}`); }
    h.removeFromParent(); f.driver.setDrink(null);
  }
  t.diagnostic(`sleeve ring tilt off square to the tube: hold ${holdShear.toFixed(1)}, worst ${worst.shear.toFixed(1)} deg (${worst.at}); smallest section ${worst.collapse.toFixed(3)} of its bind radius (${worst.cat})`);
  assert(worst.shear <= holdShear + 8, `a sleeve's shoulder band shears into a hook (${worst.shear.toFixed(1)} deg vs ${holdShear.toFixed(1)} at the hold, ${worst.at})`);
  assert(worst.collapse >= .85, `a sleeve's shoulder band collapses (${worst.collapse.toFixed(3)} of its radius, ${worst.cat})`);
});

// The rigid sleeves' crowns sit inside the head's wide underside at the carton hold (the bind seam the press test
// subtracts). Rising arms would carry them further in, and arms swinging out would lift the shoulder dome's outer
// side: SleeveCrown / SleeveDome (Blender MCP push-out at the deepest sip / the relaxed hang) tuck those parts under
// the head, weighted by how far their own reference points rise in the chest's frame. They are off at the carton
// hold, exactly on at their reference poses, depend only on the moment, and no sip of any drink pushes a sleeve
// into the head group beyond the hold's seam.
test('The shoulder correctives are off at the carton hold, track their reference poses and keep every sip out of the head', async t => {
  const f = await fixture({ frogAsset: 'mascot-rigged-arm-review' }), sleeves = f.nodes.Sleeves, sd = sleeves.morphTargetDictionary, si = sleeves.morphTargetInfluences;
  const names = ['SleeveCrown.L', 'SleeveCrown.R', 'SleeveDome.L', 'SleeveDome.R'];
  assert.deepEqual(names.filter(n => !(n in sd)), [], 'the arm-review sleeves carry their shoulder correctives');
  const value = n => si[sd[n]];
  f.driver.rehome(); assert(names.every(n => value(n) === 0), 'the carton hold (rest) leaves the sleeves as sculpted');
  f.driver.idle(0); f.driver.idle(1.3); assert(names.every(n => value(n) < 1e-3), `the idle carton hold keeps the sculpt (${names.map(value).map(v => v.toFixed(4))})`);
  // the dome's reference: the relaxed hang at the end of the throw
  f.driver.discard(1.2); const dome = ['SleeveDome.L', 'SleeveDome.R'].map(value);
  f.driver.finishDiscard(); f.driver.rehome();
  const sleeveSide = dominantBones(sleeves), keep = side => sleeveSide.map(n => n.endsWith(side));
  const head = () => ['Head', 'Lips', 'VisorFrame', 'VisorLenses'].flatMap(name => skinnedTriangles(f.nodes[name]));
  const pairs = () => { f.scene.updateMatrixWorld(true); const h = head(); return ['R', 'L'].map(side => trianglePairs(skinnedTriangles(sleeves, keep(side)), h)); };
  const bind = pairs(), worst = [-Infinity, -Infinity], where = ['', '']; let crown = null;
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome(); f.driver.idle(0);
    const h = f.machine.getObjectByName(`Drink_${key}`).clone(true); h.position.set(0, 0, 0); h.visible = true;
    prepareServedDrink(h); h.userData.grip = fitDrink(h, DRINKS[key], f.nodes.Box, f.nodes.Straw); f.nodes.DrinkRig.add(h); f.driver.setDrink(h);
    for (const lift of [.25, .5, .75, 1]) {
      // the page's head lean toward the straw (sip.js at full lean, x0.75 pitch) scales with the lift
      f.nodes.HeadSquash.quaternion.setFromEuler(new THREE.Euler(.75 * (.040 + .018) * lift, .05 * lift, 0)); f.nodes.HeadSquash.updateWorldMatrix(true, true);
      f.driver.idle(9, lift, DRINKS[key]);
      if (key === 'projects' && lift === 1) crown = ['SleeveCrown.L', 'SleeveCrown.R'].map(value);
      pairs().forEach((v, i) => { if (v - bind[i] > worst[i]) { worst[i] = v - bind[i]; where[i] = `${key} lift ${lift}`; } });
    }
    f.nodes.HeadSquash.quaternion.identity(); f.nodes.HeadSquash.updateWorldMatrix(true, true);
    h.removeFromParent(); f.driver.setDrink(null);
  }
  // the moment alone sets them: a hitching timeline through a whole selection gives the dense run's values
  const tray = wp(f.machine.getObjectByName('DispensedDrink')), drink = f.machine.getObjectByName('Drink_projects').clone(true); drink.position.set(0, 0, 0);
  prepareServedDrink(drink); drink.userData.grip = fitDrink(drink, DRINKS.projects, f.nodes.Box, f.nodes.Straw); drink.updateMatrix();
  f.driver.rehome();
  const target = f.contact('projects'), sequence = f.driver.makeSequence(target.point, target.normal, tray, drink.matrix, drink.userData.grip.bodyRadius * drink.scale.x);
  const reference = new Map(), times = []; let span = 0;
  for (let time = 0; time < sequence.duration; time += 1 / 120) times.push(time);
  for (const time of times) { sequence.update(time, target.point, target.normal); reference.set(time, names.map(value)); span = Math.max(span, ...names.map(value)); }
  for (const time of times.filter((_, i) => i % 7 === 0).reverse()) {
    sequence.update(time, target.point, target.normal);
    names.forEach((n, k) => assert(Math.abs(value(n) - reference.get(time)[k]) < 1e-9, `${n} at ${time.toFixed(3)} depends on history`));
  }
  sequence.finish();
  t.diagnostic(`reference weights: crown ${crown.map(v => v.toFixed(3))} at the Projects full sip, dome ${dome.map(v => v.toFixed(3))} at the relaxed hang; largest weight in a selection ${span.toFixed(3)}; sip sleeve/head pairs beyond the hold (R/L): ${worst.join('/')} (${where.join(' / ')})`);
  for (const w of [...crown, ...dome]) assert(Math.abs(w - 1) < .02, `a shoulder corrective is off its reference pose (${w.toFixed(4)})`);
  assert.deepEqual(worst.map(v => Math.max(0, v)), [0, 0], `a sip pushes a sleeve into the head group (${worst.join('/')} at ${where.join(' / ')})`);
});

// Hand, wrist, and forearm repair (2026-11-28): empty hands on the arm-review derivative roll palms cleanly
// inward (and slightly back toward the thighs, thumbs down-forward) with L/R mirror symmetry and bounded
// forearm-shared wrist twist; WristRelax smooths the straightened carton wrist without moving rigid palm/finger
// vertices; relaxed fingers stay gently attached without tearing; and the forearm tapers smoothly into the wrist
// without a Popeye bulge or pinched neck, un-hooked smooth fingers and live stateless finger dynamics.
test('Arm-review empty hands keep inward mirrored palms, smooth wrists, un-hooked dynamic fingers and continuous catch orientations', async t => {
  const f = await fixture({ frogAsset: 'mascot-rigged-arm-review' }), hand = f.nodes.Hand;
  const hd = hand.morphTargetDictionary, hi = hand.morphTargetInfluences;
  for (const k of ['WristRelax.L', 'WristRelax.R', 'HandCurl.L', 'HandCurl.R', 'HandOpen.L', 'HandOpen.R']) {
    assert(k in hd, `arm-review carries ${k}`);
  }
  const bindPalm = { L: new THREE.Vector3(-.9031, .1256, -.4106).normalize(), R: new THREE.Vector3(.8442, -.0585, -.5328).normalize() };
  const palmLocal = {}, handRestRel = {};
  f.driver.rehome(); f.scene.updateMatrixWorld(true);
  const mq0 = f.nodes.Mascot.getWorldQuaternion(new THREE.Quaternion());
  for (const side of ['L', 'R']) {
    const hq0 = f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion());
    const fq0 = f.nodes[`Forearm${side}`].getWorldQuaternion(new THREE.Quaternion());
    palmLocal[side] = bindPalm[side].clone().applyQuaternion(mq0).applyQuaternion(hq0.clone().invert());
    handRestRel[side] = fq0.clone().invert().multiply(hq0);
  }
  const wristTwistDeg = side => {
    const fq = f.nodes[`Forearm${side}`].getWorldQuaternion(new THREE.Quaternion());
    const hq = f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion());
    const rel = fq.invert().multiply(hq), d = handRestRel[side].clone().invert().multiply(rel);
    const axis = f.nodes[`Hand${side}`].position.clone().normalize();
    let ang = 2 * Math.atan2(d.x * axis.x + d.y * axis.y + d.z * axis.z, d.w);
    if (ang > Math.PI) ang -= 2 * Math.PI;
    if (ang < -Math.PI) ang += 2 * Math.PI;
    return Math.abs(THREE.MathUtils.radToDeg(ang));
  };
  const palmFrog = side => {
    const invM = f.nodes.Mascot.getWorldQuaternion(new THREE.Quaternion()).invert();
    return palmLocal[side].clone().applyQuaternion(f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(invM).normalize();
  };

  // Hold: WristRelax / HandCurl / HandOpen are 0; forcing WristRelax moves no rigid Hand vertices (< 1e-6).
  f.driver.rehome(); f.driver.idle(0);
  for (const k of ['WristRelax.L', 'WristRelax.R', 'HandCurl.L', 'HandCurl.R', 'HandOpen.L', 'HandOpen.R']) {
    assert.equal(hi[hd[k]], 0, `${k} off at hold`);
  }
  const rigidIdx = f.driver.rightVertices;
  const savedInf = hi.slice();
  hi.fill(0); const p0 = rigidIdx.map(i => hand.getVertexPosition(i, new THREE.Vector3()));
  hi[hd['WristRelax.R']] = 1;
  let maxWristRigid = 0;
  rigidIdx.forEach((i, k) => { maxWristRigid = Math.max(maxWristRigid, hand.getVertexPosition(i, new THREE.Vector3()).distanceTo(p0[k])); });
  hi.splice(0, savedInf.length, ...savedInf);
  assert(maxWristRigid < 1e-6, `WristRelax.R moves rigid palm/finger vertices by ${maxWristRigid}`);

  // Connected islands of Hand (2 arm/palm shells + 8 698-vert digit capsules).
  const bindPos = hand.geometry.attributes.position, idxBuf = hand.geometry.index, nV = bindPos.count;
  const adj = Array.from({ length: nV }, () => new Set());
  for (let k = 0; k < idxBuf.count; k += 3) {
    const a = idxBuf.getX(k), b = idxBuf.getX(k + 1), c = idxBuf.getX(k + 2);
    adj[a].add(b); adj[a].add(c); adj[b].add(a); adj[b].add(c); adj[c].add(a); adj[c].add(b);
  }
  const vis = new Uint8Array(nV), islOf = new Int32Array(nV).fill(-1), islands = [];
  for (let i = 0; i < nV; i++) {
    if (vis[i]) continue;
    const comp = [], q = [i]; vis[i] = 1;
    while (q.length) { const u = q.pop(); comp.push(u); for (const v of adj[u]) if (!vis[v]) { vis[v] = 1; q.push(v); } }
    islands.push(comp);
  }
  islands.sort((a, b) => b.length - a.length);
  islands.forEach((comp, k) => comp.forEach(u => { islOf[u] = k; }));
  assert.equal(islands.length, 10, 'Hand mesh has 2 arm/palm shells + 8 digit capsules');

  // Bind-frame evaluation helper for exact morph-composition checks (palm + digit islands).
  const bindPts = wMap => {
    const prev = hi.slice();
    hi.fill(0);
    for (const [k, v] of Object.entries(wMap)) hi[hd[k]] = v;
    const pts = Array.from({ length: nV }, (_, i) => {
      const p = new THREE.Vector3().fromBufferAttribute(bindPos, i);
      for (let m = 0; m < hi.length; m++) {
        if (!hi[m]) continue;
        const a = hand.geometry.morphAttributes.position[m];
        p.x += hi[m] * a.getX(i); p.y += hi[m] * a.getY(i); p.z += hi[m] * a.getZ(i);
      }
      return p;
    });
    hi.splice(0, prev.length, ...prev);
    return pts;
  };
  const edgeRatio = (A, B, filter) => {
    let best = 1;
    for (let k = 0; k < idxBuf.count; k += 3) {
      const tri = [idxBuf.getX(k), idxBuf.getX(k + 1), idxBuf.getX(k + 2)];
      for (const [a, b] of [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]]) {
        if (!filter(a, b)) continue;
        const d0 = A[a].distanceTo(A[b]), d1 = B[a].distanceTo(B[b]);
        if (d0 < 1e-6) continue;
        best = Math.max(best, Math.max(d1 / d0, d0 / Math.max(d1, 1e-9)));
      }
    }
    return best;
  };
  const P_base = bindPts({});
  const P_rel = bindPts({ 'HandRelax.L': 1, 'HandRelax.R': 1 });
  const P_curl = bindPts({ 'HandRelax.L': 1, 'HandRelax.R': 1, 'HandCurl.L': 1, 'HandCurl.R': 1 });
  const P_curl5 = bindPts({ 'HandRelax.L': 1, 'HandRelax.R': 1, 'HandCurl.L': .5, 'HandCurl.R': .5 });
  const P_open = bindPts({ 'HandRelax.L': 1, 'HandRelax.R': 1, 'HandOpen.L': 1, 'HandOpen.R': 1 });
  const P_open5 = bindPts({ 'HandRelax.L': 1, 'HandRelax.R': 1, 'HandOpen.L': .5, 'HandOpen.R': .5 });

  // HandCurl / HandOpen move zero palm vertices; palm slimming < 1.55x; digit dynamics & mid-blends < 1.45x.
  let maxPalmDyn = 0;
  for (let i = 0; i < nV; i++) if (islOf[i] < 2) {
    maxPalmDyn = Math.max(maxPalmDyn, P_curl[i].distanceTo(P_rel[i]), P_open[i].distanceTo(P_rel[i]));
  }
  assert(maxPalmDyn < 1e-6, `HandCurl/HandOpen moved palm vertices by ${maxPalmDyn}`);
  const palmStretch = edgeRatio(P_base, P_rel, (a, b) => islOf[a] < 2 && islOf[b] < 2);
  const curlStretch = Math.max(
    edgeRatio(P_rel, P_curl, (a, b) => islOf[a] >= 2 && islOf[b] >= 2),
    edgeRatio(P_rel, P_curl5, (a, b) => islOf[a] >= 2 && islOf[b] >= 2),
  );
  const openStretch = Math.max(
    edgeRatio(P_rel, P_open, (a, b) => islOf[a] >= 2 && islOf[b] >= 2),
    edgeRatio(P_rel, P_open5, (a, b) => islOf[a] >= 2 && islOf[b] >= 2),
  );
  assert(palmStretch < 1.45, `HandRelax stretches palm edges ${palmStretch.toFixed(3)}x >= 1.45x`);
  assert(curlStretch < 1.45, `HandCurl stretches digit edges ${curlStretch.toFixed(3)}x >= 1.45x`);
  assert(openStretch < 1.45, `HandOpen stretches digit edges ${openStretch.toFixed(3)}x >= 1.45x`);

  // R1: Un-hooked smooth fingertips (no carton-corner J-hook kink; ring turn < 12 deg; HandRelax tip < 55 deg; uniform shaft rings).
  let maxRingTurnRel = 0, maxTipDegRel = 0, maxShaftUnif = 0;
  for (let k = 2; k < 10; k++) {
    const comp = islands[k], palmC = islands[k < 6 ? 0 : 1].reduce((s, u) => s.add(P_base[u]), new THREE.Vector3()).divideScalar(islands[k < 6 ? 0 : 1].length);
    const poles = comp.filter(u => adj[u].size >= 16);
    assert.equal(poles.length, 2, `digit island ${k} has 2 capsule poles`);
    const prox = P_base[poles[0]].distanceTo(palmC) < P_base[poles[1]].distanceTo(palmC) ? poles[0] : poles[1];
    const dist = new Map([[prox, 0]]), q = [prox];
    for (let h = 0; h < q.length; h++) {
      const u = q[h], d = dist.get(u);
      for (const v of adj[u]) if (!dist.has(v)) { dist.set(v, d + 1); q.push(v); }
    }
    const rings = Array.from({ length: 31 }, () => []);
    for (const [u, d] of dist) if (d < 31) rings[d].push(u);
    const C = rings.map(rv => rv.reduce((s, u) => s.add(P_rel[u]), new THREE.Vector3()).divideScalar(rv.length));
    const T = C.map((_, r) => (r === 0 ? C[1].clone().sub(C[0]) : r === 30 ? C[30].clone().sub(C[29]) : C[r + 1].clone().sub(C[r - 1])).normalize());
    const d0 = C[6].clone().sub(C[1]).normalize();
    maxTipDegRel = Math.max(maxTipDegRel, THREE.MathUtils.radToDeg(T[28].angleTo(d0)));
    for (let r = 6; r < 29; r++) maxRingTurnRel = Math.max(maxRingTurnRel, THREE.MathUtils.radToDeg(T[r].angleTo(T[r + 1])));
    for (let r = 8; r <= 23; r++) {
      let lo = Infinity, hiL = 0;
      for (const u of rings[r]) for (const v of adj[u]) if (dist.get(v) === r + 1) {
        const len = P_rel[u].distanceTo(P_rel[v]); lo = Math.min(lo, len); hiL = Math.max(hiL, len);
      }
      if (lo > 1e-6) maxShaftUnif = Math.max(maxShaftUnif, hiL / lo);
    }
  }
  assert(maxRingTurnRel < 12, `HandRelax has sharp finger kink (${maxRingTurnRel.toFixed(2)} deg >= 12 deg)`);
  assert(maxTipDegRel < 55, `HandRelax fingertip hooks past 55 deg (${maxTipDegRel.toFixed(2)} deg)`);
  assert(maxShaftUnif < 2.2, `HandRelax shaft ring edges uneven (${maxShaftUnif.toFixed(2)}x >= 2.2x)`);

  // Relaxed hang: inward mirrored palms, bounded twist, smooth forearm->wrist taper.
  f.driver.discard(1.2); f.scene.updateMatrixWorld(true);
  assert(hi[hd['WristRelax.L']] > .99 && hi[hd['WristRelax.R']] > .99, 'WristRelax active on relaxed empty hands');
  const pL = palmFrog('L'), pR = palmFrog('R');
  const pRmir = new THREE.Vector3(-pR.x, pR.y, pR.z);
  const mirrorDeg = THREE.MathUtils.radToDeg(pL.angleTo(pRmir));
  const twL = wristTwistDeg('L'), twR = wristTwistDeg('R');
  assert(-pL.x >= .85 && pR.x >= .85, `relaxed palms face inward (L ${(-pL.x).toFixed(3)}, R ${pR.x.toFixed(3)})`);
  assert(pL.z <= .10 && pR.z <= .10, `relaxed palms are not supinated forward (L ${pL.z.toFixed(3)}, R ${pR.z.toFixed(3)})`);
  assert(mirrorDeg <= 5, `relaxed L/R palm mirror error ${mirrorDeg.toFixed(3)} deg > 5 deg`);
  assert(twL <= 30 && twR <= 30, `relaxed wrist twist exceeds 30 deg (L ${twL.toFixed(1)}, R ${twR.toFixed(1)})`);

  // Throw release splay: stays wrapped on carton at exact detach (0.533333 s -> zero clipping), then opens cleanly after separation (0.65 s).
  f.driver.rehome(); f.driver.discard(.533333);
  assert.equal(hi[hd['HandRelax.L']], 0, 'HandRelax.L stays 0 until carton detaches at 0.533333 s');
  assert.equal(hi[hd['HandOpen.L']], 0, 'HandOpen.L stays 0 until carton detaches at 0.533333 s');
  f.driver.discard(.65);
  const releaseOpenL = hi[hd['HandOpen.L']];
  assert(releaseOpenL > .70, `post-release HandOpen.L too stiff (${releaseOpenL.toFixed(3)} <= 0.70)`);

  // Interrupted carton raise carries ArmLine continuously (no 1-frame drop) and completed raise replays identically on rewind.
  f.driver.finishDiscard(true); f.driver.idle(30); f.driver.idle(30.25);
  const preArmLineL = hi[hd['ArmLine.L']], preArmLineR = hi[hd['ArmLine.R']];
  f.driver.discard(1.6 / 120);
  assert(Math.abs(hi[hd['ArmLine.L']] - preArmLineL) < .08 && Math.abs(hi[hd['ArmLine.R']] - preArmLineR) < .08,
    `interrupted raise dropped ArmLine (L ${preArmLineL.toFixed(3)}->${hi[hd['ArmLine.L']].toFixed(3)}, R ${preArmLineR.toFixed(3)}->${hi[hd['ArmLine.R']].toFixed(3)})`);
  f.driver.finishDiscard(true); f.driver.idle(31); f.driver.idle(31.25); f.scene.updateMatrixWorld(true);
  const seekRefRelax = hi[hd['HandRelax.L']], seekRefQ = f.nodes.ForearmR.getWorldQuaternion(new THREE.Quaternion());
  f.driver.idle(31.6); f.driver.idle(31.25); f.scene.updateMatrixWorld(true);
  assert(Math.abs(hi[hd['HandRelax.L']] - seekRefRelax) < 1e-9, 'completed raise failed HandRelax reverse seek');
  assert(seekRefQ.angleTo(f.nodes.ForearmR.getWorldQuaternion(new THREE.Quaternion())) < 1e-6, 'completed raise failed ForearmR reverse seek');

  // Forearm->wrist silhouette smoothness (no Popeye belly / pinched neck).
  f.driver.rehome(); f.driver.discard(1.2); f.scene.updateMatrixWorld(true);
  hand.skeleton.update();
  const skinned = Array.from({ length: nV }, (_, i) => hand.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(hand.matrixWorld));
  const scale = f.nodes.Mascot.scale.x;
  const wristRatios = {};
  for (const side of ['L', 'R']) {
    const E = wp(f.nodes[`Forearm${side}`]), Wr = wp(f.nodes[`Hand${side}`]), u = Wr.clone().sub(E), L = u.length(); u.divideScalar(L);
    const sIdx = hand.geometry.attributes.skinIndex, sW = hand.geometry.attributes.skinWeight;
    const fBone = hand.skeleton.bones.indexOf(f.nodes[`Forearm${side}`]), hBone = hand.skeleton.bones.indexOf(f.nodes[`Hand${side}`]);
    const armVerts = [];
    for (let i = 0; i < nV; i++) {
      let wf = 0, wh = 0;
      for (let j = 0; j < 4; j++) { const b = sIdx.getComponent(i, j), w = sW.getComponent(i, j); if (b === fBone) wf += w; if (b === hBone) wh += w; }
      if (wf > .01 || wh > .01) armVerts.push(i);
    }
    const ringMeanR = t0 => {
      const rs = [];
      for (const i of armVerts) {
        const q = skinned[i].clone().sub(E), tt = q.dot(u) / L;
        if (Math.abs(tt - t0) <= .035) rs.push(q.addScaledVector(u, -tt * L));
      }
      const c = rs.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(rs.length);
      return rs.reduce((a, p) => a + p.distanceTo(c), 0) / rs.length / scale;
    };
    const belly = Math.max(...[.25, .30, .35].map(ringMeanR));
    const neck = Math.min(...[.80, .85, .90, .95].map(ringMeanR));
    wristRatios[side] = neck / belly;
    assert(wristRatios[side] >= .76, `${side} forearm/wrist ratio too pinched (${wristRatios[side].toFixed(3)} < 0.76)`);
  }
  f.driver.finishDiscard();

  // Catch continuity + dynamic non-stiff run curl & pre-grasp open + stateless reverse replay + zero hold/sip weights.
  let maxCatchQuatDeg = 0, maxEmptyTwist = Math.max(twL, twR), maxRunCurlSpread = 0, maxPreGraspOpen = 0, maxReplayErr = 0;
  for (const key of Object.keys(DRINKS)) {
    f.driver.rehome();
    const s = serve(f, key), contact = f.contact(key);
    const seq = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
    s.land(seq);
    const segs = f.driver.action.segments, run = segs.find(x => x.gait === 'run'), press = segs.find(x => x.type === 'press'), pickup = segs.find(x => x.type === 'pickup');
    if (run) {
      let loC = 1, hiC = 0;
      for (let u = .15; u <= .85; u += .03) {
        seq.update(run.offset + u * run.duration, contact.point, contact.normal); f.scene.updateMatrixWorld(true);
        loC = Math.min(loC, hi[hd['HandCurl.L']]); hiC = Math.max(hiC, hi[hd['HandCurl.L']]);
        maxEmptyTwist = Math.max(maxEmptyTwist, wristTwistDeg('L'), wristTwistDeg('R'));
      }
      maxRunCurlSpread = Math.max(maxRunCurlSpread, hiC - loC);
    }
    if (pickup) {
      seq.update(pickup.offset + .42 / f.driver.action.pickupRate, contact.point, contact.normal);
      maxPreGraspOpen = Math.max(maxPreGraspOpen, Math.min(hi[hd['HandOpen.L']], hi[hd['HandOpen.R']]));
    }
    seq.update(press.offset + .733333 / f.driver.action.pressRate, contact.point, contact.normal);
    assert(hi[hd['WristRelax.R']] < .01 && hi[hd['HandCurl.R']] < .01 && hi[hd['HandOpen.R']] < .01, `${key}: R hand morphs must be 0 at press peak`);
    const forward = [];
    let held = null;
    for (let time = 0; time <= seq.duration + 1e-9; time += 1 / 60) {
      const o = seq.update(time, contact.point, contact.normal);
      if (key === 'activity' && !held) forward.push([time, hi[hd['HandRelax.L']], hi[hd['HandCurl.L']], hi[hd['HandOpen.L']], hi[hd['HandRelax.R']], hi[hd['HandCurl.R']], hi[hd['HandOpen.R']]]);
      if (!held && o.flight >= 1) {
        f.scene.updateMatrixWorld(true);
        const qBefore = ['L', 'R'].map(side => f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion()));
        held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
        f.scene.updateMatrixWorld(true);
        ['L', 'R'].forEach((side, idx) => {
          const deg = THREE.MathUtils.radToDeg(qBefore[idx].angleTo(f.nodes[`Hand${side}`].getWorldQuaternion(new THREE.Quaternion())));
          maxCatchQuatDeg = Math.max(maxCatchQuatDeg, deg);
        });
      }
    }
    // Reverse-order stateless replay of dynamic finger morphs on activity selection before catch.
    if (key === 'activity') {
      held?.removeFromParent(); f.driver.setDrink(null); held = null;
      for (let i = forward.length - 1; i >= 0; i -= 5) {
        const [time, ...refW] = forward[i];
        seq.update(time, contact.point, contact.normal);
        const curW = [hi[hd['HandRelax.L']], hi[hd['HandCurl.L']], hi[hd['HandOpen.L']], hi[hd['HandRelax.R']], hi[hd['HandCurl.R']], hi[hd['HandOpen.R']]];
        curW.forEach((v, j) => { maxReplayErr = Math.max(maxReplayErr, Math.abs(v - refW[j])); });
      }
      held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held);
    }
    seq.finish();
    f.driver.idle(9, 1, DRINKS[key]);
    for (const k of ['WristRelax.L', 'WristRelax.R', 'HandCurl.L', 'HandCurl.R', 'HandOpen.L', 'HandOpen.R']) {
      assert.equal(hi[hd[k]], 0, `${key} sip: ${k} must be 0`);
    }
    held?.removeFromParent(); f.driver.setDrink(null);
  }
  assert(maxRunCurlSpread > .30, `run fingers stay too stiff (curl spread ${maxRunCurlSpread.toFixed(3)} <= 0.30)`);
  assert(maxPreGraspOpen > .70, `pre-grasp HandOpen too low (${maxPreGraspOpen.toFixed(3)} <= 0.70)`);
  assert(maxReplayErr < 1e-9, `dynamic finger weights depend on history (${maxReplayErr})`);
  assert(maxEmptyTwist <= 30, `empty wrist twist ${maxEmptyTwist.toFixed(1)} deg > 30 deg`);
  assert(maxCatchQuatDeg < 1, `catch hand quaternion jumps ${maxCatchQuatDeg.toFixed(3)} deg >= 1 deg`);
  t.diagnostic(`palms L=(${pL.x.toFixed(3)},${pL.y.toFixed(3)},${pL.z.toFixed(3)}) R=(${pR.x.toFixed(3)},${pR.y.toFixed(3)},${pR.z.toFixed(3)}), mirror ${mirrorDeg.toFixed(3)} deg, twist ${maxEmptyTwist.toFixed(1)} deg, neck/belly L=${wristRatios.L.toFixed(3)} R=${wristRatios.R.toFixed(3)}, edges palm=${palmStretch.toFixed(3)}x curl=${curlStretch.toFixed(3)}x open=${openStretch.toFixed(3)}x shaftUnif=${maxShaftUnif.toFixed(2)}x, kink ${maxRingTurnRel.toFixed(2)} deg, tip ${maxTipDegRel.toFixed(1)} deg, dyn runSpread=${maxRunCurlSpread.toFixed(2)} relOpen=${releaseOpenL.toFixed(2)} preOpen=${maxPreGraspOpen.toFixed(2)} replay=${maxReplayErr}, catch ${maxCatchQuatDeg.toFixed(4)} deg`);
});

// Faithful whole-body polish + fast pacing + palmHull verification (2026-11-28):
// verifies clean Lips shading & additive morphs, tapered Base torso, diaper-free Shorts,
// planted Legs, prebaked Hand palmHull, faster click-to-open unlocks, and strict < 6.2 deg / 120 Hz
// continuity across all 16 routes (including early throw-launch -> run handoff).
test('Polished arm-review frog preserves Lips shape with clean shading, fixes Shorts/Base/Legs, uses palmHull, and stays < 6.2 deg/120Hz with fast pacing', async t => {
  const [orig, pol] = await Promise.all([asset('mascot-rigged-body-review'), asset('mascot-rigged-arm-review')]);
  const oNodes = {}, pNodes = {};
  orig.scene.traverse(o => oNodes[o.name] = o);
  pol.scene.traverse(o => pNodes[o.name] = o);

  // 1. Head, VisorFrame, VisorLenses, and Lips neutral geometry are 100% preserved
  for (const name of ['Head', 'VisorFrame', 'VisorLenses', 'Lips']) {
    const a = oNodes[name].geometry.attributes.position, b = pNodes[name].geometry.attributes.position;
    assert.equal(a.count, b.count, `${name} vertex count unchanged`);
    let maxDiff = 0;
    for (let i = 0; i < a.count; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(a.getX(i) - b.getX(i)), Math.abs(a.getY(i) - b.getY(i)), Math.abs(a.getZ(i) - b.getZ(i)));
    }
    assert(maxDiff < 1e-6, `${name} neutral geometry moved by ${maxDiff}`);
  }

  // 2. Lips dark shading repaired (zero crushed dark vertices) + additive Smile/Smirk/Effort morphs
  const lipCol = pNodes.Lips.geometry.attributes.color;
  let minLipR = Infinity;
  for (let i = 0; i < lipCol.count; i++) minLipR = Math.min(minLipR, lipCol.getX(i));
  assert(minLipR >= .45, `Lips still has crushed dark vertex color R=${minLipR.toFixed(4)}`);
  for (const mName of ['Smile', 'Smirk', 'Effort']) {
    assert(mName in pNodes.Lips.morphTargetDictionary, `Lips carries additive ${mName} morph`);
  }

  // 3. Base tapered on both X & Z (glTF depth; broad rounded shoulders < 0.94, trim waist/hem < 0.88),
  //    Shorts high-rise & diaper-free, Legs upper-thigh capped below hip pivot & floor preserved, palmHull present.
  pNodes.Base.geometry.computeBoundingBox();
  const baseBox = pNodes.Base.geometry.boundingBox;
  assert(baseBox.max.x < .94 && baseBox.max.z < .80 && baseBox.min.z > -.80, `Base retains bell flare (${JSON.stringify(baseBox.min)}..${JSON.stringify(baseBox.max)})`);
  const basePos = pNodes.Base.geometry.attributes.position;
  let hemMaxX = 0;
  for (let i = 0; i < basePos.count; i++) if (basePos.getY(i) < -.85) hemMaxX = Math.max(hemMaxX, Math.abs(basePos.getX(i)));
  assert(hemMaxX < .88, `Base lower hem retains bell flare (${hemMaxX.toFixed(3)})`);
  oNodes.Legs.geometry.computeBoundingBox(); pNodes.Legs.geometry.computeBoundingBox();
  pNodes.Shorts.geometry.computeBoundingBox(); pNodes.Sleeves.geometry.computeBoundingBox();
  near(pNodes.Legs.geometry.boundingBox.min.y, oNodes.Legs.geometry.boundingBox.min.y, 1e-4);
  assert(pNodes.Legs.geometry.boundingBox.max.y <= -1.24, `Legs hidden upper thigh rises above hip pivot (${pNodes.Legs.geometry.boundingBox.max.y.toFixed(3)})`);
  assert(pNodes.Shorts.geometry.boundingBox.max.y >= -0.95, `Shorts high-rise waistband dropped below Base hem (${pNodes.Shorts.geometry.boundingBox.max.y.toFixed(3)})`);
  const slPos = pNodes.Sleeves.geometry.attributes.position;
  let slMaxX = 0;
  for (let i = 0; i < slPos.count; i++) slMaxX = Math.max(slMaxX, Math.abs(slPos.getX(i)));
  assert(slMaxX < 1.12, `Sleeves still jut wide past head (${slMaxX.toFixed(3)})`);
  const hull = pNodes.Hand.userData?.palmHull;
  assert(Array.isArray(hull) && hull.length > 50 && hull.length < 900, `Hand carries compact palmHull (${hull?.length})`);

  // 4. All 16 routes (desktop + phone) under 6.2 deg / 120 Hz including early throw-launch -> run handoff, with fast unlock times
  for (const phone of [false, true]) {
    const f = await fixture({ phone, frogAsset: 'mascot-rigged-arm-review' });
    assert.equal(f.driver.fastPacing, true, 'arm-review activates fastPacing');
    const throwWall = f.driver.throwLaunchAt / f.driver.discardRate;
    let worst = { deg: 0, at: '' }, maxUnlock = 0;
    for (const key of Object.keys(DRINKS)) {
      f.driver.rehome();
      const s = serve(f, key), contact = f.contact(key);
      const dStep = f.driver.discardRate / 120;
      f.driver.idle(0);
      let prev = worldQuats(f);
      for (let time = dStep; time <= f.driver.throwLaunchAt + 1e-9; time += dStep) {
        f.driver.discard(Math.min(f.driver.throwLaunchAt, time));
        const cur = worldQuats(f);
        worstStep(cur, prev, f, `${phone ? 'phone' : 'desk'} ${key} throw ${time.toFixed(3)}`, worst);
        prev = cur;
      }
      f.driver.finishDiscard(false);
      const seq = f.driver.makeSequence(contact.point, contact.normal, s.tray, s.fitted.matrix.clone(), s.grip.bodyRadius * s.fitted.scale.x, s.info);
      s.land(seq);
      maxUnlock = Math.max(maxUnlock, throwWall + seq.securedAt);
      let held = null;
      for (let time = 0; time <= seq.duration + 1e-9; time += 1 / 120) {
        const o = seq.update(Math.min(seq.duration, time), contact.point, contact.normal);
        if (!held && o.flight >= 1) { held = s.hold(); f.nodes.DrinkRig.add(held); f.driver.setDrink(held); }
        const cur = worldQuats(f);
        worstStep(cur, prev, f, `${phone ? 'phone' : 'desk'} ${key} ${o.phase} ${time.toFixed(3)}`, worst);
        prev = cur;
      }
      seq.finish(); held?.removeFromParent(); f.driver.setDrink(null);
    }
    t.diagnostic(`${phone ? 'phone' : 'desktop'}: worst120Hz=${worst.deg.toFixed(3)} deg (${worst.at}), maxUnlock=${maxUnlock.toFixed(2)}s`);
    assert(worst.deg < 6.2, `${phone ? 'phone' : 'desktop'} fast-paced route jumped ${worst.deg.toFixed(3)} deg (${worst.at})`);
    assert(maxUnlock < (phone ? 3.85 : 4.00), `${phone ? 'phone' : 'desktop'} unlock too slow (${maxUnlock.toFixed(2)}s)`);
  }
});
