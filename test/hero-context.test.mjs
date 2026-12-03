import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const require = createRequire(import.meta.url);
const WORLD_PROP_NODE = effect => `Prop_${effect.replaceAll('-', '_')}`;
const DEFAULT_MASCOT = 'assets/mascot-rigged-arm-review.glb';
const LEGACY_BUST = 'assets/mascot.glb';
const OPTIONAL_REVIEW_MASCOTS = ['assets/mascot-rigged.glb', 'assets/mascot-rigged-body-review.glb'];
const flush = () => new Promise(resolve => setImmediate(resolve));
let bundle;

const traverse = direction => new Promise(resolve => {
  window.addEventListener('popstate', () => setImmediate(resolve), { once: true });
  window.history[direction]();
});

test('The bare URL loads the full-body mascot while the crayon tracks transfer through the first rendered frame', async t => {
  const f = await fixture(t, { deferLoads: true });
  const drawing = f.root.querySelector('.crayon-loader');
  const setAttribute = drawing.setAttribute.bind(drawing);
  t.mock.method(drawing, 'setAttribute', (name, value) => {
    if (name === 'aria-valuenow' && value === '100') {
      assert(f.mascot.renderer.renders > 0, 'The first full-color update comes after the first draw');
    }
    setAttribute(name, value);
  });
  const percent = () => {
    const value = Number(drawing.getAttribute('aria-valuenow'));
    assert.equal(drawing.style.getPropertyValue('--crayon-fill'), value + '%');
    return value;
  };
  const jobs = [];
  f.mascot.renderer.compileAsync = () => new Promise(resolve => jobs.push(resolve));
  const startsAt = percent();
  let previous = startsAt;
  for (const filename of [f.modelUrl, 'assets/vending-machine.glb', 'assets/mobile-bubble.glb']) {
    const load = globalThis.__heroGPU.loads.find(item => item.url === filename);
    assert(load, `Requested ${filename}`);
    load.progress({ lengthComputable: false, loaded: 5000, total: 0 });
    assert.equal(percent(), previous, 'Unknown totals cannot advance the transfer');
    load.progress({ lengthComputable: true, loaded: 50, total: 100 });
    assert(percent() > previous, filename + ' contributes partial transfer progress');
    previous = percent();
    load.progress({ lengthComputable: true, loaded: 40, total: 100 });
    assert.equal(percent(), previous, 'An out-of-order transfer event cannot rewind the drawing');
  }
  for (const key of ['model', 'bubble', 'cabinet']) {
    await f.settleAsset(key);
    assert(percent() > previous, key + ' settled its decode');
    previous = percent();
  }
  jobs.shift()(); await flush();
  assert(percent() > previous && percent() < 100);
  assert.equal(f.mascot.renderer.renders, 0);
  jobs.forEach(resolve => resolve()); await flush();
  assert.equal(percent(), 100);
  assert(f.mascot.renderer.renders > 0 && f.root.classList.contains('mascot-ready'));
  assert.equal(window.location.search, '');
  assert.equal(f.modelUrl, DEFAULT_MASCOT);
  assert(f.mascot.state.skeletal, 'The ordinary route enters the skeletal full-body path');
  assert(f.root.querySelector('.mascot-stage').classList.contains('full-body'));
});

test('Visible first-frame meshes compile in parallel while native navigation stays usable', async t => {
  const f = await fixture(t, { rigged: true, deferLoads: true });
  const m = f.mascot, jobs = [];
  m.renderer.compileAsync = (group, camera, scene) => {
    assert.equal(camera, m.camera);
    assert.equal(scene, m.scene);
    return new Promise((resolve, reject) => jobs.push({ meshes: group.children, resolve, reject }));
  };
  for (const name of ['cabinet', 'model', 'bubble']) await f.settleAsset(name);
  assert.equal(jobs.length, 3, 'All assets can submit shaders before the first completes');
  const originals = new Set();
  m.scene.traverseVisible(node => { if (node.isMesh) originals.add(node.geometry); });
  assert(jobs.every(job => job.meshes.length && job.meshes.every(node => originals.has(node.geometry))));
  const head = jobs[1].meshes.find(node => node.name === 'Head');
  assert.equal(head.geometry, m.state.nodes.Head.geometry);
  assert.equal(head.material, m.state.nodes.Head.material);
  assert.equal(head.skeleton, m.state.nodes.Head.skeleton);
  assert(jobs[0].meshes.every(node => !/^Drink_/.test(node.name)), 'Hidden drink templates can wait');
  jobs[0].resolve(); jobs[2].reject(new Error('shader warm-up unavailable')); await flush();
  assert.equal(m.renderer.renders, 0);
  assert(!f.root.classList.contains('mascot-ready'));
  assert(document.querySelector('nav.tabs').closest('.home-selections'));
  f.choose('projects'); await flush();
  assert.equal(f.root.dataset.section, 'projects');
  assert.equal(m.renderer.renders, 0, 'The pending GPU cannot stall a native section visit');
  jobs[1].resolve(); await flush();
  assert(f.root.classList.contains('mascot-ready') && m.renderer.renders > 0);
  assert.equal(f.root.dataset.section, 'projects');
  assert.equal(m.state.vendKey, 'projects', 'The first scene adopts the drink selected through native navigation');
  assert.equal(m.state.heldDrink?.parent, m.state.nodes.DrinkRig);
  assert.equal(m.state.nodes.Box.visible, false, 'Only the selected drink appears in the hand');
  assert.equal(m.state.justVended, false);
  assert(Math.abs(m.state.nextIdleSip - m.state.t - .35) < .001, 'The native selection follows the usual first-sip cue');
});

test('A lost context invalidates outstanding first-frame shader work', async t => {
  const f = await fixture(t, { deferLoads: true }), m = f.mascot, jobs = [];
  m.renderer.compileAsync = () => new Promise(resolve => jobs.push(resolve));
  await f.settleAsset('model'); await f.settleAsset('cabinet');
  f.event('webglcontextlost');
  await f.settleAsset('bubble');
  assert.equal(m.renderer.renders, 0);
  f.event('webglcontextrestored');
  assert(f.root.classList.contains('mascot-ready'));
  const restoredDraws = m.renderer.renders;
  jobs.forEach(resolve => resolve()); await flush();
  assert.equal(m.renderer.renders, restoredDraws, 'The old context cannot present the scene again');
});

