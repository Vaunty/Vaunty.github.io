import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('the fallback poster keeps its accessible copy while serving lossless responsive sources', async () => {
  const dom = new JSDOM(html);
  const poster = dom.window.document.querySelector('.mascot-poster');
  assert(poster);
  assert.equal(poster.getAttribute('src'), 'assets/poster.webp');
  assert.equal(poster.getAttribute('sizes'), 'auto, 100vw');
  assert.equal(poster.getAttribute('width'), '1600');
  assert.equal(poster.getAttribute('height'), '793');
  assert.equal(poster.getAttribute('loading'), 'lazy');
  assert.match(poster.getAttribute('alt'), /green frog/i);

  const sources = [
    ['poster-800.webp', 800, 397],
    ['poster-1200.webp', 1200, 595],
    ['poster.webp', 1600, 793],
    ['poster-2320.webp', 2320, 1150],
  ];
  assert.equal(
    poster.getAttribute('srcset'),
    sources.map(([name, width]) => `assets/${name} ${width}w`).join(', '),
  );
  for (const [name, width, height] of sources) {
    const bytes = await readFile(new URL(`../assets/${name}`, import.meta.url));
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.equal(bytes.toString('ascii', 12, 16), 'VP8L', `${name} uses the lossless WebP codec`);
    const packedSize = bytes.readUInt32LE(21);
    assert.equal((packedSize & 0x3fff) + 1, width);
    assert.equal(((packedSize >>> 14) & 0x3fff) + 1, height);
  }
  dom.window.close();
});
