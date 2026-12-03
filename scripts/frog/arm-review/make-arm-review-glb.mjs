// Arm-review derivative, final step (Node): build assets/mascot-rigged-arm-review.glb from the body-review
// derivative (assets/mascot-rigged-body-review.glb: the rigged frog with the shorts leg-tube fix).
//
//   node scripts/frog/arm-review/make-arm-review-glb.mjs
//
// 1. Hand skin weights from arm-weights.json (arm_wrist_weights.py in Blender): only the BIN bytes of the
//    Hand primitive's JOINTS_0 / WEIGHTS_0 change, and only for vertices whose weights changed (the wrist
//    bands). Every Hand vertex is first matched by position (glTF axes) to the Blender export and its current
//    GLB weights are checked against Blender's originals, which proves the vertex correspondence.
// 2. (arm sleeve pass, 2026-11-19) the Hand's new base shape -- the forearm volume of arm_sleeve_shapes.py --
//    patched IN PLACE: only the POSITION / NORMAL bytes of the changed Hand vertices, each checked against its
//    current bytes (Blender's original basis) and the recorded maximum change; the POSITION accessor's min/max
//    are recomputed (the only JSON change of this step).
// 3. The Hand's pose-space arm correctives and relaxed-hand shape keys (arm-sleeve-shapes.json, re-derived on the
//    new base) are APPENDED as morph targets after the existing accessors/buffer views (the arm-motion pass did
//    the same from arm-motion-shapes.json, now superseded).
// 4. The Sleeves' elbow-angle correctives SleeveRelax / SleeveBend (arm-sleeve-shapes.json) are APPENDED as the
//    Sleeves mesh's first morph targets (targets, default weights 0, extras.targetNames / extras.sleeveShapes), followed
//    (shoulder-cap repair, 2026-11-20) by the shoulder correctives SleeveCrown / SleeveDome (arm_shoulder_cap.py) and
//    their drive (extras.sleeveShapes.shoulder: reference points and rises).
// 1b. (shoulder-cap repair, 2026-11-20) Sleeves skin weights from arm-sleeve-weights.json (arm_shoulder_weights.py,
//    applied by arm_sleeve_shapes.py in Blender): each sleeve 1.0 on its UpperArm, instead of the rig builder's
//    Clavicle -> UpperArm blend across the visible tube (the hooked shoulder cap). Like step 1: only the BIN bytes
//    of the Sleeves primitive's JOINTS_0 / WEIGHTS_0 change, every Sleeves vertex is matched by position to the
//    Blender export and its current GLB weights are checked against Blender's originals.
// Scope proof: stripping steps 3-4 gives back exactly the step 1+2 JSON, whose only difference from the base
// JSON is the Hand POSITION min/max; the step 1+2 BIN bytes lead the new BIN unchanged, and differ from the
// base BIN only inside the Hand's JOINTS_0 / WEIGHTS_0 / POSITION / NORMAL and the Sleeves' JOINTS_0 / WEIGHTS_0
// ranges.
// Nodes, skins, the rig contract, animations, materials and every other mesh are untouched. The original,
// rigged and body-review assets are never written. ARM_REVIEW_OUT=<path> writes the GLB (and its manifest, next
// to it) to a scratch path instead of assets/ (isolated QA builds).
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readGlb } from '../../pack-glb.mjs';

const here = dirname(fileURLToPath(import.meta.url)), repo = join(here, '..', '..', '..');
const SOURCE = join(repo, 'assets', 'mascot-rigged-body-review.glb'), OUTPUT = process.env.ARM_REVIEW_OUT || join(repo, 'assets', 'mascot-rigged-arm-review.glb');
const MANIFEST = process.env.ARM_REVIEW_OUT ? `${process.env.ARM_REVIEW_OUT}.manifest.json` : join(here, 'mascot-rigged-arm-review.manifest.json');
const SOURCE_SHA = '8bf2b86abd8582e982801e0d08494d66ef00e5a4e0822117c8dc4d8336295586';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

const input = await readFile(SOURCE);
if (sha(input) !== SOURCE_SHA) throw new Error(`assets/mascot-rigged-body-review.glb is not the reviewed base (${sha(input)})`);
const spec = JSON.parse(await readFile(join(here, 'arm-weights.json'), 'utf8'));
const { json, bin } = readGlb(input);
const base = JSON.parse(JSON.stringify(json));
const node = json.nodes.find(n => n.name === spec.mesh);
const prim = json.meshes[node.mesh].primitives;
if (spec.mesh !== 'Hand' || prim.length !== 1 || json.nodes.filter(n => n.mesh === node.mesh).length !== 1) throw new Error('unexpected Hand mesh layout');
const joints = json.skins[node.skin].joints.map(j => json.nodes[j].name);
const viewOf = (p, name) => { const a = json.accessors[p.attributes[name]], v = json.bufferViews[a.bufferView]; return { a, start: (v.byteOffset || 0) + (a.byteOffset || 0), stride: v.byteStride }; };
const P = viewOf(prim[0], 'POSITION'), J = viewOf(prim[0], 'JOINTS_0'), W = viewOf(prim[0], 'WEIGHTS_0'), NRM = viewOf(prim[0], 'NORMAL');
if (P.a.count !== spec.vertices.length || J.a.componentType !== 5121 || W.a.componentType !== 5126 || J.stride || W.stride || P.stride || NRM.stride) throw new Error('unexpected accessor layout');