test('A driver that never signals completion still reaches a rendered, interactive first frame', async t => {
  const f = await fixture(t, { deferLoads: true }), m = f.mascot, deadlines = [];
  const nativeTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
    if (delay !== 6000) return nativeTimeout(callback, delay, ...args);
    deadlines.push(callback);
  });
  m.renderer.compileAsync = () => new Promise(() => {});
  for (const name of ['model', 'bubble', 'cabinet']) await f.settleAsset(name);
  assert.equal(deadlines.length, 3);
  assert.equal(m.renderer.renders, 0);
  deadlines.forEach(finish => finish()); await flush();
  assert(m.renderer.renders > 0 && f.root.classList.contains('mascot-ready'));
  assert(document.querySelector('nav.tabs').classList.contains('vending-projected'));
  f.assertUnlocked();
});

for (const order of [
  ['model', 'cabinet', 'bubble'], ['model', 'bubble', 'cabinet'],
  ['cabinet', 'model', 'bubble'], ['cabinet', 'bubble', 'model'],
  ['bubble', 'model', 'cabinet'], ['bubble', 'cabinet', 'model'],
]) test(`Startup reveals a rendered composition after ${order.join(' → ')}`, async t => {
  const f = await fixture(t, { rigged: true, width: 390, deferLoads: true });
  const nav = document.querySelector('nav.tabs'), loading = document.querySelector('.mascot-loading');
  f.root.querySelector('.home-selections > summary').focus();
  for (const name of order.slice(0, -1)) {
    await f.settleAsset(name);
    assert(!f.root.classList.contains('mascot-ready'), 'No partial composition is revealed');
    const menu = nav.closest('details.home-selections');
    assert(menu && !menu.open, 'Fallback keys stay inside the closed reading menu until requested');
    assert.equal(window.getComputedStyle(loading).display, 'none');
    assert(!nav.hidden && !nav.classList.contains('vending-controls'));
    assert.equal(f.mascot.state.running, false, 'No hidden animation queue starts while loading');
  }
  const rendersBefore = f.mascot.renderer.renders;
  await f.settleAsset(order.at(-1));
  assert(f.mascot.renderer.renders > rendersBefore, 'A final-layout frame exists before reveal');
  assert(f.root.classList.contains('mascot-ready'));
  assert.equal(window.getComputedStyle(loading).display, 'none');
  assert(nav.closest('.mascot-stage') && nav.classList.contains('vending-projected'));
  assert.equal(document.activeElement, nav.querySelector('button'), 'Keyboard focus follows the menu onto the cabinet');
  assert.match(nav.style.transform, /^matrix3d\(/);
  assert(!/NaN|Infinity/.test(nav.style.transform));
  assert(f.mascot.state.nodes.MobileBubbleRig.visible);
});

for (const failed of ['cabinet', 'bubble']) for (const reducedMotion of [false, true]) {
  test(`Startup still reveals with ${failed} unavailable (${reducedMotion ? 'reduced' : 'normal'} motion)`, async t => {
    t.mock.method(console, 'warn', () => {});
    const f = await fixture(t, { rigged: true, deferLoads: true, reducedMotion });
    for (const name of ['model', 'bubble', 'cabinet']) await f.settleAsset(name, { fail: name === failed });
    assert(f.root.classList.contains('mascot-ready'));
    assert(f.mascot.renderer.renders > 0);
    const nav = document.querySelector('nav.tabs');
    assert(!nav.hidden && [...nav.querySelectorAll('button')].every(button => !button.disabled));
    if (failed === 'cabinet') {
      assert(nav.closest('.home-selections'));
      f.choose('projects'); await flush();
      assert.equal(f.root.dataset.section, 'projects');
    } else assert(!f.root.querySelector('#guideNote').hidden, 'The native note supplies the failed model bubble');
  });
}

test('Context recovery during startup waits for the remaining asset, then renders before revealing', async t => {
  const f = await fixture(t, { rigged: true, deferLoads: true });
  await f.settleAsset('model'); f.event('webglcontextlost');
  await f.settleAsset('cabinet'); f.event('webglcontextrestored');
  assert(!f.root.classList.contains('mascot-ready'));
  assert(document.querySelector('nav.tabs').closest('.home-selections'));
  await f.settleAsset('bubble');
  assert(f.root.classList.contains('mascot-ready'));
  assert(!f.root.classList.contains('mascot-fallback'));
  assert(f.mascot.renderer.renders > 0);
});

test('The castle home camera keeps the spinning Power Star above the crown and inside the canvas', async t => {
  const f = await fixture(t, { rigged: true, width: 1851 });
  const m = f.mascot;
  Object.defineProperty(window, 'innerHeight', { value: 856 });
  window.dispatchEvent(new window.CustomEvent('portfolio-music-theme', {
    detail: { themeEnabled: true, theme: { effect: 'castle-baile' } },
  }));
  const load = globalThis.__heroGPU.loads.find(asset => asset.url.endsWith('/castle-baile.glb') && asset.url.includes('world-props'));
  const bytes = await readFile(new URL('../assets/playlist-props.glb', import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoImageDecode' }; });
  load.ready(await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''));
  await flush();
  f.resize(1851, 636);
  const star = m.scene.getObjectByName('N64PowerStar'), crown = m.scene.getObjectByName('PeachCrown');
  const vertex = new THREE.Vector3();
  function verticalRange(object) {
    let min = Infinity, max = -Infinity;
    object.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      const positions = mesh.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(m.camera);
        min = Math.min(min, vertex.y); max = Math.max(max, vertex.y);
      }
    });
    return { min, max };
  }
  for (let i = 0; i < 36; i++) {
    m.advance(.25);
    assert(star.parent.visible && star.parent.parent.visible, 'Tune In shows the collectible');
    const starY = verticalRange(star);
    assert(starY.max < 1, 'All five points fit inside the canvas throughout the hover');
    assert(starY.min > verticalRange(crown).max, 'Daylight separates the star from the crown');
  }
});

