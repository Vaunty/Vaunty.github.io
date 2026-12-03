import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readGlb } from '../pack-glb.mjs';

// Edit metadata only: compressed buffer offsets, embedded images, and all BIN
// bytes remain valid even when the input is already meshopt packed.
export function swapCvKey(input) {
  const { json, bin } = readGlb(input);
  const changed = structuredClone(json);
  const swaps = { Selection_industry: 'Selection_activity', Selection_activity: 'Selection_industry' };
  const edits = [];
  changed.nodes.forEach((node, index) => {
    if (!swaps[node.name]) return;
    edits.push({ path: `nodes[${index}].name`, before: node.name, after: swaps[node.name] });
    node.name = swaps[node.name];
  });
  assert.equal(edits.length, 2, 'Expected exactly two authored key nodes');
  const jsonBytes = Buffer.from(JSON.stringify(changed));
  const length = Math.ceil(jsonBytes.length / 4) * 4;
  const oldEnd = 20 + input.readUInt32LE(12);
  const output = Buffer.concat([input.subarray(0, 20), jsonBytes,
    Buffer.alloc(length - jsonBytes.length, 0x20), input.subarray(oldEnd)]);
  output.writeUInt32LE(output.length, 8);
  output.writeUInt32LE(length, 12);
  const result = readGlb(output);
  assert.deepEqual(result.bin, bin);
  const restored = structuredClone(result.json);
  edits.forEach(edit => { restored.nodes[Number(edit.path.match(/\d+/)[0])].name = edit.before; });
  assert.deepEqual(restored, json, 'Only the two node names may change');
  return { bytes: output, edits };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const path = process.argv[2] || 'assets/vending-machine.glb';
  const input = await readFile(path);
  const { json } = readGlb(input);
  const key = name => json.nodes.find(node => node.name === `Selection_${name}`);
  assert.ok(key('industry').translation[1] > key('activity').translation[1], 'Key order already updated');
  const { bytes, edits } = swapCvKey(input);
  await writeFile(path, bytes);
  console.log(JSON.stringify({ edits, binaryByteIdentical: true }, null, 2));
}
