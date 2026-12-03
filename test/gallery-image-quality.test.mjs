import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import sharp from 'sharp';
import { GALLERY_PHOTOS } from '../src/gallery-photos.js';

const expectedSizes = new Map([
  ['beijing-student-address', [[1580, 530], [180, 60]]],
  ['wicys-secretary', [[480, 480], [160, 160]]],
  ['debate-coach-poster-session', [[750, 1000], [144, 192]]],
  ['wknj-radio-panel', [[800, 600], [176, 132]]],
  ['gmis-adaptive-learning-poster', [[800, 600], [176, 132]]],
  ['cornell-ifwy-dialogue', [[800, 600], [176, 132]]],
  ['well-smart-home-lab', [[541, 312], [180, 104]]],
  ['new-orleans-showcase', [[1440, 749], [180, 94]]],
  ['seoul-forum-posters', [[1300, 677], [180, 94]]],
  ['tryon-fitz-use-cases', [[1280, 1176], [144, 132]]],
  ['breakbricks-scoring-playtest', [[960, 505], [320, 168]]],
  ['gen-z-county-rent', [[1322, 683], [180, 93]]],
  ['upe-induction', [[840, 629], [176, 132]]],
  ['great-wall-exchange', [[773, 1375], [74, 132]]],
  ['google-cybersecurity-course', [[1170, 579], [180, 89]]],
  ['deloitte-cyber-simulation', [[1178, 835], [180, 128]]],
  ['os-page-replacement', [[1440, 810], [180, 101]]],
  ['game-preservation-outline', [[1539, 741], [180, 87]]],
  ['cabinet-evolution', [[864, 482], [208, 116]]],
  ['cursed-gear-character', [[640, 1006], [102, 160]]],
  ['towerbound-character', [[1600, 827], [180, 93]]],
]);

const nativeJpegHashes = new Map([
  ['assets/gallery/originals/wicys-secretary.jpg', '92bd3f497bd5d6fd127bff09c4da01c3635373e54e0726c78c6b13c61e0ba218'],
  ['assets/gallery/originals/debate-coach-poster-session.jpg', '2cc20190eefe8518689623d5bb7a70bf721a96be95af358bcb8ff494273ba8a8'],
  ['assets/gallery/originals/wknj-radio-panel.jpg', '2b8f3551c1cbce2e61677ee7b1a1b6b2a87c00a00d33b66e39b01ae8aa560edf'],
  ['assets/gallery/originals/gmis-adaptive-learning-poster.jpg', 'afe9c77059dbd8166bc73f2fd3835fd6ed63b2564a0916f127ef25e39b7b4c05'],
  ['assets/gallery/originals/cornell-ifwy-dialogue.jpg', '6d94dd0966d5a4d4715ca170d42523a4ad4b9f8aae05cfd8bd0a336d9ff7149c'],
  ['assets/gallery/originals/new-orleans-showcase.jpg', '94f530c6f783963225e143c1e6c8dfa523f1bbcbe68fae3056b50da97ea4986e'],
  ['assets/gallery/originals/tryon-fitz-use-cases.jpg', 'c738e4a093e90ebe4adb2f97bf51dae34456e3f6f04356cfdcc10747f96ed42b'],
  ['assets/gallery/originals/great-wall-exchange.jpg', '55422eb70229c2aab2e4a29f6cc79d89ae918105440f75d620ae81ec2d645f31'],
  ['assets/gallery/originals/breakbricks-scoring-playtest.jpg', '3c9438408130c707fb08fac121dd41406ba55d9f76703411d2610c5cc98fbeda'],
]);

function projectUrl(path) {
  return fileURLToPath(new URL(`../${path}`, import.meta.url));
}

async function webpChunks(path) {
  const bytes = await readFile(projectUrl(path));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', path);
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', path);
  const chunks = [];
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    chunks.push(type);
    offset += 8 + size + (size % 2);
  }
  return chunks;
}

test('every gallery preview and thumbnail is VP8L at its registered dimensions', async () => {
  assert.equal(GALLERY_PHOTOS.length, expectedSizes.size);
  for (const photo of GALLERY_PHOTOS) {
    const slug = photo.src.split('/').at(-1).replace(/\.webp$/, '');
    const sizes = expectedSizes.get(slug);
    assert(sizes, `missing registered dimensions for ${slug}`);
    for (const [path, [width, height]] of [[photo.src, sizes[0]], [photo.thumb, sizes[1]]]) {
      const metadata = await sharp(projectUrl(path)).metadata();
      assert.deepEqual([metadata.width, metadata.height], [width, height], path);
      assert((await webpChunks(path)).includes('VP8L'), `${path} is not lossless WebP`);
    }
  }
});

test('native full-size JPEGs remain byte-identical', async () => {
  for (const [path, expectedHash] of nativeJpegHashes) {
    const bytes = await readFile(projectUrl(path));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedHash, path);
    assert.equal((await sharp(bytes).metadata()).format, 'jpeg', path);
  }
  const debate = GALLERY_PHOTOS.find(photo => photo.title === 'Our Debate Coach poster session');
  assert.equal(debate.original, 'assets/gallery/originals/debate-coach-poster-session.jpg');
});

test('same-size masters use one gallery action while historical URLs keep resolving', async () => {
  for (const [slug, duplicate] of [
    ['well-smart-home-lab', 'assets/gallery/originals/well-smart-home-lab.webp'],
    ['upe-induction', 'assets/gallery/originals/upe-induction.webp'],
    ['google-cybersecurity-course', 'assets/gallery/originals/google-cybersecurity-course.webp'],
  ]) {
    const photo = GALLERY_PHOTOS.find(item => item.src.endsWith(`/${slug}.webp`));
    assert.equal(photo.original, undefined, slug);
    assert.deepEqual(
      await readFile(projectUrl(duplicate)),
      await readFile(projectUrl(photo.src)),
      `${duplicate} is not the byte-identical compatibility copy`,
    );
  }
  assert((await webpChunks('assets/gallery/originals/debate-coach-poster-session.webp')).includes('VP8L'));

  const inheritedLossySources = new Set([
    'assets/gallery/originals/cursed-gear-character.webp',
    'assets/gallery/originals/towerbound-character.webp',
  ]);
  for (const photo of GALLERY_PHOTOS) {
    if (!photo.original?.endsWith('.webp') || inheritedLossySources.has(photo.original)) continue;
    assert((await webpChunks(photo.original)).includes('VP8L'), `${photo.original} is not lossless`);
  }
  assert((await webpChunks('assets/gallery/originals/cabinet-evolution.webp')).includes('VP8L'));
});