for (const end of ['complete', 'reject', 'timeout', 'context loss']) {
  test(`Slow collectible shaders reveal only the latest choice after ${end}`, async t => {
    const f = await fixture(t), m = f.mascot;
    const anchor = m.scene.getObjectByName('PlaylistWorldProps');
    const chooseWorld = effect => window.dispatchEvent(new window.CustomEvent('portfolio-music-theme', {
      detail: { themeEnabled: true, theme: { effect } },
    }));
    let timeout;
    const nativeTimeout = globalThis.setTimeout;
    t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
      if (delay !== 1500) return nativeTimeout(callback, delay, ...args);
      timeout = callback;
    });
    const jobs = [];
    m.renderer.compileAsync = object => object?.name?.startsWith('Prop_')
      ? new Promise((resolve, reject) => jobs.push({ name: object.name, resolve, reject }))
      : Promise.resolve();
    const loadWorld = effect => {
      chooseWorld(effect);
      const load = [...globalThis.__heroGPU.loads].reverse().find(candidate => candidate.url.endsWith(`world-props/${effect}.glb`));
      assert(load, `Requested ${effect}`);
      const scene = new THREE.Group();
      const item = new THREE.Group(); item.name = WORLD_PROP_NODE(effect); scene.add(item);
      load.ready({ scene });
    };
    loadWorld('slap-vinyl');
    loadWorld('ooo-dusk');
    m.advance(.1);
    assert(!anchor.visible && anchor.children.every(item => !item.visible));
    const latest = () => [...jobs].reverse().find(job => job.name === 'Prop_ooo_dusk' && !job.done);
    if (end === 'context loss') f.event('webglcontextlost');
    else {
      const job = latest(); assert(job, 'The latest world is warming its shaders');
      if (end === 'reject') { job.done = true; job.reject(new Error('driver unavailable')); }
      else if (end === 'timeout') { job.done = true; timeout(); }
      else { job.done = true; job.resolve(); }
    }
    await flush();
    if (end === 'context loss') {
      assert.equal(m.state.running, false);
      f.event('webglcontextrestored');
      await flush();
      const restored = latest(); assert(restored, 'The restored context re-warms the active world');
      restored.done = true; restored.resolve();
      await flush();
    }
    m.advance(.1);
    assert.deepEqual(anchor.children.filter(item => item.visible).map(item => item.name), ['Prop_ooo_dusk']);
    if (end === 'timeout') {
      chooseWorld('slap-vinyl');
      const job = jobs.find(candidate => candidate.name === 'Prop_slap_vinyl' && !candidate.done);
      assert(job, 'The first world kept its outstanding warm-up');
      job.done = true; job.resolve(); await flush(); m.advance(.1);
      assert.deepEqual(anchor.children.filter(item => item.visible).map(item => item.name), ['Prop_slap_vinyl']);
    }
  });
}

test('Native selection during a slow load remains usable when the scene eventually arrives', async t => {
  const f = await fixture(t, { rigged: true, deferLoads: true });
  await f.settleAsset('model'); await f.settleAsset('cabinet');
  f.root.querySelector('.home-selections > summary').click();
  assert(f.root.querySelector('.home-selections').open);
  f.choose('projects'); await flush();
  assert.equal(f.root.dataset.section, 'projects');
  assert(!f.mascot.vending.busy);
  await f.settleAsset('bubble');
  assert.equal(f.root.dataset.section, 'projects');
  assert(f.root.classList.contains('mascot-ready'));
  assert(document.querySelector('nav.tabs').hidden, 'Late readiness does not reopen home navigation over a section');
});

test('Only the explicit legacy bust can reveal its archived poster before the module executes', async t => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const cases = [
    ['bare default', '', false],
    ['new full-body rig', `?glb=${DEFAULT_MASCOT}`, false],
    ['older full-body rig', `?glb=${OPTIONAL_REVIEW_MASCOTS[0]}`, false],
    ['body-review rig', `?glb=${OPTIONAL_REVIEW_MASCOTS[1]}`, false],
    ['invalid override', '?glb=assets/not-allowed.glb', false],
    ['legacy bust', `?glb=${LEGACY_BUST}`, true],
  ];
  for (const [name, search, legacyBust] of cases) {
    const dom = new JSDOM(html, { url: `http://localhost:4173/${search}`, runScripts: 'dangerously' });
    t.after(() => dom.window.close());
    const { document } = dom.window;
    const root = document.querySelector('[data-mascot]');
    const poster = document.querySelector('.mascot-poster');
    assert.equal(document.documentElement.classList.contains('legacy-bust'), legacyBust, `${name} gets the right pre-render class`);
    assert(!document.documentElement.classList.contains('mascot-review'), `${name} has no stale review-mode class`);
    assert.equal(dom.window.getComputedStyle(poster).display, 'none', `${name} hides the archived poster while loading`);
    root.classList.add('mascot-fallback');
    assert.equal(dom.window.getComputedStyle(poster).display === 'none', !legacyBust, `${name} keeps the poster ${legacyBust ? 'available' : 'suppressed'} on failure`);
    assert.equal(document.querySelector('nav.tabs').hidden, false, `${name} retains the native section links`);
    assert.equal(document.querySelector('nav.tabs').querySelectorAll('button').length, 8);
    assert.equal(document.querySelector('.mascot-canvas'), null, 'This assertion is before any renderer exists');
  }
});

for (const requestedGlb of OPTIONAL_REVIEW_MASCOTS) {
  test(`A missing bookmarked ${requestedGlb.split('/').at(-1)} loads the production full-body model once`, async t => {
    const f = await fixture(t, { requestedGlb, missingRequestedModel: true });
    assert.deepEqual(f.modelRequests, [requestedGlb, DEFAULT_MASCOT]);
    assert(f.mascot.state.skeletal);
    assert(f.root.querySelector('.mascot-stage').classList.contains('full-body'));
    assert(f.root.classList.contains('mascot-ready'));
    assert(!f.root.classList.contains('mascot-fallback'));
  });
}

