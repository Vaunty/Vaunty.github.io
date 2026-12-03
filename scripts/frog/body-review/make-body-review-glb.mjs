// Body-review derivative, step 2 of 2 (Node): patch the Shorts skin weights from
// shorts-weights.json (written by shorts_rigid_tubes.py in Blender) into a copy of
// assets/mascot-rigged.glb, as assets/mascot-rigged-body-review.glb.
//
//   node scripts/frog/body-review/make-body-review-glb.mjs
//
// Only the BIN bytes of the Shorts primitive's JOINTS_0 / WEIGHTS_0 change, and only
// for vertices whose weights changed in Blender. The JSON chunk (nodes, skins, rig
// contract, animations, materials, accessors) is byte-identical, so every other mesh,
// bone, clip, morph and marker is untouched. Before writing, every Shorts vertex is
// matched by position (glTF axes) to the Blender export and its current GLB weights
// are checked against Blender's originals, which proves the vertex correspondence.
// The original and current assets are never written.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readGlb } from '../../pack-glb.mjs';

const here = dirname(fileURLToPath(import.meta.url)), repo = join(here, '..', '..', '..');
const SOURCE = join(repo, 'assets', 'mascot-rigged.glb'), OUTPUT = join(repo, 'assets', 'mascot-rigged-body-review.glb');
const SOURCE_SHA = '525408ae7d7542f4b32abac95cf6533a3d34449ab2a360d1b2391d7cb007b2c8';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

const input = await readFile(SOURCE);
if (sha(input) !== SOURCE_SHA) throw new Error(`assets/mascot-rigged.glb is not the reviewed baseline (${sha(input)})`);
const spec = JSON.parse(await readFile(join(here, 'shorts-weights.json'), 'utf8'));
const { json, bin } = readGlb(input);
const node = json.nodes.find(n => n.name === spec.mesh);
const prim = json.meshes[node.mesh].primitives;
if (prim.length !== 1 || json.nodes.filter(n => n.mesh === node.mesh).length !== 1) throw new Error('unexpected Shorts mesh layout');
const joints = json.skins[node.skin].joints.map(j => json.nodes[j].name);
const view = name => { const a = json.accessors[prim[0].attributes[name]], v = json.bufferViews[a.bufferView]; return { a, start: (v.byteOffset || 0) + (a.byteOffset || 0), stride: v.byteStride }; };
const P = view('POSITION'), J = view('JOINTS_0'), W = view('WEIGHTS_0');
if (P.a.count !== spec.vertices.length || J.a.componentType !== 5121 || W.a.componentType !== 5126 || J.stride || W.stride || P.stride) throw new Error('unexpected accessor layout');

const out = Buffer.from(bin);
const read = (buffer, i) => [0, 1, 2, 3].map(k => [joints[buffer.readUInt8(J.start + 4 * i + k)], buffer.readFloatLE(W.start + 16 * i + 4 * k)]).filter(([, w]) => w > 0);
let maxPosition = 0, maxWeight = 0, patched = 0;
for (const [i, v] of spec.vertices.entries()) {
  const p = [0, 1, 2].map(k => bin.readFloatLE(P.start + 12 * i + 4 * k));
  maxPosition = Math.max(maxPosition, ...p.map((x, k) => Math.abs(x - v.p[k])));
  const current = read(bin, i), old = new Map(v.old);
  if (current.length !== old.size) throw new Error(`vertex ${i}: influence count ${current.length} vs Blender ${old.size}`);
  for (const [name, w] of current) maxWeight = Math.max(maxWeight, Math.abs(w - (old.get(name) ?? NaN)));
  if (JSON.stringify(v.new) === JSON.stringify(v.old)) continue;
  const next = [...v.new].sort((x, y) => y[1] - x[1]);
  if (next.length > 4 || Math.abs(next.reduce((s, [, w]) => s + w, 0) - 1) > 1e-6) throw new Error(`vertex ${i}: invalid weights`);
  for (let k = 0; k < 4; k++) {
    const [name, w] = next[k] || [joints[0], 0];
    const index = joints.indexOf(name); if (index < 0) throw new Error(`unknown joint ${name}`);
    out.writeUInt8(index, J.start + 4 * i + k); out.writeFloatLE(w, W.start + 16 * i + 4 * k);
  }
  patched++;
}
if (maxPosition > 2e-5) throw new Error(`vertex positions do not match the Blender export (${maxPosition})`);
if (Number.isNaN(maxWeight) || maxWeight > 2e-6) throw new Error(`GLB weights do not match Blender's originals (${maxWeight})`);
if (patched !== spec.changed) throw new Error(`patched ${patched} vertices, Blender changed ${spec.changed}`);

// Same JSON chunk bytes; only the BIN chunk content differs.
const binStart = input.length - bin.length;
const result = Buffer.concat([input.subarray(0, binStart), out]);
let differing = 0; for (let i = 0; i < input.length; i++) if (input[i] !== result[i]) differing++;
await writeFile(OUTPUT, result);
const manifest = {
  derivative: 'assets/mascot-rigged-body-review.glb', sha256: sha(result), bytes: result.length,
  base: { path: 'assets/mascot-rigged.glb', sha256: SOURCE_SHA }, original: { path: 'assets/mascot.glb', sha256: 'b48f3455e59f7b350901c4a667f7238b35ab64fb4153113dfb96206062fa114d' },
  change: spec.rule, mesh: spec.mesh, shells: spec.shells, patchedVertices: patched, differingBytes: differing,
  check: { maxPositionError: maxPosition, maxOriginalWeightError: maxWeight },
  generator: ['scripts/frog/body-review/shorts_rigid_tubes.py (Blender MCP, live scene)', 'scripts/frog/body-review/make-body-review-glb.mjs'],
  blendCopy: 'scripts/frog/body-review/mascot-rigged-body-review.blend', weights: 'scripts/frog/body-review/shorts-weights.json',
  optIn: 'Review only: ?glb=assets/mascot-rigged-body-review.glb in a --rig-review build. Never the default model.',
};
await writeFile(join(here, 'mascot-rigged-body-review.manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
console.log(JSON.stringify({ ...manifest, output: relative(repo, OUTPUT) }, null, 1));
