import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { buildSite } from '../scripts/build.mjs';
import { readGlb, packGlbLossless } from '../scripts/pack-glb.mjs';

function minimalCabinet() {
  const text = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ byteLength: 4 }], bufferViews: [{ buffer: 0, byteLength: 4 }] });
  const json = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4));
  const bytes = Buffer.alloc(28 + json.length + 4);
  bytes.writeUInt32LE(0x46546c67, 0); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(json.length, 12); bytes.writeUInt32LE(0x4e4f534a, 16); json.copy(bytes, 20);
  bytes.writeUInt32LE(4, 20 + json.length); bytes.writeUInt32LE(0x004e4942, 24 + json.length);
  return bytes;
}

test('A visitor can load native controls and the guide without downloading Three.js', async () => {
  const { metafile } = await build({
    entryPoints: ['src/app.js', 'src/hero.js'], outdir: 'dist', bundle: true,
    splitting: true, format: 'esm', write: false, metafile: true,
  });
  const files = metafile.outputs;
  const initial = new Set();
  function visit(file) {
    if (initial.has(file)) return;
    initial.add(file);
    for (const dependency of files[file].imports) {
      if (dependency.kind === 'import-statement') visit(dependency.path);
    }
  }
  const entries = Object.entries(files);
  visit(entries.find(([, value]) => value.entryPoint === 'src/app.js')[0]);
  const sources = [...initial].flatMap(file => Object.keys(files[file].inputs));
  assert(sources.includes('src/site-ui.js') && sources.includes('src/chat-engine.js'));
  assert(!sources.some(path => path.startsWith('node_modules/three/')));
  for (const name of ['src/site-ui.js', 'src/spotify-player.js']) {
    assert.equal(entries.filter(([, value]) => Object.hasOwn(value.inputs, name)).length, 1,
      name + ' has one instance shared with the renderer');
  }
});