const out = Buffer.from(bin);
const read = (buffer, i) => [0, 1, 2, 3].map(k => [joints[buffer.readUInt8(J.start + 4 * i + k)], buffer.readFloatLE(W.start + 16 * i + 4 * k)]).filter(([, w]) => w > 0);
let maxPosition = 0, maxWeight = 0, patched = 0, maxInfluences = 0;
for (const [i, v] of spec.vertices.entries()) {
  const p = [0, 1, 2].map(k => bin.readFloatLE(P.start + 12 * i + 4 * k));
  maxPosition = Math.max(maxPosition, ...p.map((x, k) => Math.abs(x - v.p[k])));
  const current = read(bin, i), old = new Map(v.old);
  if (current.length !== old.size) throw new Error(`vertex ${i}: influence count ${current.length} vs Blender ${old.size}`);
  for (const [name, w] of current) maxWeight = Math.max(maxWeight, Math.abs(w - (old.get(name) ?? NaN)));
  if (JSON.stringify(v.new) === JSON.stringify(v.old)) continue;
  const next = [...v.new].sort((x, y) => y[1] - x[1]);
  if (next.length > 4 || Math.abs(next.reduce((s, [, w]) => s + w, 0) - 1) > 1e-6) throw new Error(`vertex ${i}: invalid weights`);
  if (!next.every(([name]) => /^(Forearm|Hand)\.[LR]$/.test(name))) throw new Error(`vertex ${i}: weights outside the wrist rule`);
  maxInfluences = Math.max(maxInfluences, next.length);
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

// Step 1b: the Sleeves skin weights (each sleeve on its UpperArm), in place.
const sleeveSpec = JSON.parse(await readFile(join(here, 'arm-sleeve-weights.json'), 'utf8'));
const sNode = json.nodes.find(n => n.name === sleeveSpec.mesh), sPrim = sNode && json.meshes[sNode.mesh].primitives;
if (sleeveSpec.version !== 1 || sleeveSpec.mesh !== 'Sleeves' || !sPrim || sPrim.length !== 1 || json.nodes.filter(n => n.mesh === sNode.mesh).length !== 1 || sNode.skin !== node.skin) throw new Error('unexpected Sleeves mesh layout');
const SP = viewOf(sPrim[0], 'POSITION'), SJ = viewOf(sPrim[0], 'JOINTS_0'), SW = viewOf(sPrim[0], 'WEIGHTS_0');
if (SP.a.count !== sleeveSpec.vertices.length || SJ.a.componentType !== 5121 || SW.a.componentType !== 5126 || SJ.stride || SW.stride || SP.stride) throw new Error('unexpected Sleeves accessor layout');
const readAt = (buffer, Jv, Wv, i) => [0, 1, 2, 3].map(k => [joints[buffer.readUInt8(Jv.start + 4 * i + k)], buffer.readFloatLE(Wv.start + 16 * i + 4 * k)]).filter(([, w]) => w > 0);
let sleeveMaxPosition = 0, sleeveMaxWeight = 0, sleevePatched = 0;
for (const [i, v] of sleeveSpec.vertices.entries()) {
  const p = [0, 1, 2].map(k => bin.readFloatLE(SP.start + 12 * i + 4 * k));
  sleeveMaxPosition = Math.max(sleeveMaxPosition, ...p.map((x, k) => Math.abs(x - v.p[k])));
  const current = readAt(bin, SJ, SW, i), old = new Map(v.old);
  if (current.length !== old.size) throw new Error(`Sleeves vertex ${i}: influence count ${current.length} vs Blender ${old.size}`);
  for (const [name, w] of current) sleeveMaxWeight = Math.max(sleeveMaxWeight, Math.abs(w - (old.get(name) ?? NaN)));
  if (JSON.stringify(v.new) === JSON.stringify(v.old)) continue;
  // The rule: one influence, 1.0 on the vertex's own side's UpperArm (the side its Clavicle/UpperArm weights had).
  const side = v.old[0][0].slice(-1);
  if (v.new.length !== 1 || v.new[0][0] !== `UpperArm.${side}` || v.new[0][1] !== 1 || !v.old.every(([name]) => name.endsWith(`.${side}`))) throw new Error(`Sleeves vertex ${i}: weights outside the shoulder rule`);
  const index = joints.indexOf(`UpperArm.${side}`); if (index < 0) throw new Error(`unknown joint UpperArm.${side}`);
  for (let k = 0; k < 4; k++) { out.writeUInt8(k ? 0 : index, SJ.start + 4 * i + k); out.writeFloatLE(k ? 0 : 1, SW.start + 16 * i + 4 * k); }
  sleevePatched++;
}
if (sleeveMaxPosition > 2e-5) throw new Error(`Sleeves positions do not match the Blender export (${sleeveMaxPosition})`);
if (Number.isNaN(sleeveMaxWeight) || sleeveMaxWeight > 2e-6) throw new Error(`Sleeves GLB weights do not match Blender's originals (${sleeveMaxWeight})`);
if (sleevePatched !== sleeveSpec.changed) throw new Error(`patched ${sleevePatched} Sleeves vertices, Blender changed ${sleeveSpec.changed}`);

// Step 2: the Hand's new base shape (forearm volume), in place.
const shapes = JSON.parse(await readFile(join(here, 'arm-sleeve-shapes.json'), 'utf8'));
if (shapes.version !== 2) throw new Error('arm-sleeve-shapes.json: unexpected version');
const hb = shapes.Hand.base;
let baseMoved = 0, baseNormal = 0;
for (const [k, i] of hb.indices.entries()) {
  if (i < 0 || i >= P.a.count) throw new Error(`base vertex ${i}`);
  for (let c = 0; c < 3; c++) {
    const before = bin.readFloatLE(P.start + 12 * i + 4 * c), after = hb.position[3 * k + c];
    baseMoved = Math.max(baseMoved, Math.abs(after - before));
    out.writeFloatLE(after, P.start + 12 * i + 4 * c);
    const nb = bin.readFloatLE(NRM.start + 12 * i + 4 * c), na = hb.normal[3 * k + c];
    baseNormal = Math.max(baseNormal, Math.abs(na - nb));
    out.writeFloatLE(na, NRM.start + 12 * i + 4 * c);
  }
}
if (baseMoved > hb.maxDelta + 2e-5) throw new Error(`a base vertex moved ${baseMoved}, more than the recorded ${hb.maxDelta}`);
const posMin = [Infinity, Infinity, Infinity], posMax = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < P.a.count; i++) for (let c = 0; c < 3; c++) { const x = out.readFloatLE(P.start + 12 * i + 4 * c); posMin[c] = Math.min(posMin[c], x); posMax[c] = Math.max(posMax[c], x); }
P.a.min = posMin; P.a.max = posMax;

