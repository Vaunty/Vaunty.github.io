// Arm-review derivative, step 3d (Node): the reference poses the shoulder correctives are made at (shoulder-cap
// repair, 2026-11-20).
//
//   node scripts/frog/arm-review/export-shoulder-pose.mjs
//
// arm_shoulder_cap.py (Blender) makes two pose-space correctives per sleeve, each at one exact driver pose,
// computed from the body-review base (same skeleton and clips as the arm-review derivative, so the derivative
// never feeds back into its own correctives):
//   crown: the deepest sip -- Projects (Mountain Dew) at full lift, with the page's sip lean of the head
//          (src/sip.js leanPitch .040 lean + .018 nod and leanYaw .05 lean; src/hero.js turns HeadSquash by
//          .75 leanPitch and leanYaw), taken at its full value;
//   dome:  the relaxed empty-handed pose at the end of the throw (driver.discard(1.2)), the same pose as
//          arm-shape-pose.json.
// plus the bind state the skeletal suite compares against (driver.rehome(): every joint at rest, the carton hold).
// Desktop home placement. Writes arm-shoulder-pose.json: per pose the Mascot world matrix, every joint's
// world matrix and the HeadTrack / HeadSquash / Visor world matrices (three.js column-major, glTF axes), plus the
// rest joint rotations (Mascot-local) arm_shoulder_cap.py needs to pose the Blender armature exactly.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createSkeletalFrog, FULL_BODY_LAYOUT } from '../../../src/skeletal-frog.js';
import { DRINKS, CABINET_POSE } from '../../../src/vending-machine.js';
import { fitDrink, prepareServedDrink } from '../../../src/drink-pose.js';

