import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { SECTION_GUIDES } from '../src/section-guide.js';
import { PLAYLIST_THEMES } from '../src/playlist-themes.js';

test('each section has lossless, transparent preview and high-density portraits for every outfit', async () => {
  const worlds = ['base', ...Object.values(PLAYLIST_THEMES).map(theme => theme.effect)];
  for (const world of worlds) {
    for (const tab of Object.keys(SECTION_GUIDES)) {
      for (const [suffix, size] of [['', 256], ['@3x', 960]]) {
        const path = `../assets/section-portraits/${world}/${tab}${suffix}.webp`;
        const data = await readFile(new URL(path, import.meta.url));
        assert.equal(data.toString('ascii', 8, 16), 'WEBPVP8L', path);
        assert.equal(data[20], 0x2f, path);
        // A VP8L header packs two 14-bit dimensions and the alpha flag.
        const header = data.readUInt32LE(21);
        assert.ok(header & (1 << 28), `missing alpha channel in ${path}`);
        assert.equal((header & 0x3fff) + 1, size, path);
        assert.equal(((header >>> 14) & 0x3fff) + 1, size, path);
      }
    }
  }
});
