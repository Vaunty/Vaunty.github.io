import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { readGlb } from '../scripts/pack-glb.mjs';
import { PLAYLIST_THEMES } from '../src/playlist-themes.js';
import {
  FABRIC_STYLES, FABRIC_PART, GETA_LIFT, OUTFIT_URL, outfitUrl,
  bakeFabricZones, createFrogOutfits, fabricUniforms,
} from '../src/frog-outfits.js';

const EFFECTS = Object.values(PLAYLIST_THEMES).map(theme => theme.effect);
const MOUNTS = new Set(['HeadSquash', 'FootL', 'FootR', 'ThighL', 'ShinL', 'ThighR', 'ShinR', 'Chest', 'Pelvis', 'UpperArmR', 'ForearmR', 'HandR', 'UpperArmL', 'ForearmL']);

test('Every playlist world has a distinct garment style with a valid palette', () => {
  const styles = new Set();
  for (const effect of EFFECTS) {
    const spec = FABRIC_STYLES[effect];
    assert.ok(spec, `${effect} has an outfit`);
    styles.add(spec.style);
    for (const key of ['a', 'b', 'c', 'd']) assert.match(spec[key], /^#[0-9a-f]{6}$/i, `${effect}.${key}`);
    assert.ok(spec.outfit.length > 8, `${effect} describes its outfit`);
  }
  assert.equal(styles.size, EFFECTS.length, 'no two worlds share a garment style');
  // Numbuh 5's royal blue tee contrasts unmistakably against the frog's green skin (#5aaf4e).
  const kn = new THREE.Color(FABRIC_STYLES['tv-left-on'].a), skin = new THREE.Color('#5aaf4e');
  const knHsl = kn.getHSL({}), skinHsl = skin.getHSL({});
  assert.ok(Math.abs(knHsl.h - skinHsl.h) > 0.15 && Math.abs(knHsl.l - skinHsl.l) > 0.08, 'Numbuh 5 tee contrasts strongly against the frog skin');
});

test('The outfit GLB holds one fitted group per world, mounted on real frog nodes', async () => {
  const { json } = readGlb(await readFile(new URL(`../${OUTFIT_URL}`, import.meta.url)));
  const byName = new Map(json.nodes.map((node, index) => [node.name, { node, index }]));
  for (const effect of EFFECTS) {
    const group = byName.get(`Outfit_${effect}`);
    assert.ok(group, `Outfit_${effect} exists`);
    const children = group.node.children || [];
    assert.ok(children.length > 0, `${effect} has pieces`);
    for (const child of children) {
      const name = json.nodes[child].name;
      assert.ok(MOUNTS.has(name.split('__')[0]), `${name} rides a known frog node`);
      assert.ok(json.nodes[child].mesh !== undefined, `${name} is a mesh`);
    }
  }
  assert.equal(byName.get('Outfit_last-call').node.extras?.geta_lift, GETA_LIFT, 'geta height matches the runtime lift');
  assert.ok(!byName.has('Outfit_slap-vinyl-beanie'), 'no leftover groups');
  const triangles = json.meshes.reduce((sum, mesh) => sum + mesh.primitives.reduce((s, p) => s + json.accessors[p.indices].count / 3, 0), 0);
  assert.ok(triangles < 100000, `outfits stay light (${triangles} triangles)`);
});

function fakeFrog({ fullBody }) {
  const mascot = new THREE.Group(); mascot.name = 'Mascot';
  const headSquash = new THREE.Group(); headSquash.name = 'HeadSquash'; headSquash.position.set(0, 0.6, 0);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1.5), new THREE.MeshBasicMaterial()); base.name = 'Base';
  base.position.set(0, -0.55, 0);
  mascot.add(headSquash, base);
  const nodes = { Mascot: mascot, HeadSquash: headSquash, Base: base };
  if (fullBody) {
    for (const name of ['FootL', 'FootR', 'Chest', 'Pelvis']) {
      const node = new THREE.Bone(); node.name = name; mascot.add(node); nodes[name] = node;
    }
    nodes.FootL.position.set(0.49, -2.42, 0.04); nodes.FootR.position.set(-0.49, -2.42, 0.04);
  }
  mascot.updateMatrixWorld(true);
  return nodes;
}

function outfitGltf(effects = EFFECTS) {
  const scene = new THREE.Group();
  for (const effect of effects) {
    const group = new THREE.Group(); group.name = `Outfit_${effect}`;
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.5), new THREE.MeshBasicMaterial()); hat.name = `HeadSquash__${effect}Hat`;
    hat.position.set(0, 1.6, 0);
    group.add(hat);
    if (effect === 'last-call') {
      group.userData.geta_lift = GETA_LIFT;
      for (const side of ['L', 'R']) {
        const geta = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 1), new THREE.MeshBasicMaterial()); geta.name = `Foot${side}__Geta`;
        group.add(geta);
      }
    }
    scene.add(group);
  }
  return { scene };
}