for (const rigged of [false, true]) test(`Browser Back/Forward restores the actual drink without replaying motion (${rigged ? 'full body' : 'legacy bust'})`, async t => {
  const f = await fixture(t, { rigged, width: 390 }), m = f.mascot;
  m.freeze(); f.choose('projects'); m.advance(12); await flush();
  assert.equal(f.root.dataset.section, 'projects');
  assert.equal(window.history.state.portfolioView.drink, 'projects');
  assert.equal(document.title, 'Projects · Matthew Ngoy');
  await traverse('back');
  assert.equal(f.root.dataset.view, 'home');
  assert(m.discard.active, 'Back still performs the requested throw-away');
  const time = m.state.t;
  // Forward is also safe while the return disposal has not finished.
  await traverse('forward');
  assert.equal(f.root.dataset.section, 'projects');
  assert.equal(m.state.drinkProfile.name, 'Mountain Dew');
  assert(m.state.heldDrink && !m.state.nodes.Box.visible);
  assert.equal(m.state.t, time, 'History restores without advancing a walking frame');
  f.assertUnlocked();
  assert.match(document.querySelector('#drinkBadge').textContent, /Mountain Dew.*Projects/);
  f.back(); f.finishBack(); await flush();
  assert(m.state.nodes.Box.visible);
  if (rigged) assert.equal(m.state.skeletal.station.away, false, 'Back rehomes the frog with the original carton');
});

test('A browser history change during a vend wins over its eventual completion', async t => {
  const f = await fixture(t, { rigged: true }), m = f.mascot;
  m.freeze(); f.choose('timeline'); m.advance(12); await flush();
  f.back(); f.finishBack(); await flush();
  f.choose('projects'); m.advance(2);
  await traverse('back'); // Return to the prior Timeline entry while walking.
  m.advance(12); await flush(); await flush();
  assert.equal(f.root.dataset.section, 'timeline');
  assert.equal(m.state.drinkProfile.name, 'Bloxy Cola');
  assert.equal(window.history.state.portfolioView.section, 'timeline');
  f.assertUnlocked();
});

test('Escape unwinds machine focus before closing an existing 3D answer', async t => {
  const f = await fixture(t, { width: 390 }), m = f.mascot;
  m.freeze(); document.querySelector('#questionIdea').click(); m.advance(.5);
  assert(m.bubbleSurface.answerActive);
  const focus = document.querySelector('.machine-focus');
  focus.click(); focus.focus(); m.advance(.5);
  const escape = () => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  escape(); m.advance(.5);
  assert.equal(m.camera.zoom, 1);
  assert.equal(document.activeElement, focus);
  assert(m.bubbleSurface.answerActive, 'The underlying answer survives the first Escape');
  escape();
  assert(!m.bubbleSurface.answerActive);
  assert.equal(document.activeElement.id, 'mascotAskInput');
});

for (const fromWidth of [1440, 390]) for (const phase of ['walk', 'press', 'pickup']) {
  test(`Resizing ${fromWidth}px during ${phase} keeps the live physical targets fixed`, { timeout: 20000 }, async t => {
    const f = await fixture(t, { rigged: true, width: fromWidth }), m = f.mascot;
    m.freeze(); f.choose('activity'); m.advance(1.21);
    const action = m.state.skeletal.action, segment = action.segments.find(s => s.type === phase);
    const plannedTarget = action.target.clone(), plannedTray = action.tray.clone();
    m.advance(segment.offset + .22 - m.state.skeletal.elapsed);
    const liveKey = m.vending.contact('activity').point;
    const modelScale = m.state.nodes.Mascot.scale.clone();
    const cabinet = m.vending.nodes.VendingMachine, cabinetMatrix = cabinet.matrixWorld.clone();
    const toWidth = fromWidth === 1440 ? 390 : 1440;
    f.resize(toWidth, toWidth === 390 ? 727 : 635);
    assert.equal(m.state.skeletal.action, action, 'Resize neither restarts nor abandons the transaction');
    assert(m.vending.contact('activity').point.distanceTo(liveKey) < 1e-8, 'No live key drift during resize');
    assert(m.state.nodes.Mascot.scale.distanceTo(modelScale) < 1e-8, 'Limb scale stays in the route coordinate system');
    assert.deepEqual(cabinet.matrixWorld.elements, cabinetMatrix.elements, 'The tray remains in the same cabinet frame');
    m.advance(.01);
    assert(m.state.skeletal.action.target.distanceTo(plannedTarget) < 1e-8);
    assert(m.state.skeletal.action.tray.distanceTo(plannedTray) < 1e-8);
    assert(Math.abs(m.camera.aspect - toWidth / (toWidth === 390 ? 727 : 635)) < 1e-8, 'The camera still fits the new viewport');
    m.advance(action.duration + 1); await flush();
    f.assertUnlocked(); assert.equal(f.root.dataset.section, 'activity');
    assert.equal(m.state.nodes.Mascot.scale.x, toWidth === 390 ? .85 : .95, 'Latest responsive layout applies after completion');
    f.back(); f.finishBack(); await flush();
    assert.equal(m.state.heldDrink, null); assert(m.state.nodes.Box.visible);
  });
}

for (const reducedMotion of [false, true]) {
  test(`Phone focus fits the bank without scrolling (${reducedMotion ? 'reduced' : 'normal'} motion)`, async t => {
    const width = reducedMotion ? 390 : 320;
    const f = await fixture(t, { width, reducedMotion }), m = f.mascot;
    const button = document.querySelector('.machine-focus');
    let scrolls = 0;
    window.scrollBy = () => scrolls++;
    assert(button.classList.contains('is-pulsing'));
    f.resize(width, 420);
    m.freeze();
    button.click();
    m.advance(.5);
    const ys = m.vending.controlCorners().map(point => (1 - point.project(m.camera).y) * 420 / 2);
    assert(Math.min(...ys) >= 7, 'The first row clears the stage top');
    assert(Math.max(...ys) <= 420 - 56, 'The last row clears the return control');
    assert.equal(scrolls, 0);
    assert(!button.classList.contains('is-pulsing'));
    assert.equal(window.sessionStorage.getItem('portfolio.machineFocusSeen'), 'true');
    button.click();
    m.advance(.5);
    assert(!button.classList.contains('is-pulsing'), 'Returning to the whole machine keeps the hint dismissed');
  });
}

