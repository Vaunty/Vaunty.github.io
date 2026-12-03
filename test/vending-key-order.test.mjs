import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { swapCvKey } from '../scripts/vending-machine/swap-cv-key.mjs';
import { readGlb, packGlbLossless } from '../scripts/pack-glb.mjs';

const order = ['timeline', 'projects', 'research', 'security', 'experience', 'activity', 'research_resume', 'industry'];
test('Authored, rebuilt and keyboard key orders agree', async () => {
  const [bytes, html, builder] = await Promise.all([
    readFile(new URL('../assets/vending-machine.glb', import.meta.url)),
    readFile(new URL('../index.html', import.meta.url), 'utf8'),
    readFile(new URL('../scripts/build-vending-machine.py', import.meta.url), 'utf8'),
  ]);
  const { json } = readGlb(bytes);
  const keys = json.nodes.filter(n => n.name?.startsWith('Selection_'))
    .sort((a, b) => b.translation[1] - a.translation[1] || a.translation[0] - b.translation[0]);
  assert.deepEqual(keys.map(n => n.name.slice(10)), order);
  const nav = html.match(/<nav[^>]*class="tabs"[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...nav.matchAll(/data-tab="([^"]+)"/g)].map(m => m[1]), order);
  assert.deepEqual(JSON.parse(builder.match(/KEYS = (\[[\s\S]*?\])/)[1]), order);
});

test('Key-name edit preserves all other JSON and binary bytes, including meshopt inputs', async () => {
  const raw = await readFile(new URL('../assets/vending-machine.glb', import.meta.url));
  const packed = (await packGlbLossless(raw)).bytes;
  for (const source of [raw, packed]) {
    const before = readGlb(source);
    const { bytes, edits } = swapCvKey(source);
    assert.equal(edits.length, 2);
    const after = readGlb(bytes);
    assert.deepEqual(after.bin, before.bin);
    const expected = structuredClone(before.json);
    for (const node of expected.nodes) {
      if (node.name === 'Selection_industry') node.name = 'Selection_activity';
      else if (node.name === 'Selection_activity') node.name = 'Selection_industry';
    }
    assert.deepEqual(after.json, expected);
    assert.deepEqual(readGlb(swapCvKey(bytes).bytes).json, before.json);
  }
});
