// Arm-review derivative, step 3a (Node): the reference pose the pose-space arm correctives are sculpted at.
//
//   node scripts/frog/arm-review/export-shape-pose.mjs
//
// The skeletal driver's relaxed empty-handed pose (the end of the throw: both arms hanging, soft elbows) at
// the desktop home placement, computed from the body-review base (same skeleton and clips as the arm-review
// derivative, so the derivative never feeds back into its own correctives). Writes arm-shape-pose.json:
// the Mascot world matrix, every joint's world matrix (three.js column-major, glTF axes) and the rest joint
// rotations (Mascot-local) that arm_motion_shapes.py needs to pose the Blender armature exactly.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSkeletalFrog, FULL_BODY_LAYOUT } from '../../../src/skeletal-frog.js';

const here = dirname(fileURLToPath(import.meta.url)), repo = join(here, '..', '..', '..');
const sourcePath = process.env.POSE_SOURCE ? join(repo, process.env.POSE_SOURCE) : join(repo, 'assets', 'mascot-rigged-body-review.glb');
const bytes = await readFile(sourcePath);
const loader = new GLTFLoader();
loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoPixelDecode' }; });
const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
const nodes = {}; gltf.scene.traverse(o => { nodes[o.name] = o; });
if (!process.env.POSE_SOURCE) {
  // Apply the exact arm_jacket_tailor.py side contour in memory so createSkeletalFrog measures the tailored
  // Base jacket and exports the exact 24-degree natural relaxed pose (body-review.glb on disk is untouched).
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
gltf.scene.updateMatrixWorld(true);
const inverse = nodes.Mascot.matrixWorld.clone().invert(), rest = {};
gltf.scene.traverse(o => { if (o.isBone) { const q = new THREE.Quaternion(); inverse.clone().multiply(o.matrixWorld).decompose(new THREE.Vector3(), q, new THREE.Vector3()); rest[o.name] = q.toArray(); } });
const driver = createSkeletalFrog(nodes, gltf.animations);
driver.setHome(FULL_BODY_LAYOUT.desktop.frog);
driver.discard(1.2);
gltf.scene.updateMatrixWorld(true);
const pose = { mascot: nodes.Mascot.matrixWorld.toArray(), bones: Object.fromEntries(driver.bones.map(b => [b.name, b.matrixWorld.toArray()])) };
const out = { note: 'Relaxed empty-handed reference pose (driver.discard(1.2) at the desktop home) for scripts/frog/arm-review/arm_motion_shapes.py', source: 'assets/mascot-rigged-body-review.glb', rest, pose };
await writeFile(join(here, 'arm-shape-pose.json'), JSON.stringify(out));
console.log(`arm-shape-pose.json: ${Object.keys(pose.bones).length} joints, ${Object.keys(rest).length} rest rotations`);