test('Build emits only into dist, preserves public assets/URLs and removes stale generated files', async t => {
  // This tiny isolated fixture never builds or changes the live repository dist.
  const folder = await mkdtemp(join(tmpdir(), 'portfolio-build-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const path of ['src', 'assets/audio', 'assets/resumes', 'dist/assets']) await mkdir(join(folder, path), { recursive: true });
  await writeFile(join(folder, 'src/hero.js'), 'import { ready } from "./part.js"; window.fixture = 42; window.rendererReady = ready;');
  await writeFile(join(folder, 'src/app.js'), 'import { ready } from "./part.js"; window.nativeReady = ready; import("./hero.js");');
  await writeFile(join(folder, 'src/part.js'), 'export const ready = Date.now();');
  await writeFile(join(folder, 'hero.js'), 'legacy source sentinel');
  const html = '<link rel="modulepreload" href="app.js" />\n<script type="module" src="app.js"></script>';
  const bustPreload = '<link rel="preload" href="assets/mascot.glb" as="fetch" crossorigin>';
  await writeFile(join(folder, 'index.html'), bustPreload + '\n' + html);
  await writeFile(join(folder, 'assets/vending-machine.glb'), minimalCabinet());
  const paths = [
    'mascot.glb', 'poster.webp', 'spotify-logo-white.svg', 'audio/roblox_nom.mp3',
    'Matthew_Ngoy_Resume_Industry.pdf', 'Matthew_Ngoy_Resume_Research.pdf',
    'resumes/Matthew_Ngoy_Resume_Industry.pdf', 'resumes/Matthew_Ngoy_Research_Resume.pdf',
  ];
  for (const path of paths) await writeFile(join(folder, 'assets', path), `unchanged ${path}`);
  await writeFile(join(folder, 'assets/mascot-rigged.glb'), 'unfinished source');
  await writeFile(join(folder, 'assets/mascot-rigged-body-review.glb'), 'unfinished body review');
  const releasePath = 'assets/mascot-rigged-arm-review.glb';
  const source = await readFile(new URL('../assets/mobile-bubble.glb', import.meta.url));
  const expected = Buffer.from((await packGlbLossless(source)).bytes);
  assert.notDeepEqual(expected, source, 'the stand-in GLB exercises mesh compression');
  await writeFile(join(folder, releasePath), source);
  await writeFile(join(folder, 'dist/assets/mascot-rigged.glb'), 'old copied derivative');
  await writeFile(join(folder, 'dist/assets/mascot-rigged-body-review.glb'), 'old copied derivative');
  await writeFile(join(folder, 'dist/stale.js'), 'old artifact');
  await buildSite(folder);
  assert.equal(await readFile(join(folder, 'hero.js'), 'utf8'), 'legacy source sentinel', 'Build never rewrites the source root');
  assert.match(await readFile(join(folder, 'dist/hero.js'), 'utf8'), /window\.fixture=42/);
  const nativeEntry = await readFile(join(folder, 'dist/app.js'), 'utf8');
  assert.match(nativeEntry, /nativeReady/);
  assert.match(nativeEntry, /import\("\.\/hero\.js"\)/);
  assert.doesNotMatch(nativeEntry, /window\.fixture/);
  const built = await readFile(join(folder, 'dist/index.html'), 'utf8');
  const shared = built.match(/^<link rel="modulepreload" href="(chunks\/[^"]+\.js)" \/>\n/);
  assert(shared, 'The generated HTML hints the shared native UI dependency');
  await access(join(folder, 'dist', shared[1]));
  assert.equal(built.slice(shared[0].length), html);
  for (const path of paths) assert.equal(await readFile(join(folder, 'dist/assets', path), 'utf8'), `unchanged ${path}`);
  assert.equal(readGlb(await readFile(join(folder, 'dist/assets/vending-machine.glb'))).json.asset.version, '2.0');
  await assert.rejects(access(join(folder, 'dist/stale.js')), { code: 'ENOENT' });
  await assert.rejects(access(join(folder, 'dist/assets/mascot-rigged.glb')), { code: 'ENOENT' });
  await assert.rejects(access(join(folder, 'dist/assets/mascot-rigged-body-review.glb')), { code: 'ENOENT' });
  assert.deepEqual(await readFile(join(folder, 'dist', releasePath)), expected);
  assert.equal(await readFile(join(folder, 'assets/mascot-rigged.glb'), 'utf8'), 'unfinished source');
  assert.equal(await readFile(join(folder, 'assets/mascot-rigged-body-review.glb'), 'utf8'), 'unfinished body review');
  assert.deepEqual(await readFile(join(folder, releasePath)), source);
  await rm(join(folder, releasePath));
  await assert.rejects(buildSite(folder), { code: 'ENOENT', path: join(folder, releasePath) });
});

test('The review build ships the release frog and both review alternatives without preloading the bust', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'portfolio-review-build-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const path of ['src', 'assets']) await mkdir(join(folder, path), { recursive: true });
  await writeFile(join(folder, 'src/hero.js'), 'window.fixture = 1;');
  await writeFile(join(folder, 'src/app.js'), 'import("./hero.js");');
  await writeFile(join(folder, 'index.html'), '<link rel="preload" href="assets/mascot.glb" as="fetch" crossorigin><script type="module" src="hero.js"></script>');
  // A small GLB with meshes stands in for each rig, so packing visibly changes its bytes.
  const source = await readFile(new URL('../assets/mobile-bubble.glb', import.meta.url)), packed = Buffer.from((await packGlbLossless(source)).bytes);
  assert.notEqual(Buffer.compare(packed, source), 0, 'the stand-in GLB is compressible');
  await writeFile(join(folder, 'assets/vending-machine.glb'), minimalCabinet());
  const derivatives = ['mascot-rigged', 'mascot-rigged-body-review', 'mascot-rigged-arm-review'];
  for (const name of derivatives) await writeFile(join(folder, `assets/${name}.glb`), source);
  await writeFile(join(folder, 'assets/mascot.glb'), 'original bust');
  await buildSite(folder, { rigReview: true });
  for (const name of derivatives) {
    const built = await readFile(join(folder, `dist/assets/${name}.glb`));
    assert.equal(Buffer.compare(built, packed), 0, `${name} is meshopt-packed into the review build`);
    assert.equal(readGlb(built).json.asset.version, '2.0');
  }
  assert.equal(await readFile(join(folder, 'dist/assets/mascot.glb'), 'utf8'), 'original bust');
  assert.doesNotMatch(await readFile(join(folder, 'dist/index.html'), 'utf8'), /preload/);
});