test('An edge-on cabinet settles before the phone camera enlarges its controls', async t => {
  const f = await fixture(t, { width: 390 }), m = f.mascot;
  const key = document.querySelector('[data-tab="projects"]');
  const focus = document.querySelector('.machine-focus');
  m.freeze();
  const pointer = (type, x) => {
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 200, button: 0 });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'touch' } });
    key.dispatchEvent(event);
  };
  pointer('pointerdown', 20); pointer('pointermove', 290); m.advance(.2); pointer('pointerup', 290);
  assert.equal(m.vending.orbit.settled, false);
  focus.click(); m.advance(.12);
  assert.equal(m.camera.zoom, 1, 'Focus waits while the physical bank turns back toward the viewer');
  assert.equal(focus.getAttribute('aria-pressed'), 'true', 'The requested mode is acknowledged immediately');
  m.advance(.18);
  assert.equal(m.vending.orbit.settled, true);
  assert(m.camera.zoom >= 1 && m.camera.zoom < 1.1, 'Camera transition begins gently after the rotation finishes');
  m.advance(.45);
  assert(m.camera.zoom > 1.5);
  focus.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  m.advance(.5);
  assert.equal(m.camera.zoom, 1);
  assert.equal(document.activeElement, focus);
});

for (const cabinetFirst of [false, true]) {
  test(`Mascot failure restores full native navigation when cabinet loads ${cabinetFirst ? 'first' : 'last'}`, async t => {
    const f = await fixture(t, { rigged: true, width: 320, modelFailure: true, cabinetFirst });
    const nav = document.querySelector('nav.tabs');
    assert(nav.closest('.home-selections'));
    assert(!nav.classList.contains('vending-controls'));
    assert.equal(nav.style.transform, '');
    assert.equal(nav.style.width, '');
    assert.equal(document.querySelector('.machine-focus').hidden, true);
    assert.deepEqual(f.modelRequests, [DEFAULT_MASCOT], 'A missing production model falls back to native navigation without retrying another GLB');
    assert(f.root.classList.contains('mascot-fallback'));
    assert.equal(nav.querySelector('[data-tab="industry"]').textContent, 'Industry resume');
    f.choose('industry'); await flush();
    assert.equal(f.root.dataset.section, 'industry'); f.assertUnlocked();
    f.back(); await flush(); assert.equal(f.root.dataset.view, 'home');
    assert.equal(nav.hidden, false);
  });
}

for (const rigged of [false, true]) for (const width of [320, 390]) {
  test(`Machine focus enlarges physical targets and resets before selection (${rigged ? 'full body' : 'legacy bust'}, ${width}px)`, { timeout: 20000 }, async t => {
    const f = await fixture(t, { rigged, width }), m = f.mascot;
    const button = document.querySelector('.machine-focus');
    assert.equal(button.hidden, false);
    m.freeze(); button.click(); m.advance(.5);
    assert.equal(button.textContent, 'Show whole machine');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    const points = m.vending.controlCorners().map(p => p.project(m.camera));
    const rectangles = [];
    for (let i = 0; i < points.length; i += 4) {
      const face = points.slice(i, i + 4), xs = face.map(p => (p.x + 1) * width / 2), ys = face.map(p => (1 - p.y) * 635 / 2);
      const rect = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
      assert(rect.right - rect.left >= 80 && rect.bottom - rect.top >= 44, 'Every physical face has a useful touch target');
      assert(rect.left >= 16 && rect.right <= width - 16 && rect.top >= 0 && rect.bottom <= 635 - 50, 'The bank fits clear of the return control');
      rectangles.push(rect);
    }
    for (let i = 0; i < rectangles.length; i++) for (let j = i + 1; j < rectangles.length; j++) {
      const a = rectangles[i], b = rectangles[j];
      assert(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'Targets do not overlap');
    }
    assert.equal(m.state.nodes.MobileBubbleRig.visible, false);
    f.choose('projects'); m.advance(.6);
    assert.equal(m.camera.zoom, 1, 'Camera is home before the throw completes or the frog walks');
    assert.equal(button.hidden, true);
    m.vending.settle(); await flush();
    f.back(); f.finishBack(); await flush();
    assert.equal(m.camera.zoom, 1); assert.equal(button.getAttribute('aria-pressed'), 'false');
    button.click(); m.advance(.5);
    f.event('webglcontextlost');
    assert.equal(button.hidden, true);
    const nav = document.querySelector('nav.tabs');
    assert(!nav.classList.contains('vending-controls'));
    assert(nav.closest('.home-selections'));
    assert.equal(nav.style.transform, '');
    assert.equal(nav.querySelector('[data-tab="industry"]').textContent, 'Industry resume');
    f.event('webglcontextrestored'); m.advance(.1);
    assert(nav.classList.contains('vending-controls'));
    assert(nav.closest('.mascot-stage'));
    assert.equal(m.camera.zoom, 1); assert.equal(button.getAttribute('aria-pressed'), 'false');
  });
}

