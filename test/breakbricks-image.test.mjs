import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { BREAKBRICKS_GALLERY_PHOTO, breakbricksFigure } from '../src/breakbricks-media.js';
import { GALLERY_PHOTOS } from '../src/gallery-photos.js';
import { bindPhotoGallery } from '../src/photo-gallery.js';
import { renderTimeline } from '../src/timeline.js';

const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');

function webpLosslessSize(buffer) {
  assert.equal(buffer.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buffer.toString('ascii', 8, 16), 'WEBPVP8L');
  assert.equal(buffer[20], 0x2f);
  const bits = buffer.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
}

function jpegSize(buffer) {
  assert.equal(buffer.readUInt16BE(0), 0xffd8);
  let offset = 2;
  while (offset + 8 < buffer.length) {
    if (buffer[offset] !== 0xff) { offset++; continue; }
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return [buffer.readUInt16BE(offset + 7), buffer.readUInt16BE(offset + 5)];
    }
    offset += length + 2;
  }
  throw new Error('JPEG dimensions were not found');
}

test('BreakBricks keeps one authentic original behind lossless responsive previews', async () => {
  const photo = GALLERY_PHOTOS.find(item => item.src === BREAKBRICKS_GALLERY_PHOTO.src);
  assert.equal(photo, BREAKBRICKS_GALLERY_PHOTO);
  assert.deepEqual(photo.widths, [960, 1483]);
  assert.equal(photo.original, 'assets/gallery/originals/breakbricks-scoring-playtest.jpg');
  assert.equal(photo.thumb, 'assets/gallery/thumbs/breakbricks-scoring-playtest.webp');

  const [thumb, preview, original, sources] = await Promise.all([
    readFile(new URL(`../${photo.thumb}`, import.meta.url)),
    readFile(new URL(`../${photo.src}`, import.meta.url)),
    readFile(new URL(`../${photo.original}`, import.meta.url)),
    readFile(new URL('../assets/gallery/SOURCES.md', import.meta.url), 'utf8'),
  ]);
  assert.deepEqual(webpLosslessSize(thumb), [320, 168]);
  assert.deepEqual(webpLosslessSize(preview), [960, 505]);
  assert.deepEqual(jpegSize(original), [1483, 780]);
  assert.match(sources, /833b3413b9d4b6c19656006b431103579ff7e3a0/);
  assert.match(sources, /05_scoring_playtest\.png/);
});

test('BreakBricks project and timeline figures share one gallery destination and responsive metadata', () => {
  const project = new JSDOM(`<main>${breakbricksFigure()}</main>`).window.document;
  const figure = project.querySelector('.breakbricks-gameplay--project');
  const trigger = figure.querySelector('[data-gallery-photo]');
  const image = trigger.querySelector('img');
  assert.equal(figure.querySelectorAll('a').length, 1);
  assert.equal(trigger.getAttribute('href'), BREAKBRICKS_GALLERY_PHOTO.src);
  assert.equal(image.getAttribute('srcset'), `${BREAKBRICKS_GALLERY_PHOTO.src} 960w, ${BREAKBRICKS_GALLERY_PHOTO.original} 1483w`);
  assert.match(image.getAttribute('sizes'), /max-width: 600px/);
  assert.match(image.alt, /1–0 scoreboard/);
  assert.match(figure.querySelector('figcaption').textContent, /resets the gold ball to center/);

  const { window } = new JSDOM('<main></main>');
  const root = window.document.querySelector('main');
  renderTimeline(root);
  const milestone = root.querySelector('#card-timeline-breakbricks-roblox');
  assert(milestone.querySelector('.tl-story-breakbricks'));
  assert.equal(milestone.querySelector('.milestone-mark img').getAttribute('src'), 'assets/logos/roblox-r.webp');
  assert.equal(milestone.querySelectorAll(`a[href="${BREAKBRICKS_GALLERY_PHOTO.src}"]`).length, 1);
  assert.match(milestone.querySelector('.breakbricks-gameplay--timeline img').getAttribute('sizes'), /max-width: 550px/);
  window.close();
});

test('the BreakBricks figure opens the normal album with the authentic full-size source', async t => {
  const { window } = new JSDOM(page, { url: 'http://localhost/' });
  t.after(() => window.close());
  const doc = window.document;
  const dialog = doc.getElementById('photoAlbum');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  bindPhotoGallery(doc, async () => GALLERY_PHOTOS);

  const host = doc.createElement('div');
  host.innerHTML = breakbricksFigure('timeline');
  doc.body.append(host);
  host.querySelector('[data-gallery-photo]').click();
  await new Promise(resolve => setImmediate(resolve));

  const image = dialog.querySelector('[data-photo-frame] img');
  assert(dialog.open);
  assert.equal(image.getAttribute('src'), BREAKBRICKS_GALLERY_PHOTO.src);
  assert.equal(image.srcset, `${BREAKBRICKS_GALLERY_PHOTO.src} 960w, ${BREAKBRICKS_GALLERY_PHOTO.original} 1483w`);
  assert.equal(dialog.querySelector('[data-photo-original]').getAttribute('href'), BREAKBRICKS_GALLERY_PHOTO.original);
  assert.equal(dialog.querySelector('[data-photo-title]').textContent, BREAKBRICKS_GALLERY_PHOTO.title);
  assert.equal(dialog.querySelector('[data-photo-link]').getAttribute('href'), '#/projects/breakbricks-roblox');
});
