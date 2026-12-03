import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readGlb, writeGlb } from '../../pack-glb.mjs';

// Four baked vertex-colour streams from the approved sculpt, already in the
// protected bust's vertex order. The browser downloads one ordinary GLB.
const palette = JSON.parse(readFileSync(new URL('palette.json', import.meta.url), 'utf8'));
const meshopt = 'EXT_meshopt_compression';
const aligned = size => Math.ceil(size / 4) * 4;

export function finishBustSurfaces(original) {
  // A new or custom model retains its own paint and material treatment.
  if (createHash('sha256').update(original).digest('hex') !== palette.sourceSha256) return original;
  const { json, bin } = readGlb(original);
  const edits = Object.entries(palette.colors).map(([name, encoded]) => {
    const node = json.nodes.find(item => item.name === name);
    const color = json.meshes[node.mesh].primitives[0].attributes.COLOR_0;
    const stream = json.bufferViews[json.accessors[color].bufferView].extensions[meshopt];
    return { stream, offset: stream.byteOffset, previous: aligned(stream.byteLength), bytes: Buffer.from(encoded, 'base64') };
  }).sort((a, b) => a.offset - b.offset);
  const parts = [];
  let cursor = 0;
  for (const edit of edits) {
    parts.push(bin.subarray(cursor, edit.offset), edit.bytes, Buffer.alloc(aligned(edit.bytes.length) - edit.bytes.length));
    cursor = edit.offset + edit.previous;
    edit.stream.byteLength = edit.bytes.length;
  }
  parts.push(bin.subarray(cursor));
  const result = Buffer.concat(parts);
  // A compressed view points into the real buffer through its extension.
  // Uncompressed views (such as the carton label) point there directly.
  for (const view of json.bufferViews) {
    const span = view.extensions?.[meshopt] ?? view;
    if (span.buffer !== 0) continue;
    const offset = span.byteOffset ?? 0;
    let relocated = offset;
    for (const edit of edits) {
      if (edit.offset >= offset) break;
      relocated += aligned(edit.bytes.length) - edit.previous;
    }
    span.byteOffset = relocated;
  }
  json.buffers[0].byteLength = result.length;
  const mascot = json.nodes.find(node => node.name === 'Mascot');
  mascot.extras = { ...mascot.extras, polishedBustSurfaces: true };
  return writeGlb(json, result);
}