for (const width of [320, 390, 1440]) {
  test(`Full-body review path completes empty-hand vend, pickup, section and Back at ${width}px`, { timeout: 20000 }, async t => {
    const f = await fixture(t, { rigged: true, width }), m = f.mascot, n = m.state.nodes;
    assert(m.state.skeletal); assert.equal(m.buttonReach, undefined);
    assert.equal(n.Hand.geometry.getAttribute('sipArmWeights'), undefined, 'No legacy deformation is stacked onto the real skin');
    m.freeze(); f.choose('activity'); m.advance(1.21);
    assert(['Box', 'Straw', 'Liquid'].every(name => !n[name].visible));
    assert.equal(m.state.heldDrink, null);
    const sequence = m.state.skeletal.action, press = sequence.segments.find(s => s.type === 'press');
    m.advance(press.offset + .74 - m.state.skeletal.elapsed);
    assert.equal(m.state.skeletal.phase, 'press');
    assert.equal(n.MobileBubbleRig.visible, false);
    assert.equal(m.state.heldDrink, null, 'No incoming or outgoing held drink during contact');
    // Matthew: no return to the start before the section opens. It opens as
    // soon as the drink is secured (both hands, out of the tray) while the
    // turn toward the viewer still plays, with the frog where it caught it.
    m.advance(sequence.securedAt - m.state.skeletal.elapsed + .05); await flush(); await flush();
    assert.equal(f.root.dataset.view, 'section', 'The section opens once the drink is secured');
    assert(m.vending.busy, 'The presentation turn blends into the open section');
    assert(m.state.heldDrink, 'The drink is already in both hands');
    const station = m.state.skeletal.station, at = n.Mascot.getWorldPosition(new THREE.Vector3());
    assert.equal(station.away, true, 'The pickup-side station is not home');
    assert(Math.hypot(at.x - station.x, at.z - station.z) < .02, 'The frog stands at its pickup-side station as the section opens');
    m.advance(sequence.duration + 1); await flush();
    f.assertUnlocked(); assert.equal(f.root.dataset.section, 'activity');
    const after = n.Mascot.getWorldPosition(new THREE.Vector3());
    assert(Math.hypot(after.x - station.x, after.z - station.z) < .02, 'The frog stays beside the tray through the section switch');
    assert(m.state.heldDrink); assert.equal(m.state.heldDrink.parent, n.DrinkRig);
    f.back(); f.finishBack(); await flush(); f.assertUnlocked();
    assert.equal(m.state.skeletal.station.away, false, 'Back runs the frog home before the carton returns');
    assert.equal(m.state.heldDrink, null); assert.equal(f.root.dataset.view, 'home');
    assert(['Box', 'Straw', 'Liquid'].every(name => n[name].visible));
    const floor = n.Ground.getWorldPosition(new THREE.Vector3()).y;
    assert(Math.abs(floor) < .001, 'Back ends at the same floor');
    for (const name of ['HeelL', 'HeelR', 'HeadTop']) {
      const point = n[name].getWorldPosition(new THREE.Vector3()).project(m.camera);
      assert(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, `${name} remains inside the ${width}px camera`);
    }
  });
}
// Matthew: the cabinet farther right with a clear gap, the bubble covering
// neither model, and the bubble belonging to the frog. Measured on the
// projected skinned frog, the actual cabinet and the actual Blender bubble.
for (const width of [320, 390, 1440]) {
  test(`Full-body home keeps the frog, the cabinet and the bubble apart at ${width}px`, { timeout: 20000 }, async t => {
    const f = await fixture(t, { rigged: true, width }), m = f.mascot, n = m.state.nodes;
    f.resize(width, 635); f.resize(width, 635);
    m.freeze(); m.advance(.1);
    m.scene.updateMatrixWorld(true);
    const v = new THREE.Vector3(), stageHeight = 635;
    const rectOf = (root, keep = () => true) => {
      const r = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      root.traverse(o => {
        if (!o.isMesh || !keep(o)) return;
        for (let p = o; p; p = p.parent) if (!p.visible) return;
        if (o.isSkinnedMesh) o.skeleton.update();
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += 3) {
          o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).project(m.camera);
          const x = (v.x + 1) / 2 * width, y = (1 - v.y) / 2 * stageHeight;
          r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y);
        }
      });
      return r;
    };
    const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    const frog = rectOf(n.Mascot, o => !/Bubble/.test(o.name)), cabinet = rectOf(m.vending.nodes.VendingMachine, o => !/Shadow/.test(o.name));
    const bubble = rectOf(n.MobileBubbleRig);
    // The bubble's body (everything but the tail, which may rest on the head).
    n.MobileBubbleFace.geometry.computeBoundingBox();
    const bodyBottom = n.MobileBubbleFace.geometry.boundingBox.min.y - .12, body = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const mesh of [n.MobileBubbleFrame, n.MobileBubbleInset, n.MobileBubbleFace]) {
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < bodyBottom) continue;
        v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).project(m.camera);
        const x = (v.x + 1) / 2 * width, y = (1 - v.y) / 2 * stageHeight;
        body.x0 = Math.min(body.x0, x); body.x1 = Math.max(body.x1, x); body.y0 = Math.min(body.y0, y); body.y1 = Math.max(body.y1, y);
      }
    }
    t.diagnostic(`frog ${frog.x0.toFixed(0)}-${frog.x1.toFixed(0)}, cabinet ${cabinet.x0.toFixed(0)}-${cabinet.x1.toFixed(0)}, bubble y ${bubble.y0.toFixed(0)}-${bubble.y1.toFixed(0)}`);
    assert(n.MobileBubbleRig.visible, 'The 3D bubble is shown at home');
    assert(cabinet.x0 - frog.x1 >= 6, `A clear gap between frog and cabinet (${(cabinet.x0 - frog.x1).toFixed(1)} px)`);
    assert(frog.x0 >= 0 && cabinet.x1 <= width - 6, 'Neither model is pushed off the stage');
    assert.equal(overlap(body, frog), 0, 'The bubble body covers no part of the frog (its tail may rest on the head)');
    assert.equal(overlap(bubble, cabinet), 0, 'The bubble covers no part of the cabinet');
    // The outermost point on the speaker's side is the tail tip. The same
    // mesh turns toward the frog across a desktop column or below a phone note.
    const frame = n.MobileBubbleFrame, pos = frame.geometry.attributes.position;
    const beside = width > 600;
    let tip = null;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(frame.matrixWorld).project(m.camera);
      if (!tip || (beside ? v.x > tip.x : v.y < tip.y)) tip = v.clone();
    }
    const tipX = (tip.x + 1) * width / 2, tipY = (1 - tip.y) * stageHeight / 2;
    if (beside) {
      assert(bubble.x1 < frog.x0, 'the desktop note occupies the column beside the frog');
      assert(tipX >= m.bubbleSurface.rect.left + m.bubbleSurface.rect.width, 'the mesh aims right, toward the frog');
    } else {
      assert(tipY >= m.bubbleSurface.rect.top + m.bubbleSurface.rect.height, 'the mesh aims down, toward the frog');
      assert(tipX >= frog.x0 && tipX <= frog.x1, 'the indicator is over the actual frog');
    }
  });
}
for (const offset of [.2, 4.5, 9.2]) {
  test(`Full-body vend context loss at ${offset}s settles once and restores original carton after Back`, { timeout: 20000 }, async t => {
    const f = await fixture(t, { rigged: true }), m = f.mascot;
    f.choose('projects'); m.advance(offset); f.event('webglcontextlost'); await flush(); f.assertUnlocked();
    const held = m.state.heldDrink; assert(held); assert.equal(m.state.skeletal.phase, 'idle');
    f.event('webglcontextrestored'); m.advance(.1); assert.equal(m.state.heldDrink, held);
    f.back(); f.event('webglcontextlost'); await flush(); f.assertUnlocked();
    assert.equal(m.state.heldDrink, null); assert(m.state.nodes.Box.visible);
  });
}