// Step 2b (natural arm carriage + streetwear torso sculpt, 2026-11-28): tailored Base jacket, in place.
const patchPosNrm = (meshName, patch) => {
  const n = json.nodes.find(x => x.name === meshName), pr = n && json.meshes[n.mesh].primitives;
  if (!pr || pr.length !== 1 || json.nodes.filter(x => x.mesh === n.mesh).length !== 1) throw new Error(`unexpected ${meshName} mesh layout`);
  const PV = viewOf(pr[0], 'POSITION'), NV = viewOf(pr[0], 'NORMAL');
  if (PV.stride || NV.stride) throw new Error(`unexpected ${meshName} accessor stride`);
  let moved = 0, normalDiff = 0;
  for (const [k, i] of patch.indices.entries()) {
    if (i < 0 || i >= PV.a.count) throw new Error(`${meshName} vertex ${i}`);
    for (let c = 0; c < 3; c++) {
      const before = bin.readFloatLE(PV.start + 12 * i + 4 * c), after = patch.position[3 * k + c];
      moved = Math.max(moved, Math.abs(after - before));
      out.writeFloatLE(after, PV.start + 12 * i + 4 * c);
      const nb = bin.readFloatLE(NV.start + 12 * i + 4 * c), na = patch.normal[3 * k + c];
      normalDiff = Math.max(normalDiff, Math.abs(na - nb));
      out.writeFloatLE(na, NV.start + 12 * i + 4 * c);
    }
  }
  if (moved > patch.maxDelta + 2e-5) throw new Error(`${meshName} vertex moved ${moved}, more than recorded ${patch.maxDelta}`);
  const pMin = [Infinity, Infinity, Infinity], pMax = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < PV.a.count; i++) for (let c = 0; c < 3; c++) {
    const x = out.readFloatLE(PV.start + 12 * i + 4 * c);
    pMin[c] = Math.min(pMin[c], x); pMax[c] = Math.max(pMax[c], x);
  }
  PV.a.min = pMin; PV.a.max = pMax;
  return { node: n, prim: pr, PV, NV, moved, normalDiff, pMin, pMax };
};
const patchColor = (meshName, colSpec) => {
  const n = json.nodes.find(x => x.name === meshName), pr = n && json.meshes[n.mesh].primitives;
  if (!pr || pr.length !== 1) throw new Error(`unexpected ${meshName} layout for COLOR_0`);
  const CV = viewOf(pr[0], 'COLOR_0');
  if (CV.a.count !== colSpec.count || CV.a.type !== 'VEC3' || CV.a.componentType !== 5126 || CV.stride) {
    throw new Error(`unexpected ${meshName} COLOR_0 layout (${CV.a.type}/${CV.a.componentType})`);
  }
  for (let i = 0; i < CV.a.count; i++) {
    for (let c = 0; c < 3; c++) out.writeFloatLE(colSpec.rgb[3 * i + c], CV.start + 12 * i + 4 * c);
  }
  return { CV, count: CV.a.count };
};

const basePatch = shapes.Base?.base ? patchPosNrm('Base', shapes.Base.base) : null;
const sleevesPatch = shapes.Sleeves?.base ? patchPosNrm('Sleeves', shapes.Sleeves.base) : null;
const bb = shapes.Base?.base;
const jacketMoved = basePatch?.moved || 0, jacketNormal = basePatch?.normalDiff || 0;
const jacketPosMin = basePatch?.pMin || null, jacketPosMax = basePatch?.pMax || null;

