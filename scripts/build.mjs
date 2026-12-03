import { build } from 'esbuild';
import { mkdir, cp, readFile, writeFile, rm } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packGlbLossless, splitGlbByRoots } from './pack-glb.mjs';
import { finishBustSurfaces } from './frog/bust-finish/apply.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE_FROG = 'mascot-rigged-arm-review.glb';
const REVIEW_FROGS = ['mascot-rigged.glb', 'mascot-rigged-body-review.glb'];
const WORLD_ASSETS = [
  { name: 'playlist-props.glb', label: 'Playlist world props', prefix: 'Prop_', output: 'world-props', effect: name => name.slice('Prop_'.length).toLowerCase().replaceAll('_', '-') },
  { name: 'frog-outfits.glb', label: 'Frog world outfits', prefix: 'Outfit_', output: 'world-outfits', effect: name => name.slice('Outfit_'.length).toLowerCase() },
];

async function playlistEffects(root) {
  try {
    const module = await import(pathToFileURL(join(root, 'src/playlist-themes.js')).href);
    return [...new Set(Object.values(module.PLAYLIST_THEMES ?? {}).map(theme => theme.effect).filter(Boolean))];
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' || error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function buildSite(directory = projectRoot, { rigReview = false } = {}) {
  const root = resolve(directory), output = join(root, 'dist');
  // Only this generated child directory is cleaned; source assets stay intact.
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: ['src/app.js', 'src/hero.js'],
    outdir: 'dist',
    chunkNames: 'chunks/[name]-[hash]',
    bundle: true,
    splitting: true,
    metafile: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    legalComments: 'eof',
  });
  // Let the browser fetch the guide alongside its entry script. Only static
  // imports qualify, so the renderer still waits for native controls to bind.
  const appHint = '<link rel="modulepreload" href="app.js" />';
  const nativeHints = metafile.outputs['dist/app.js'].imports
    .filter(dependency => dependency.kind === 'import-statement' && !dependency.external)
    .map(dependency => '<link rel="modulepreload" href="' + posix.relative('dist', dependency.path) + '" />');
  const html = (await readFile(join(root, 'index.html'), 'utf8'))
    .replace(/<link\b[^>]*\brel="preload"[^>]*\bhref="assets\/mascot\.glb"[^>]*>\s*/g, '')
    .replace(appHint, [...nativeHints, appHint].join('\n'));
  await writeFile(join(output, 'index.html'), html);
  // Packed frogs and per-world chunks are written below from their source masters.
  const masters = [RELEASE_FROG, ...REVIEW_FROGS, ...WORLD_ASSETS.map(asset => asset.name)];
  const masterPaths = new Set(masters.map(name => join(root, 'assets', name)));
  await cp(join(root, 'assets'), join(output, 'assets'), {
    recursive: true,
    filter: source => !masterPaths.has(resolve(source)),
  });
  const bustPath = join(output, 'assets/mascot.glb');
  const originalBust = await readFile(bustPath);
  const finishedBust = finishBustSurfaces(originalBust);
  if (finishedBust !== originalBust) await writeFile(bustPath, finishedBust);
  const cabinet = await packGlbLossless(await readFile(join(root, 'assets/vending-machine.glb')));
  await writeFile(join(output, 'assets/vending-machine.glb'), cabinet.bytes);
  console.log(`Vending GLB: ${cabinet.stats.inputBytes.toLocaleString('en-US')} → ${cabinet.stats.outputBytes.toLocaleString('en-US')} bytes (lossless meshopt)`);
  // Lazy playlist assets: each world gets only its collectibles and outfit.
  // The authored masters stay in assets/ and never ship as eager downloads.
  const expectedEffects = await playlistEffects(root);
  const splitEffects = new Map();
  for (const asset of WORLD_ASSETS) {
    const raw = await readFile(join(root, 'assets', asset.name)).catch(e => e.code === 'ENOENT' ? null : Promise.reject(e));
    if (!raw) {
      if (expectedEffects.length) throw new Error(`Missing ${asset.name} for ${expectedEffects.length} playlist effects`);
      continue;
    }
    const chunks = splitGlbByRoots(raw, { prefix: asset.prefix });
    const byEffect = new Map(chunks.map(chunk => [asset.effect(chunk.name), chunk]));
    if (expectedEffects.length) {
      const missing = expectedEffects.filter(effect => !byEffect.has(effect));
      if (missing.length) throw new Error(`${asset.name} is missing groups for: ${missing.join(', ')}`);
      for (const effect of byEffect.keys()) if (!expectedEffects.includes(effect)) console.warn(`${asset.name}: ignoring unused group for ${effect}`);
    }
    splitEffects.set(asset.name, new Set(byEffect.keys()));
    const destination = join(output, 'assets', asset.output);
    await mkdir(destination, { recursive: true });
    let masterBytes = raw.length, totalBytes = 0;
    for (const [effect, chunk] of [...byEffect].sort(([a], [b]) => a.localeCompare(b))) {
      if (expectedEffects.length && !expectedEffects.includes(effect)) continue;
      const packed = await packGlbLossless(chunk.bytes);
      await writeFile(join(destination, `${effect}.glb`), packed.bytes);
      totalBytes += packed.bytes.length;
      console.log(`${asset.label} ${effect}: ${packed.stats.inputBytes.toLocaleString('en-US')} → ${packed.stats.outputBytes.toLocaleString('en-US')} bytes (lossless meshopt)`);
    }
    console.log(`${asset.label} master: ${masterBytes.toLocaleString('en-US')} bytes split into ${byEffect.size} lazy downloads, ${totalBytes.toLocaleString('en-US')} bytes total`);
  }
  const [propEffects, outfitEffects] = WORLD_ASSETS.map(({ name }) => splitEffects.get(name));
  if (propEffects && outfitEffects && [...propEffects].sort().join() !== [...outfitEffects].sort().join()) {
    throw new Error('Playlist prop and frog outfit worlds do not match');
  }
  const frogs = rigReview ? [RELEASE_FROG, ...REVIEW_FROGS] : [RELEASE_FROG];
  for (const name of frogs) {
    const bytes = await readFile(join(root, 'assets', name)).catch(error => {
      if (error.code === 'ENOENT' && name !== RELEASE_FROG) return null;
      throw error;
    });
    if (!bytes) continue;
    const frog = await packGlbLossless(bytes);
    await writeFile(join(output, 'assets', name), frog.bytes);
    console.log(`Frog GLB ${name}: ${frog.stats.inputBytes.toLocaleString('en-US')} -> ${frog.stats.outputBytes.toLocaleString('en-US')} bytes (lossless meshopt)`);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await buildSite(projectRoot, { rigReview: process.argv.includes('--rig-review') });