// Execute the actual hero, navigation, vend and discard together. Only GPU
// calls, canvas painting and network asset transport are replaced; geometry,
// callbacks, DOM events and promise ordering remain the production code.
async function fixture(t, { rigged = true, requestedGlb = null, missingRequestedModel = false,
  width = 900, modelFailure = false, cabinetFirst = true, reducedMotion = false, deferLoads = false } = {}) {
  bundle ||= build({ entryPoints: [fileURLToPath(new URL('../src/hero.js', import.meta.url))],
    bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent',
    plugins: [{ name: 'cpu-webgl-fixture', setup(builder) {
      builder.onResolve({ filter: /^three$/ }, args => args.namespace === 'gpu-stub'
        ? { path: 'three', external: true } : { path: 'three', namespace: 'gpu-stub' });
      builder.onLoad({ filter: /.*/, namespace: 'gpu-stub' }, () => ({ contents: `
        export * from 'three';
        export const WebGLRenderer = globalThis.__heroGPU.Renderer;
        export class PMREMGenerator { fromScene() { return { texture: null }; } dispose() {} }
      ` }));
      builder.onResolve({ filter: /three\/addons\/loaders\/GLTFLoader\.js$/ }, () => ({ path: 'loader', namespace: 'loader-stub' }));
      builder.onLoad({ filter: /.*/, namespace: 'loader-stub' }, () => ({ contents: `
        export class GLTFLoader {
          setMeshoptDecoder() { return this; }
          load(url, ready, progress, failed) { globalThis.__heroGPU.loads.push({ url, ready, progress, failed }); }
        }
      ` }));
    } }], external: ['three/addons/libs/meshopt_decoder.module.js'] });
  const requestedModelUrl = requestedGlb || (rigged ? DEFAULT_MASCOT : LEGACY_BUST);
  const modelUrl = missingRequestedModel ? DEFAULT_MASCOT : requestedModelUrl;
  const search = requestedGlb ? `?glb=${requestedGlb}` : rigged ? '' : `?glb=${LEGACY_BUST}`;
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'), { url: `http://localhost:4173/${search}` });
  const win = dom.window, frames = new Map(), loads = [];
  let frameID = 0, stageHeight = 635;
  const previous = new Map();
  const expose = (name, value) => { previous.set(name, globalThis[name]); globalThis[name] = value; };
  t.after(() => {
    dom.window.close();
    for (const [key, value] of previous) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  });
  const request = callback => { frames.set(++frameID, callback); return frameID; };
  const cancel = id => frames.delete(id);
  win.matchMedia = query => ({ matches: query.includes('max-width: 600px') ? width <= 600 : query.includes('max-width: 920px') ? width <= 920 : query.includes('prefers-reduced-motion') && reducedMotion, addEventListener() {}, removeEventListener() {} });
  win.requestAnimationFrame = request; win.cancelAnimationFrame = cancel;
  win.scrollBy = () => {}; win.scrollTo = () => {};
  win.HTMLElement.prototype.scrollIntoView = () => {};
  win.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: width, bottom: stageHeight, width, height: stageHeight });
  win.HTMLCanvasElement.prototype.getContext = () => new Proxy({ measureText: text => ({ width: String(text).length * 12 }) },
    { get(target, key) { return target[key] ?? (() => {}); } });
  for (const [key, value] of Object.entries({ window: win, document: win.document, location: win.location,
    matchMedia: win.matchMedia, requestAnimationFrame: request, cancelAnimationFrame: cancel,
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win),
    ResizeObserver: class { observe() {} disconnect() {} }, IntersectionObserver: class { observe() {} disconnect() {} },
    fetch: async () => ({ ok: false }) })) expose(key, value);
  class Renderer {
    constructor({ canvas }) { this.domElement = canvas; this.size = new THREE.Vector2(1, 1); this.renders = 0; this.capabilities = { getMaxAnisotropy: () => 1 }; this.debug = { checkShaderErrors: true }; }
    getSize(target) { return target.copy(this.size); }
    setDrawingBufferSize(width, height) { this.size.set(width, height); }
    setClearColor() {}
    render(scene, camera) { this.renders++; scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); }
  }
  expose('__heroGPU', { Renderer, loads });
  const stage = document.querySelector('.mascot-stage');
  Object.defineProperties(stage, { clientWidth: { get: () => width }, clientHeight: { get: () => stageHeight } });
  const dependency = name => name === 'three' ? THREE : name.endsWith('/meshopt_decoder.module.js') ? { MeshoptDecoder } : require(name);
  new Function('require', 'module', 'exports', (await bundle).outputFiles[0].text)(dependency, { exports: {} }, {});
  const requestedModelLoad = loads.find(load => load.url === requestedModelUrl);
  assert(requestedModelLoad, `${search ? 'Explicit' : 'Bare'} URL requested ${requestedModelUrl}`);
  let missingLoad = null;
  if (missingRequestedModel) {
    assert(OPTIONAL_REVIEW_MASCOTS.includes(requestedModelUrl), 'Only an optional review model may use the compatibility fallback fixture');
    missingLoad = requestedModelLoad;
    missingLoad.failed(new Error('bookmarked review model unavailable'));
  }
  const modelLoad = loads.find(load => load.url === modelUrl && load !== missingLoad);
  assert(modelLoad, `${requestedModelUrl} resolved to ${modelUrl}`);
  if (modelFailure) t.mock.method(console, 'warn', () => {});
  let failedModel;
  if (modelFailure && !cabinetFirst) {
    failedModel = modelLoad;
    failedModel.failed(new Error('mascot unavailable'));
  }
  const settledLoads = new Set();
  async function settleAsset(name, { fail = false } = {}) {
    const load = name === 'cabinet' ? loads.find(item => item.url.includes('vending-machine'))
      : name === 'bubble' ? loads.find(item => item.url.includes('mobile-bubble')) : modelLoad;
    assert(load, `Requested ${name}`); assert(!settledLoads.has(load), `Settle ${name} once`);
    settledLoads.add(load);
    if (fail) { load.failed(new Error(`${name} unavailable`)); return; }
    const bytes = await readFile(new URL(`../${load.url}`, import.meta.url));
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoImageDecode' }; });
    load.ready(await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''));
  }
  for (let i = 0; !deferLoads && i < loads.length; i++) {
    if (loads[i] === failedModel || loads[i] === missingLoad) continue;
    if (modelFailure && loads[i] === modelLoad) { loads[i].failed(new Error('mascot unavailable')); continue; }
    const { url, ready } = loads[i], bytes = await readFile(new URL(`../${url}`, import.meta.url));
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoImageDecode' }; });
    ready(await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''));
  }
  const mascot = win.__mascot, root = document.querySelector('[data-mascot]'), canvas = stage.querySelector('.mascot-canvas');
  if (!deferLoads) {
    assert.equal(mascot.state.ready, !modelFailure); assert.equal(mascot.vending.ready, true);
    if (!modelFailure) {
      assert.equal(Boolean(mascot.state.skeletal), rigged, `${modelUrl} selects the intended animation path`);
      assert.equal(stage.classList.contains('full-body'), rigged, `${modelUrl} selects the intended stage layout`);
    }
  }
  const event = type => {
    const event = new win.Event(type, { cancelable: true }); canvas.dispatchEvent(event); return event;
  };
  const assertUnlocked = () => {
    assert.equal(mascot.vending.busy, false);
    assert.equal(mascot.discard.active, false);
    assert.equal(document.querySelector('nav.tabs').hasAttribute('aria-busy'), false);
    assert([...document.querySelectorAll('.tab-btn')].every(button => !button.disabled));
  };
  const modelRequests = loads.filter(load => [DEFAULT_MASCOT, LEGACY_BUST, ...OPTIONAL_REVIEW_MASCOTS].includes(load.url)).map(load => load.url);
  return { mascot, root, canvas, frames, event, assertUnlocked, settleAsset, modelUrl, modelRequests,
    resize(nextWidth, nextHeight = stageHeight) {
      width = nextWidth; stageHeight = nextHeight;
      stage.dispatchEvent(new win.CustomEvent('mascot-answer-layout'));
    },
    choose: key => document.querySelector(`[data-tab="${key}"]`).click(),
    back: () => document.querySelector('[data-vending-back]').click(),
    // Back throws the drink where the selection left the frog; the full-body
    // frog then runs home before the original carton returns. It must finish
    // promptly (no long queue), whatever the route.
    finishBack(limit = rigged ? 2.9 : 1.3) {
      const remaining = mascot.discard.remaining;
      assert(remaining <= limit, `Back takes ${remaining}s of discard time (limit ${limit})`);
      mascot.advance(remaining + .2);
    } };
}