// Step 2c (faithful whole-body polish, 2026-11-28/30): Shorts, Legs geometry & Lips/Base/Sleeves/Shorts/Hand/Legs COLOR_0 in place.
const polish = JSON.parse(await readFile(join(here, 'frog-polish-shapes.json'), 'utf8'));
if (polish.version !== 1) throw new Error('frog-polish-shapes.json: unexpected version');
const shortsPatch = patchPosNrm('Shorts', polish.Shorts.base);
const legsPatch = patchPosNrm('Legs', polish.Legs.base);
const colorPatches = {};
for (const mName of ['Lips', 'Base', 'Sleeves', 'Shorts', 'Hand', 'Legs']) {
  if (polish[mName]?.color) colorPatches[mName] = patchColor(mName, polish[mName].color);
}

// Step 2d (proportional arm shortening, 2026-11-30): patch ONLY the 8 arm joints' local translation/rotation,
// their inverseBindMatrices in skin[0], and their rig_json joint coordinates (all other bones & Hand world poses untouched).
const skelPatch = shapes.skeletonPatch || null;
const ibmRanges = [];
if (skelPatch) {
  const skin = json.skins[node.skin];
  const ibmAcc = json.accessors[skin.inverseBindMatrices];
  const ibmBv = json.bufferViews[ibmAcc.bufferView];
  const ibmStart = (ibmBv.byteOffset || 0) + (ibmAcc.byteOffset || 0);
  if (ibmAcc.componentType !== 5126 || ibmAcc.type !== 'MAT4' || ibmBv.byteStride) throw new Error('unexpected IBM accessor layout');
  for (const boneName of skelPatch.bones) {
    const jSpec = skelPatch.joints[boneName];
    const bNodeIdx = json.nodes.findIndex(n => n.name === boneName);
    if (bNodeIdx < 0) throw new Error(`missing joint node ${boneName}`);
    const bNode = json.nodes[bNodeIdx];
    bNode.translation = jSpec.translation;
    bNode.rotation = jSpec.rotation;
    const ji = skin.joints.indexOf(bNodeIdx);
    if (ji < 0) throw new Error(`joint ${boneName} not in skin`);
    const off = ibmStart + 64 * ji;
    for (let k = 0; k < 16; k++) out.writeFloatLE(jSpec.ibm[k], off + 4 * k);
    ibmRanges.push([off, off + 64]);
  }
  const skNode = json.nodes.find(n => n.name === 'Skeleton');
  if (skNode?.extras?.rig_json) {
    const rig = JSON.parse(skNode.extras.rig_json);
    for (const [boneName, info] of Object.entries(skelPatch.rigJoints)) {
      if (rig.skeleton?.joints?.[boneName]) {
        rig.skeleton.joints[boneName].head = info.head;
        rig.skeleton.joints[boneName].tail = info.tail;
      }
    }
    skNode.extras.rig_json = JSON.stringify(rig);
  }
}

// Step 1+2 scope proof: base JSON differs ONLY in POSITION min/max of patched meshes (+ arm joint transforms/rig_json);
// BIN differs ONLY inside patched attribute & arm IBM ranges.
{
  const check = JSON.parse(JSON.stringify(json));
  for (const mName of ['Hand', 'Base', 'Sleeves', 'Shorts', 'Legs']) {
    const n = check.nodes.find(x => x.name === mName);
    const pa = check.accessors[check.meshes[n.mesh].primitives[0].attributes.POSITION];
    const origPa = base.accessors[base.meshes[n.mesh].primitives[0].attributes.POSITION];
    pa.min = origPa.min; pa.max = origPa.max;
  }
  if (skelPatch) {
    for (const boneName of skelPatch.bones) {
      const idx = check.nodes.findIndex(x => x.name === boneName);
      check.nodes[idx].translation = base.nodes[idx].translation;
      check.nodes[idx].rotation = base.nodes[idx].rotation;
    }
    const skIdx = check.nodes.findIndex(x => x.name === 'Skeleton');
    if (skIdx >= 0 && base.nodes[skIdx]?.extras?.rig_json) check.nodes[skIdx].extras.rig_json = base.nodes[skIdx].extras.rig_json;
  }
  if (JSON.stringify(check) !== JSON.stringify(base)) throw new Error('steps 1-2 changed JSON beyond patched POSITION bounds and arm joints');
}
const allowedRanges = [
  [J.start, J.start + 4 * J.a.count], [W.start, W.start + 16 * W.a.count],
  [P.start, P.start + 12 * P.a.count], [NRM.start, NRM.start + 12 * NRM.a.count],
  [SJ.start, SJ.start + 4 * SJ.a.count], [SW.start, SW.start + 16 * SW.a.count],
  ...ibmRanges,
];
for (const mp of [basePatch, sleevesPatch, shortsPatch, legsPatch]) {
  if (!mp) continue;
  allowedRanges.push([mp.PV.start, mp.PV.start + 12 * mp.PV.a.count], [mp.NV.start, mp.NV.start + 12 * mp.NV.a.count]);
}
for (const cp of Object.values(colorPatches)) {
  allowedRanges.push([cp.CV.start, cp.CV.start + 12 * cp.CV.a.count]);
}
const sleeveRanges = [[SJ.start, SJ.start + 4 * SJ.a.count], [SW.start, SW.start + 16 * SW.a.count]];
const baseRanges = basePatch ? [[basePatch.PV.start, basePatch.PV.start + 12 * basePatch.PV.a.count], [basePatch.NV.start, basePatch.NV.start + 12 * basePatch.NV.a.count]] : [];
let differing = 0, outside = 0, sleeveBytes = 0, baseBytes = 0;
for (let i = 0; i < bin.length; i++) if (bin[i] !== out[i]) {
  differing++;
  if (sleeveRanges.some(([a, b]) => i >= a && i < b)) sleeveBytes++;
  else if (baseRanges.some(([a, b]) => i >= a && i < b)) baseBytes++;
  if (!allowedRanges.some(([a, b]) => i >= a && i < b)) outside++;
}
if (outside) throw new Error(`${outside} differing bytes outside patched attributes`);
const step2 = JSON.parse(JSON.stringify(json));