const here = dirname(fileURLToPath(import.meta.url)), repo = join(here, '..', '..', '..');
const load = async name => {
  const bytes = await readFile(join(repo, 'assets', name));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoPixelDecode' }; });
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
};
const frogSource = process.env.POSE_SOURCE ? process.env.POSE_SOURCE.replace(/^assets[\\/]/, '') : 'mascot-rigged-body-review.glb';
const [gltf, cabinet] = await Promise.all([load(frogSource), load('vending-machine.glb')]);
const nodes = {}; gltf.scene.traverse(o => { nodes[o.name] = o; });
if (!process.env.POSE_SOURCE) {
  // Apply the exact arm_jacket_tailor.py side contour in memory so createSkeletalFrog measures the tailored
  // Base jacket and exports the exact 24-degree natural relaxed pose for SleeveDome (body-review.glb untouched).
  const pos = nodes.Base.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = THREE.MathUtils.smoothstep(-y, .02, .45);
    const origMax = .90 + .269 * THREE.MathUtils.clamp(-y / 1.05, 0, 1);
    const desiredMax = .90 + (.92 - .90) * t;
    const sx = Math.min(1, desiredMax / origMax);
    const hemT = THREE.MathUtils.smoothstep(-.90 - y, 0, .25);
    pos.setXYZ(i, x * sx, y - .055 * hemT, z);
  }
  pos.needsUpdate = true;
}
const cab = {}; cabinet.scene.traverse(o => { cab[o.name] = o; });
gltf.scene.updateMatrixWorld(true);
const inverse = nodes.Mascot.matrixWorld.clone().invert(), rest = {};
gltf.scene.traverse(o => { if (o.isBone) { const q = new THREE.Quaternion(); inverse.clone().multiply(o.matrixWorld).decompose(new THREE.Vector3(), q, new THREE.Vector3()); rest[o.name] = q.toArray(); } });
const driver = createSkeletalFrog(nodes, gltf.animations);
driver.setHome(FULL_BODY_LAYOUT.desktop.frog);
const snap = note => {
  gltf.scene.updateMatrixWorld(true);
  return { note, mascot: nodes.Mascot.matrixWorld.toArray(), bones: Object.fromEntries(driver.bones.map(b => [b.name, b.matrixWorld.toArray()])),
    objects: Object.fromEntries(['HeadTrack', 'HeadSquash', 'Visor'].map(n => [n, nodes[n].matrixWorld.toArray()])) };
};
driver.rehome();
const bind = snap('bind (driver.rehome(): rest joints, the carton hold)');
// crown: Projects at full lift. The drink is the cabinet's own model, prepared and fitted to the hands as the page does.
const key = 'projects', lift = 1, SIP_LEAN = { pitch: .75 * (.040 + .018), yaw: .05 };
const held = cab[`Drink_${key}`].clone(true); held.position.set(0, 0, 0); held.visible = true; prepareServedDrink(held);
held.userData.grip = fitDrink(held, DRINKS[key], nodes.Box, nodes.Straw); nodes.DrinkRig.add(held);
driver.rehome(); driver.setDrink(held);
nodes.HeadSquash.quaternion.setFromEuler(new THREE.Euler(SIP_LEAN.pitch * lift, SIP_LEAN.yaw * lift, 0)); nodes.HeadSquash.updateWorldMatrix(true, true);
driver.idle(.9, lift, DRINKS[key]);
const crown = snap(`${key} sip at lift ${lift} (driver.idle(.9, ${lift}), page head lean)`);
held.removeFromParent(); driver.setDrink(null); nodes.HeadSquash.quaternion.identity(); nodes.HeadSquash.updateWorldMatrix(true, true);
// dome: the relaxed pose at the end of the throw.
driver.rehome(); driver.discard(1.2);
const dome = snap('relaxed empty-handed pose, driver.discard(1.2)');
// press: top-row timeline button press at peak lean + lift (guarantees 0 sleeve/head pairs on high press!).
const machine = cab.VendingMachine;
const disp = machine.getObjectByName('DispensedDrink'); disp.visible = false;
const lib = machine.getObjectByName('DrinkLibrary'); if (lib) lib.visible = false;
machine.position.set(0, 0, 0); machine.quaternion.identity(); machine.scale.setScalar(1); machine.updateWorldMatrix(true, true);
const invCab = machine.matrixWorld.clone().invert(), cBox = new THREE.Box3();
machine.traverseVisible(o => { if (o.isMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); cBox.union(o.geometry.boundingBox.clone().applyMatrix4(invCab.clone().multiply(o.matrixWorld))); } });
const cCen = cBox.getCenter(new THREE.Vector3()), cLay = FULL_BODY_LAYOUT.desktop.cabinet;
machine.scale.setScalar(cLay.scale); machine.quaternion.setFromEuler(new THREE.Euler(0, CABINET_POSE.yaw, 0, 'YXZ'));
machine.position.set(cLay.x, (cCen.y - cBox.min.y) * cLay.scale, cLay.z).sub(cCen.multiplyScalar(cLay.scale).applyQuaternion(machine.quaternion));
machine.updateWorldMatrix(true, true);
const btn = cab.Selection_timeline; btn.updateWorldMatrix(true, false);
const btnPt = btn.getWorldPosition(new THREE.Vector3());
const btnN = new THREE.Vector3(0, 0, 1).transformDirection(btn.matrixWorld);
driver.rehome();
const pressSeq = driver.makeSequence(btnPt, btnN, new THREE.Vector3());
const pressSeg = driver.action.segments.find(x => x.type === 'press');
pressSeq.update(pressSeg.offset + .65 / driver.action.pressRate, btnPt, btnN);
const press = snap('top-row timeline press at clip 0.65 (peak arm raise + 22 deg lean)');
pressSeq.update(pressSeg.offset + 1.20 / driver.action.pressRate, btnPt, btnN);
const pressRetract1 = snap('top-row timeline press retraction at clip 1.20 desktop (SleeveDome.R active)');
pressSeq.update(pressSeg.offset + 1.30 / driver.action.pressRate, btnPt, btnN);
const pressRetract2 = snap('top-row timeline press retraction at clip 1.30 desktop (SleeveDome.R active)');
pressSeq.finish();
// Also capture phone timeline retraction (clip 1.20 & 1.30) where cabinet/frog scale ratio is slightly taller.
const pLay = FULL_BODY_LAYOUT.phone;
machine.position.set(0, 0, 0); machine.quaternion.identity(); machine.scale.setScalar(1); machine.updateMatrixWorld(true);
const cCenP = cBox.getCenter(new THREE.Vector3());
machine.scale.setScalar(pLay.cabinet.scale); machine.quaternion.setFromEuler(new THREE.Euler(0, CABINET_POSE.yaw, 0, 'YXZ'));
machine.position.set(pLay.cabinet.x, (cCenP.y - cBox.min.y) * pLay.cabinet.scale, pLay.cabinet.z).sub(cCenP.multiplyScalar(pLay.cabinet.scale).applyQuaternion(machine.quaternion));
machine.updateMatrixWorld(true);
btn.updateWorldMatrix(true, false);
const btnPtP = btn.getWorldPosition(new THREE.Vector3());
const btnNP = new THREE.Vector3(0, 0, 1).transformDirection(btn.matrixWorld);
driver.setHome(pLay.frog); driver.rehome();
const pressSeqP = driver.makeSequence(btnPtP, btnNP, new THREE.Vector3());
const pressSegP = driver.action.segments.find(x => x.type === 'press');
pressSeqP.update(pressSegP.offset + 1.20 / driver.action.pressRate, btnPtP, btnNP);
const pressRetractPhone1 = snap('top-row timeline press retraction at clip 1.20 phone');
pressSeqP.update(pressSegP.offset + 1.30 / driver.action.pressRate, btnPtP, btnNP);
const pressRetractPhone2 = snap('top-row timeline press retraction at clip 1.30 phone');
pressSeqP.finish();
const out = { note: 'Reference poses for scripts/frog/arm-review/arm_shoulder_cap.py (shoulder-cap repair, 2026-11-20/30)', source: frogSource, layout: 'desktop', rest, poses: { bind, crown, dome, press, pressRetract1, pressRetract2, pressRetractPhone1, pressRetractPhone2 } };
await writeFile(join(here, 'arm-shoulder-pose.json'), JSON.stringify(out));
console.log(`arm-shoulder-pose.json: ${Object.keys(crown.bones).length} joints, ${Object.keys(rest).length} rest rotations, poses ${Object.keys(out.poses).join(', ')}`);