for (const time of [.08, .95, 2.1, 2.60]) {
  test(`Context loss at ${time}s settles the actual hero/navigation once without another frame`, { timeout: 20000 }, async t => {
    const f = await fixture(t), m = f.mascot;
    const original = ['Box', 'Straw', 'Liquid'].map(name => m.state.nodes[name]);
    let resolutions = 0;
    const vend = m.vend.bind(m);
    m.vend = key => vend(key).then(() => { resolutions++; });
    f.choose('security'); m.advance(time);
    assert.equal(m.vending.busy, true);
    const renders = m.renderer.renders;
    assert.equal(f.event('webglcontextlost').defaultPrevented, true);
    f.assertUnlocked();
    assert.equal(m.state.running, false);
    await flush();
    assert.equal(resolutions, 1);
    assert.equal(f.root.dataset.view, 'section'); assert.equal(f.root.dataset.section, 'security');
    const held = m.state.heldDrink;
    assert(held); assert(original.every(node => !node.visible));
    assert.equal(held.parent, m.state.nodes.DrinkRig);
    m.advance(3); assert.equal(m.renderer.renders, renders, 'Lost context cannot perform GPU work or advance hidden animation');
    f.event('webglcontextrestored'); m.advance(.1);
    f.assertUnlocked();
    assert.equal(m.state.heldDrink, held, 'Restoring cannot duplicate or replace the delivered drink');
    assert.equal(resolutions, 1);

    f.back(); assert.equal(m.discard.active, true);
    // Cover both a drink still in the hand and a released/offscreen discard.
    m.advance(time < .1 ? .1 : time < 1 ? .5 : .9);
    f.event('webglcontextlost'); f.assertUnlocked();
    assert.equal(m.state.heldDrink, null); assert(original.every(node => node.visible));
    assert.equal(held.parent, null);
    f.event('webglcontextrestored'); m.advance(.1);
    assert.equal(m.state.heldDrink, null); assert(original.every(node => node.visible));
    assert.equal(m.state.nodes.DrinkRig.children.filter(node => node.name === 'DiscardedDefaultDrink').length, 0);
  });
}

test('Selections and Back while the context is already lost complete through the native controls', { timeout: 20000 }, async t => {
  const f = await fixture(t), m = f.mascot;
  f.event('webglcontextlost');
  const renders = m.renderer.renders;
  for (const key of ['projects', 'security', 'timeline']) {
    f.choose(key); await flush(); f.assertUnlocked();
    assert.equal(f.root.dataset.section, key);
    const held = m.state.heldDrink; assert(held);
    f.back(); f.assertUnlocked();
    assert.equal(f.root.dataset.view, 'home'); assert.equal(m.state.heldDrink, null);
    assert.equal(held.parent, null);
    assert(['Box', 'Straw', 'Liquid'].every(name => m.state.nodes[name].visible));
  }
  assert.equal(m.renderer.renders, renders);
  f.event('webglcontextrestored'); m.advance(.05);
  f.assertUnlocked(); assert.equal(m.state.heldDrink, null);
});

test('The actual idle hero skips all cabinet label projections after its first settled frame', async t => {
  const { mascot } = await fixture(t);
  mascot.freeze(); mascot.advance(.01);
  const project = mascot.vending.projectControls;
  let calls = 0, calculated = 0;
  mascot.vending.projectControls = () => { calls++; if (project()) calculated++; };
  mascot.advance(2, 60);
  assert.equal(calls, 120); assert.equal(calculated, 0);
  t.diagnostic('Actual hero: 120 calls, 120 skipped projections over 120 still frames');
});