// Steps 3-4: append morph targets (dense float POSITION + NORMAL deltas, default weight 0).
const appended = [];
let tail = bin.length;
const pushView = buffer => { json.bufferViews.push({ buffer: 0, byteOffset: tail, byteLength: buffer.length }); appended.push(buffer); tail += buffer.length; return json.bufferViews.length - 1; };
const addTargets = (meshName, set, extrasKey, extrasValue) => {
  const n = json.nodes.find(x => x.name === meshName), meshDef = json.meshes[n.mesh], pr = meshDef.primitives;
  if (pr.length !== 1 || json.nodes.filter(x => x.mesh === n.mesh).length !== 1) throw new Error(`${meshName}: unexpected mesh layout`);
  const count = json.accessors[pr[0].attributes.POSITION].count, added = {};
  pr[0].targets ||= []; meshDef.weights ||= []; meshDef.extras ||= {}; meshDef.extras.targetNames ||= [];
  if (meshDef.extras.targetNames.length !== pr[0].targets.length || meshDef.weights.length !== pr[0].targets.length) throw new Error(`${meshName}: inconsistent morph layout`);
  for (const name of set.order) {
    const key = set.keys[name];
    if (!key || key.indices.length * 3 !== key.position.length || key.position.length !== key.normal.length) throw new Error(`${meshName} ${name}: malformed key`);
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
    key.indices.forEach((v, k) => { if (v < 0 || v >= count) throw new Error(`${name}: vertex ${v}`); for (let c = 0; c < 3; c++) { pos[3 * v + c] = key.position[3 * k + c]; nor[3 * v + c] = key.normal[3 * k + c]; } });
    const min = [0, 1, 2].map(c => { let m = Infinity; for (let i = c; i < pos.length; i += 3) m = Math.min(m, pos[i]); return m; });
    const max = [0, 1, 2].map(c => { let m = -Infinity; for (let i = c; i < pos.length; i += 3) m = Math.max(m, pos[i]); return m; });
    const accessor = (array, extra = {}) => { json.accessors.push({ bufferView: pushView(Buffer.from(array.buffer)), componentType: 5126, count, type: 'VEC3', ...extra }); return json.accessors.length - 1; };
    pr[0].targets.push({ POSITION: accessor(pos, { min, max }), NORMAL: accessor(nor) }); meshDef.weights.push(0); meshDef.extras.targetNames.push(name);
    added[name] = { vertices: key.indices.length, maxDelta: key.maxDelta };
  }
  meshDef.extras[extrasKey] = extrasValue;
  return { node: n, meshDef, added };
};
const pointShape = JSON.parse(await readFile(join(here, 'hand-point-shape.json'), 'utf8').catch(() => 'null'));
const handTargetSet = pointShape ? {
  order: [...shapes.Hand.order, ...pointShape.order],
  keys: { ...shapes.Hand.keys, ...pointShape.keys },
} : shapes.Hand;
const handTargets = addTargets('Hand', handTargetSet, 'armShapes', { keyBends: shapes.keyBends, holdElbowBend: shapes.holdElbowBend, referenceElbowBend: shapes.referenceElbowBend,
  ...(pointShape ? { pointTip: pointShape.pointTip, pointDir: pointShape.pointDir } : {}),
  generator: 'scripts/frog/arm-review/arm_sleeve_shapes.py' });
const sleeveTargets = addTargets('Sleeves', shapes.Sleeves, 'sleeveShapes', { keyBends: shapes.keyBends, params: shapes.params.sleeve, holdElbowBend: shapes.holdElbowBend,
  generator: 'scripts/frog/arm-review/arm_sleeve_shapes.py', note: 'elbow-angle correctives; the driver weights them like ArmRelax / ArmBend',
  // shoulder-cap repair (2026-11-20): SleeveCrown / SleeveDome, weighted by the rise of their reference points (glTF, Sleeves mesh space)
  shoulder: shapes.Sleeves.shoulder });