test('Outfits lazy-load only the chosen world, cache it, swap, and lift only a frog with feet onto geta', async () => {
  for (const fullBody of [true, false]) {
    const nodes = fakeFrog({ fullBody }), uniforms = fabricUniforms(THREE);
    const requests = [];
    const outfits = createFrogOutfits({
      THREE, nodes, uniforms,
      load: (url, done) => {
        requests.push(url);
        const effect = url.slice(url.lastIndexOf('/') + 1, -'.glb'.length);
        done(outfitGltf([effect]));
      },
    });
    assert.deepEqual(requests, [], 'nothing loads until a playlist is chosen');
    outfits.setEffect('last-call');
    assert.deepEqual(requests, [outfitUrl('last-call')], 'only the chosen world is requested');
    await new Promise(setImmediate); // pieces pop on only after the loader's warm-up promise settles
    for (let i = 0; i < 40; i++) outfits.update(1 / 30);
    assert.equal(outfits.effect, 'last-call');
    assert.equal(uniforms.uFabricMix.value, 1, 'garment fully applied');
    assert.equal(uniforms.uFabricStyle.value, FABRIC_STYLES['last-call'].style);
    const hat = nodes.HeadSquash.getObjectByName('HeadSquash__last-callHat');
    assert.ok(hat?.visible, 'hat rides the head');
    if (fullBody) {
      assert.ok(nodes.FootL.getObjectByName('FootL__Geta')?.visible, 'geta ride the feet');
      assert.ok(Math.abs(outfits.soleLift - GETA_LIFT) < 1e-9, 'frog stands on the geta');
      assert.equal(outfits.footLift, GETA_LIFT);
    } else {
      assert.equal(outfits.soleLift, 0, 'the bust has no feet to lift');
      assert.equal(outfits.footLift, 0);
    }
    outfits.setEffect('ooo-dusk');
    assert.deepEqual(requests, [outfitUrl('last-call'), outfitUrl('ooo-dusk')]);
    await new Promise(setImmediate);
    for (let i = 0; i < 40; i++) outfits.update(1 / 30);
    assert.equal(outfits.effect, 'ooo-dusk');
    assert.equal(hat.visible, false, 'the previous outfit is put away');
    assert.equal(outfits.soleLift, 0, 'no lift without geta');
    outfits.setEffect('last-call');
    assert.equal(requests.length, 2, 'a cached world is not downloaded again');
    for (let i = 0; i < 40; i++) outfits.update(1 / 30);
    assert.equal(outfits.effect, 'last-call');
    outfits.setEffect(null);
    for (let i = 0; i < 40; i++) outfits.update(1 / 30);
    assert.equal(outfits.effect, null);
    assert.equal(uniforms.uFabricMix.value, 0, 'the frog wears its own clothes again');
  }
});

test('A failed world load is retried once while it is still selected', async t => {
  const nodes = fakeFrog({ fullBody: true }), uniforms = fabricUniforms(THREE);
  const realSetTimeout = globalThis.setTimeout;
  let retry = null;
  t.after(() => { globalThis.setTimeout = realSetTimeout; });
  globalThis.setTimeout = (fn, delay) => { retry = { fn, delay }; return 0; };
  let requests = 0;
  const outfits = createFrogOutfits({
    THREE, nodes, uniforms,
    load: (url, done, fail) => {
      requests++;
      if (requests === 1) fail(new Error('offline'));
      else done(outfitGltf(['castle-baile']));
    },
  });
  outfits.setEffect('castle-baile');
  assert.equal(requests, 1);
  assert.equal(retry?.delay, 1000, 'the retry is delayed');
  retry.fn();
  assert.equal(requests, 2, 'the active world is retried once');
  await new Promise(setImmediate);
  for (let i = 0; i < 40; i++) outfits.update(1 / 30);
  assert.equal(outfits.effect, 'castle-baile');
});

test('Reduced motion applies an outfit at once', () => {
  const nodes = fakeFrog({ fullBody: true }), uniforms = fabricUniforms(THREE);
  const outfits = createFrogOutfits({ THREE, nodes, uniforms, load: (url, done) => done(outfitGltf(['castle-baile'])), reduced: () => true });
  outfits.setEffect('castle-baile');
  outfits.update(0);
  assert.equal(outfits.effect, 'castle-baile');
  assert.equal(uniforms.uFabricMix.value, 1);
  assert.ok(nodes.HeadSquash.getObjectByName('HeadSquash__castle-baileHat').visible);
});

test('Garment zones mark collar, cuff and hem bands from the bind pose', () => {
  const nodes = fakeFrog({ fullBody: false });
  assert.ok(bakeFabricZones(THREE, nodes.Base, FABRIC_PART.body, nodes.Mascot));
  const zone = nodes.Base.geometry.attributes.fabricZone, pos = nodes.Base.geometry.attributes.fabricPos;
  assert.equal(zone.count, nodes.Base.geometry.attributes.position.count);
  let hemTrim = 0, midTrim = 0;
  for (let i = 0; i < zone.count; i++) {
    const y = pos.getY(i);
    if (y < -1.1) hemTrim = Math.max(hemTrim, zone.getX(i));
    if (Math.abs(y + 0.55) < 0.05) midTrim = Math.max(midTrim, zone.getX(i));
  }
  assert.equal(hemTrim, 1, 'the hem is trim');
  assert.equal(midTrim, 0, 'the middle of the shirt is not');
  assert.equal(bakeFabricZones(THREE, nodes.Base, FABRIC_PART.body, nodes.Mascot), false, 'baking twice is a no-op');
});