const lipsTargets = addTargets('Lips', polish.Lips.morphs, 'lipExpressions', {
  generator: 'scripts/frog/arm-review/frog_polish_pass.py',
  note: 'subtle additive expression morphs (0 neutral delta); original neutral lip sculpt preserved',
});
// Step 4b (2026-11-28): precompute exact extreme-vertex subset (palmHull) of rigid Hand.R vertices across
// bind + active right-hand morph combinations so runtime startup skips 54,112 skinning evals and per-press
// plane support queries drop from 3,382 to ~550 dot products with < 2e-5 error.
{
  const rightJoint = joints.indexOf('Hand.R');
  if (rightJoint < 0) throw new Error('missing Hand.R joint');
  const rigidRight = [];
  for (let i = 0; i < P.a.count; i++) {
    let inf = 0;
    for (let k = 0; k < 4; k++) if (out.readUInt8(J.start + 4 * i + k) === rightJoint) inf += out.readFloatLE(W.start + 16 * i + 4 * k);
    if (inf > 0.999999) rigidRight.push(i);
  }
  const basePts = rigidRight.map(i => [out.readFloatLE(P.start + 12 * i), out.readFloatLE(P.start + 12 * i + 4), out.readFloatLE(P.start + 12 * i + 8)]);
  const allTargets = handTargets.meshDef.primitives[0].targets;
  const targetNames = handTargets.meshDef.extras.targetNames;
  const deltaByName = name => {
    const ti = targetNames.indexOf(name);
    if (ti < 0) return null;
    const acc = json.accessors[allTargets[ti].POSITION], bv = json.bufferViews[acc.bufferView];
    const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    // Target buffer lives in either `out` (Grip) or `appended` (new targets)
    const srcBuf = start < out.length ? out : Buffer.concat([out, ...appended]);
    return rigidRight.map(i => [srcBuf.readFloatLE(start + 12 * i), srcBuf.readFloatLE(start + 12 * i + 4), srcBuf.readFloatLE(start + 12 * i + 8)]);
  };
  const dGrip = deltaByName('Grip'), dRel = deltaByName('HandRelax.R'), dCurl = deltaByName('HandCurl.R'), dOpen = deltaByName('HandOpen.R');
  const states = [
    basePts,
    ...(dGrip ? [basePts.map((p, k) => [p[0] + dGrip[k][0], p[1] + dGrip[k][1], p[2] + dGrip[k][2]])] : []),
    ...(dRel ? [basePts.map((p, k) => [p[0] + dRel[k][0], p[1] + dRel[k][1], p[2] + dRel[k][2]])] : []),
    ...(dRel && dCurl ? [basePts.map((p, k) => [p[0] + dRel[k][0] + dCurl[k][0], p[1] + dRel[k][1] + dCurl[k][1], p[2] + dRel[k][2] + dCurl[k][2]])] : []),
    ...(dRel && dOpen ? [basePts.map((p, k) => [p[0] + dRel[k][0] + dOpen[k][0], p[1] + dRel[k][1] + dOpen[k][1], p[2] + dRel[k][2] + dOpen[k][2]])] : []),
  ];
  const hullSet = new Set();
  const N_DIRS = 320, phi = Math.PI * (3 - Math.sqrt(5));
  for (let d = 0; d < N_DIRS; d++) {
    const y = 1 - (2 * d) / (N_DIRS - 1), r = Math.sqrt(Math.max(0, 1 - y * y)), th = phi * d;
    const dx = Math.cos(th) * r, dy = y, dz = Math.sin(th) * r;
    for (const pts of states) {
      let bestMin = Infinity, iMin = 0, bestMax = -Infinity, iMax = 0;
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k], v = p[0] * dx + p[1] * dy + p[2] * dz;
        if (v < bestMin) { bestMin = v; iMin = k; }
        if (v > bestMax) { bestMax = v; iMax = k; }
      }
      hullSet.add(rigidRight[iMin]);
      hullSet.add(rigidRight[iMax]);
    }
  }
  handTargets.meshDef.extras.palmHull = [...hullSet].sort((a, b) => a - b);
}
// glTF: an animation channel on a node's "weights" must output one value per morph target per keyframe. The Sip
// clip keys Hand's Grip weight (1 -> N targets) and Lips' CheekPuff/Pucker weights (2 -> 5 targets); widen both.
const widened = [];
const handNodeIdx = json.nodes.indexOf(handTargets.node);
const lipsNodeIdx = json.nodes.indexOf(lipsTargets.node);
const sleeveNodeIdx = json.nodes.indexOf(sleeveTargets.node);
for (const [a, anim] of (json.animations || []).entries()) for (const channel of anim.channels) {
  if (channel.target.path !== 'weights') continue;
  if (channel.target.node === sleeveNodeIdx) throw new Error('an animation keys the Sleeves weights');
  let origTargets = 0, newTargets = 0;
  if (channel.target.node === handNodeIdx) { origTargets = 1; newTargets = handTargets.meshDef.primitives[0].targets.length; }
  else if (channel.target.node === lipsNodeIdx) { origTargets = 2; newTargets = lipsTargets.meshDef.primitives[0].targets.length; }
  else continue;
  const sampler = anim.samplers[channel.sampler], source = json.accessors[sampler.output], keys = json.accessors[sampler.input].count;
  if ((sampler.interpolation || 'LINEAR') === 'CUBICSPLINE' || source.componentType !== 5126 || source.count !== keys * origTargets || source.byteOffset) {
    throw new Error(`unexpected weights sampler on node ${channel.target.node}`);
  }
  const sv = json.bufferViews[source.bufferView], values = new Float32Array(keys * newTargets);
  for (let k = 0; k < keys; k++) {
    for (let t = 0; t < origTargets; t++) values[k * newTargets + t] = bin.readFloatLE((sv.byteOffset || 0) + 4 * (k * origTargets + t));
  }
  json.accessors.push({ bufferView: pushView(Buffer.from(values.buffer)), componentType: 5126, count: values.length, type: 'SCALAR' });
  widened.push({ animation: a, sampler: channel.sampler, node: json.nodes[channel.target.node].name, from: sampler.output, to: json.accessors.length - 1, keys, origTargets, newTargets });
  sampler.output = json.accessors.length - 1;
}
// Step 5b (proportional arm shortening): append retargeted animation output accessors for the 8 arm bones'
// .translation (exact new bone local translation) and .rotation (exact new rest rotation + delta conjugation).
const retargetedAnims = [];
if (skelPatch) {
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qConj = q => [-q[0], -q[1], -q[2], q[3]];
  const qNorm = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
  const armNodeMap = new Map();
  for (const boneName of skelPatch.bones) {
    const idx = json.nodes.findIndex(n => n.name === boneName);
    if (idx >= 0) armNodeMap.set(idx, { name: boneName, ...skelPatch.joints[boneName] });
  }
  for (const [a, anim] of (json.animations || []).entries()) for (const channel of anim.channels) {
    const specB = armNodeMap.get(channel.target.node);
    if (!specB || (channel.target.path !== 'translation' && channel.target.path !== 'rotation')) continue;
    const sampler = anim.samplers[channel.sampler], source = json.accessors[sampler.output], keys = source.count;
    if ((sampler.interpolation || 'LINEAR') === 'CUBICSPLINE' || source.componentType !== 5126 || source.byteOffset) {
      throw new Error(`unexpected arm animation sampler on ${specB.name}.${channel.target.path}`);
    }
    const sv = json.bufferViews[source.bufferView];
    if (channel.target.path === 'translation') {
      const vals = new Float32Array(keys * 3);
      for (let k = 0; k < keys; k++) { vals[3 * k] = specB.translation[0]; vals[3 * k + 1] = specB.translation[1]; vals[3 * k + 2] = specB.translation[2]; }
      json.accessors.push({ bufferView: pushView(Buffer.from(vals.buffer)), componentType: 5126, count: keys, type: 'VEC3' });
    } else {
      const deltaRest = qNorm(qMul(specB.rotation, qConj(specB.oldRotation)));
      const vals = new Float32Array(keys * 4);
      for (let k = 0; k < keys; k++) {
        const qOld = [0, 1, 2, 3].map(c => bin.readFloatLE((sv.byteOffset || 0) + 16 * k + 4 * c));
        const qNew = qNorm(qMul(deltaRest, qOld));
        for (let c = 0; c < 4; c++) vals[4 * k + c] = qNew[c];
      }
      json.accessors.push({ bufferView: pushView(Buffer.from(vals.buffer)), componentType: 5126, count: keys, type: 'VEC4' });
    }
    retargetedAnims.push({ animation: a, sampler: channel.sampler, from: sampler.output, to: json.accessors.length - 1 });
    sampler.output = json.accessors.length - 1;
  }
}
json.buffers[0].byteLength = tail;
// Scope proof: strip steps 3-5 -> exactly the step 1+2 JSON.
const stripped = JSON.parse(JSON.stringify(json));
stripped.accessors.length = step2.accessors.length; stripped.bufferViews.length = step2.bufferViews.length; stripped.buffers[0].byteLength = step2.buffers[0].byteLength;
const sh = stripped.meshes[handTargets.node.mesh];
sh.primitives[0].targets.length = 1; sh.weights.length = 1; sh.extras.targetNames.length = 1; delete sh.extras.armShapes; delete sh.extras.palmHull;
const ss = stripped.meshes[sleeveTargets.node.mesh];
delete ss.primitives[0].targets; delete ss.weights; delete ss.extras;
const sl = stripped.meshes[lipsTargets.node.mesh];
sl.primitives[0].targets.length = 2; sl.weights.length = 2; sl.extras.targetNames.length = 2; delete sl.extras.lipExpressions;
for (const w of widened) stripped.animations[w.animation].samplers[w.sampler].output = w.from;
for (const r of retargetedAnims) stripped.animations[r.animation].samplers[r.sampler].output = r.from;
if (JSON.stringify(stripped) !== JSON.stringify(step2)) throw new Error('the morph steps changed JSON outside their additions');
const text = Buffer.from(JSON.stringify(json)), jsonLength = Math.ceil(text.length / 4) * 4;
const newBin = Buffer.concat([out, ...appended]);
if (newBin.length % 4) throw new Error('unaligned BIN');
const result = Buffer.alloc(28 + jsonLength + newBin.length);
result.writeUInt32LE(0x46546c67, 0); result.writeUInt32LE(2, 4); result.writeUInt32LE(result.length, 8);
result.writeUInt32LE(jsonLength, 12); result.writeUInt32LE(0x4e4f534a, 16); result.fill(0x20, 20, 20 + jsonLength); text.copy(result, 20);
result.writeUInt32LE(newBin.length, 20 + jsonLength); result.writeUInt32LE(0x004e4942, 24 + jsonLength); newBin.copy(result, 28 + jsonLength);
if (!result.subarray(28 + jsonLength, 28 + jsonLength + out.length).equals(out)) throw new Error('step 1+2 BIN bytes moved');
await writeFile(OUTPUT, result);
const manifest = {
  derivative: 'assets/mascot-rigged-arm-review.glb', sha256: sha(result), bytes: result.length,
  base: { path: 'assets/mascot-rigged-body-review.glb', sha256: SOURCE_SHA, note: 'rigged frog + shorts leg-tube fix (scripts/frog/body-review)' },
  rigged: { path: 'assets/mascot-rigged.glb', sha256: '525408ae7d7542f4b32abac95cf6533a3d34449ab2a360d1b2391d7cb007b2c8' },
  original: { path: 'assets/mascot.glb', sha256: 'b48f3455e59f7b350901c4a667f7238b35ab64fb4153113dfb96206062fa114d' },
  change: spec.rule, mesh: spec.mesh, params: spec.params, patchedVertices: patched, changedBySide: spec.changedBySide, maxInfluences,
  baseShape: { vertices: hb.indices.length, maxDelta: hb.maxDelta, measuredMaxMove: baseMoved, maxNormalComponentChange: baseNormal, positionBounds: { min: posMin, max: posMax },
    note: 'forearm volume (arm_sleeve_shapes.py VOLUME), in place; Blender vertex normals of the new basis' },
  jacketTailor: bb ? { vertices: bb.indices.length, maxDelta: bb.maxDelta, measuredMaxMove: jacketMoved, maxNormalComponentChange: jacketNormal, differingBytes: baseBytes,
    positionBounds: { min: jacketPosMin, max: jacketPosMax }, params: bb.info?.params,
    note: 'natural arm carriage (2026-11-24): smooth Base lateral tailoring + hem drape (arm_jacket_tailor.py), in place with Blender vertex normals' } : null,
  sleeveWeights: { rule: sleeveSpec.rule, patchedVertices: sleevePatched, changedBySide: sleeveSpec.changedBySide, differingBytes: sleeveBytes,
    note: 'shoulder-cap repair (2026-11-20): each sleeve 1.0 on its UpperArm (arm_shoulder_weights.py); JOINTS_0 / WEIGHTS_0 bytes only' },
  differingBytesSteps12: differing,
  check: { maxPositionError: maxPosition, maxOriginalWeightError: maxWeight, sleeveMaxPositionError: sleeveMaxPosition, sleeveMaxOriginalWeightError: sleeveMaxWeight,
    bytesOutsidePatchedAttributes: outside, morphStepsJsonOutsideAdditions: 0, steps12BinUnchanged: true },
  morphTargets: { Hand: { added: handTargets.added, order: ['Grip', ...shapes.Hand.order], palmHullCount: handTargets.meshDef.extras.palmHull.length },
    Sleeves: { added: sleeveTargets.added, order: shapes.Sleeves.order },
    Lips: { added: lipsTargets.added, order: ['CheekPuff', 'Pucker', ...polish.Lips.morphs.order] },
    widenedWeightSamplers: widened, keyBends: shapes.keyBends, holdElbowBend: shapes.holdElbowBend, referenceElbowBend: shapes.referenceElbowBend, params: shapes.params,
    note: 'ArmRelax/ArmBend and SleeveRelax/SleeveBend: elbow-angle correctives at 42/74 deg, 0 at the carton hold bend; ArmLine/HandRelax: free arm / empty hand; SleeveCrown/SleeveDome: shoulder correctives weighted by the rise of their reference points in the chest frame (0 at the carton hold); Lips Smile/Smirk/Effort: subtle additive expression morphs (0 neutral delta); driven by src/skeletal-frog.js & src/hero.js' },
  bodyPolish: {
    generator: 'scripts/frog/arm-review/frog_polish_pass.py',
    sleevesBase: sleevesPatch ? { moved: sleevesPatch.moved, vertices: shapes.Sleeves.base.count } : null,
    shortsBase: { moved: shortsPatch.moved, vertices: polish.Shorts.base.count, hipBounds: polish.Shorts.base.info.hipNewBounds },
    legsBase: { moved: legsPatch.moved, vertices: polish.Legs.base.count, floorZ: polish.Legs.base.info.floorZAfter },
    colorsPatched: Object.keys(colorPatches),
    lipsDarkVertsBeforeAfter: [polish.Lips.color.info.darkVertsBefore, polish.Lips.color.info.darkVertsAfter],
    palmHullCount: handTargets.meshDef.extras.palmHull.length,
  },
  generator: ['scripts/frog/arm-review/arm_wrist_weights.py (Blender MCP, live scene)', 'scripts/frog/arm-review/export-shape-pose.mjs',
    'scripts/frog/arm-review/arm_sleeve_shapes.py (Blender MCP, live scene; reuses arm_motion_shapes.py helpers; applies arm_shoulder_weights.py)', 'scripts/frog/arm-review/make-arm-review-glb.mjs'],
  blendCopy: 'scripts/frog/arm-review/mascot-rigged-arm-review.blend (shorts rule + wrist rule + sleeve shoulder rule + forearm volume + arm and sleeve shape keys)', weights: 'scripts/frog/arm-review/arm-weights.json',
  sleeveWeightsJson: 'scripts/frog/arm-review/arm-sleeve-weights.json',
  shapes: 'scripts/frog/arm-review/arm-sleeve-shapes.json', supersedes: 'scripts/frog/arm-review/arm-motion-shapes.json (arm-motion pass)',
  optIn: 'Review only: ?glb=assets/mascot-rigged-arm-review.glb in a --rig-review build. Never the default model.',
};
await writeFile(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');
console.log(JSON.stringify({ sha256: manifest.sha256, bytes: manifest.bytes, baseShape: manifest.baseShape, sleeveWeights: manifest.sleeveWeights, morphTargets: { Hand: Object.keys(handTargets.added), Sleeves: Object.keys(sleeveTargets.added) }, widened, output: relative(repo, OUTPUT) }, null, 1));
