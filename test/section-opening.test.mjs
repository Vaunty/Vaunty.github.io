import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { BUBBLE_INDEX } from '../src/bubble.js';

// Section opening (measured 2026-11-20): a section opens inside the selection's
// promise callback, i.e. after the frame's own draw. Its resize reallocated the
// WebGL buffer (which clears it) without drawing, so the committed frame showed
// an empty stage until the browser produced the next frame (250 ms on a cold
// GPU). It also repainted the hidden compact bubble for the narrow column.
const require = createRequire(import.meta.url);
const DEFAULT_MASCOT = 'assets/mascot-rigged-arm-review.glb';
const LEGACY_BUST = 'assets/mascot.glb';
const flush = () => new Promise(resolve => setImmediate(resolve));
// SECTION_OPENING_HERO=<path to another hero.js> runs these tests against that
// source (e.g. a pre-fix checkpoint) to show that they detect the defect.
const heroEntry = process.env.SECTION_OPENING_HERO ? resolve(process.env.SECTION_OPENING_HERO) : fileURLToPath(new URL('../src/hero.js', import.meta.url));
let bundle;

async function openSection(f, key) {
  f.choose(key);
  for (let i = 0; i < 1500 && f.root.dataset.view !== 'section'; i++) { f.mascot.advance(1 / 60); await flush(); }
  assert.equal(f.root.dataset.view, 'section', 'The section opens');
}

for (const rigged of [true, false]) for (const width of [1440, 390]) {
  test(`A section opened between frames is drawn before its frame can be committed (${rigged ? 'full body' : 'legacy bust'}, ${width}px)`, { timeout: 30000 }, async t => {
    const f = await fixture(t, { rigged, width }), m = f.mascot;
    assert.equal(m.state.running, true);
    await openSection(f, 'projects');
    // No tick has run since the opening: only work done inside the opening
    // itself can have drawn the resized buffer.
    const ops = m.renderer.ops, last = ops.map(([kind]) => kind).lastIndexOf('setSize');
    assert(last >= 0, 'Opening the section reallocates the WebGL buffer for the section column');
    const [, w, h] = ops[last];
    assert.deepEqual([w, h], [f.section.width, f.section.height]);
    assert(ops.slice(last + 1).some(([kind, rw, rh]) => kind === 'render' && rw === w && rh === h),
      'The reallocated buffer is drawn in the same task, so the committed frame shows the frog instead of an empty stage');
    // The next frame draws normally and Back still returns a drawn home buffer.
    const renders = m.renderer.renders; m.advance(1 / 60); assert(m.renderer.renders > renders);
  });
}

for (const width of [1440, 390]) {
  test(`Back retains its pixels until the next frame reallocates and draws, even with delayed timers (${width}px)`, { timeout: 30000 }, async t => {
    const nativeTimeout = globalThis.setTimeout;
    t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => delay === 0 ? 0 : nativeTimeout(callback, delay, ...args));
    const f = await fixture(t, { rigged: true, width }), m = f.mascot;
    await openSection(f, 'projects');
    for (let i = 0; i < 900 && m.vending.busy; i++) m.advance(1 / 60);
    await flush(); f.assertUnlocked();
    // Several frames can be presented while a timer task is still delayed.
    for (let i = 0; i < 6; i++) { m.advance(1 / 60); await flush(); }
    const from = m.renderer.ops.length;
    f.back();
    const ops = m.renderer.ops.slice(from);
    assert(!ops.some(([kind]) => kind === 'setSize'), 'Back retains the already drawn buffer until its next draw');
    assert(!ops.some(([kind]) => kind === 'render'), 'No extra synchronous draw: the next frame draws before the browser commits');
    assert.equal(m.renderer.blank, false, 'There is never a blank backing store between the click and the next frame');
    m.advance(1 / 60);
    assert.deepEqual(m.renderer.ops.slice(from).filter(([kind]) => kind === 'setSize'), [['setSize', width, 635]], 'The next draw restores the home buffer size');
    assert.deepEqual(m.renderer.ops.at(-1), ['render', width, 635], 'The next frame draws the home buffer');
  });
}

for (const width of [1440, 390, 320]) {
  test(`A section keeps idle notes hidden and fits the native answer to its column (${width}px)`, { timeout: 30000 }, async t => {
    const f = await fixture(t, { rigged: true, width }), m = f.mascot;
    const note = document.querySelector('#guideNote');
    const answer = document.querySelector('#guideAnswer');
    const home = m.bubbleSurface.rect;
    await openSection(f, 'projects');
    assert.equal(note.hidden, true);
    assert.equal(m.state.nodes.MobileBubbleRig.visible, false);
    assert.equal(m.bubbleSurface.rect.host, note);
    for (let i = 0; i < 900 && m.vending.busy; i++) m.advance(1 / 60);
    await flush(); f.assertUnlocked();
    document.querySelector('#questionIdea').click(); await flush(); m.advance(.5);
    const shown = m.bubbleSurface.rect;
    assert.equal(shown.host, answer);
    assert.equal(shown.slotWidth, Math.round(.94 * f.section.width));
    assert(answer.classList.contains('model-bubble-ready'));
    assert(m.state.nodes.MobileBubbleRig.visible);
    assert(m.bubbleSurface.controls.includes(document.querySelector('#closeAnswer')));
    assert(answer.querySelector('.speech-body').textContent.length > 0);
    assert.equal(m.bubbleSurface.face.material.map, null);
    assert.equal(answer.style.transform, '');
    document.querySelector('#closeAnswer').click(); await flush(); m.advance(.2);
    assert.equal(note.hidden, true);
    assert.equal(m.state.nodes.MobileBubbleRig.visible, false);
    f.back(); f.finishBack(); await flush(); m.advance(.1);
    assert.equal(m.bubbleSurface.rect.host, note);
    assert.equal(m.bubbleSurface.rect.width, home.width);
    assert.equal(note.hidden, false);
  });
}

test('Adaptive DPR always leaves drawn pixels, including while changing the logical size', async t => {
  const f = await fixture(t, { width: 900, pixelRatio: 3 }), m = f.mascot;
  const initial = m.renderer.pixelRatio;
  assert.equal(initial, 2.75, 'The canvas starts at the ratio allowed by its pixel budget');
  m.advance(3, 60);
  m.advance(1, 1);
  m.advance(2, 60);
  assert.equal(m.renderer.pixelRatio, initial, 'One long hitch does not lower resolution');
  for (let i = 0; i < 125; i++) {
    m.advance(.04, 25);
    assert.equal(m.renderer.blank, false, `Frame ${i} must not expose a cleared canvas`);
  }
  assert(m.renderer.pixelRatio < initial, 'A sustained sub-50-fps run really adapted the pixel ratio');
  f.notifyResize(850, 620);
  assert.equal(m.renderer.blank, false, 'A pending resize keeps the last drawn frame');
  m.advance(1 / 60);
  assert.equal(m.renderer.size.x, 850);
  assert.equal(m.renderer.size.y, 620);
  for (let i = 0; i < m.renderer.ops.length; i++) {
    if (m.renderer.ops[i][0] !== 'setPixelRatio') continue;
    assert(m.renderer.ops.slice(i + 1).some(([kind]) => kind === 'render'), 'Every DPR reallocation is drawn');
  }
});

test('A short phone gives long answers page height while preserving the frog and cabinet sizes', async t => {
  const f = await fixture(t, { rigged: true, width: 320 });
  const m = f.mascot, stage = document.querySelector('.mascot-stage'), answer = document.querySelector('#guideAnswer');
  f.notifyResize(296, 247);
  const initialRect = stage.getBoundingClientRect.bind(stage);
  stage.getBoundingClientRect = () => {
    const rect = initialRect();
    return { ...rect, height: Math.max(rect.height, parseFloat(stage.style.getPropertyValue('--home-stage-min')) || 0) };
  };
  const subjectHeight = () => {
    const h = stage.getBoundingClientRect().height;
    const cabinet = m.vending.groundedCorners({ x: 1.85, z: -.15, scale: .95 });
    const ys = cabinet.map(point => point.project(m.camera).y * h / 2);
    return Math.max(...ys) - Math.min(...ys);
  };
  f.runFrame();
  assert.equal(stage.querySelector('.machine-focus').hidden, false);
  const idleHeight = stage.getBoundingClientRect().height, idleSubject = subjectHeight();
  Object.defineProperty(answer, 'offsetHeight', { get: () => 785 });
  document.querySelector('#questionIdea').click(); await flush(); f.runFrame();
  assert.equal(answer.hidden, false);
  assert.equal(m.bubbleSurface.rect.height, 785);
  assert(stage.getBoundingClientRect().height > idleHeight + 500);
  assert(Math.abs(subjectHeight() - idleSubject) < 2, `the cabinet keeps its height across the reply (${idleSubject.toFixed(2)} -> ${subjectHeight().toFixed(2)} px)`);
  assert.equal(answer.querySelector('.answer-scroll-cue'), null);
  document.querySelector('#closeAnswer').click(); await flush(); f.runFrame();
  assert.equal(stage.getBoundingClientRect().height, idleHeight);
});

test('A coarse-pointer tablet can enlarge the keys again after returning from a section', async t => {
  const f = await fixture(t, { width: 820, coarse: true });
  const focus = document.querySelector('.machine-focus');
  assert.equal(focus.hidden, false);
  focus.click(); f.mascot.advance(.6);
  assert.equal(focus.getAttribute('aria-pressed'), 'true');
  await openSection(f, 'projects');
  for (let i = 0; i < 900 && f.mascot.vending.busy; i++) f.mascot.advance(1 / 60);
  assert.equal(focus.hidden, true);
  f.back(); f.finishBack(); await flush(); f.mascot.advance(.2);
  assert.equal(focus.hidden, false);
  assert.equal(focus.getAttribute('aria-pressed'), 'false');
  focus.click(); f.mascot.advance(.6);
  assert.equal(focus.getAttribute('aria-pressed'), 'true');
});

test('ResizeObserver defers buffer clearing until drawing, while running or stopped', async t => {
  const f = await fixture(t, { rigged: true }), m = f.mascot;
  for (const stopped of [false, true]) {
    if (stopped) m.freeze();
    const width = stopped ? 410 : 820, height = stopped ? 530 : 610;
    f.notifyResize(width, height);
    assert.equal(m.renderer.blank, false, 'Observer delivery keeps existing pixels');
    f.runFrame();
    assert.equal(m.renderer.blank, false, 'The observer frame draws after allocating');
    assert.deepEqual(m.renderer.ops.at(-1), ['render', width, height]);
  }
});

test('Late font readiness leaves a hidden note alone until home', async t => {
  const f = await fixture(t, { rigged: true, deferredFonts: true }), m = f.mascot;
  await openSection(f, 'projects');
  const note = document.querySelector('#guideNote');
  const hiddenContent = note.querySelector('.speech-note-text h2');
  f.resolveFonts(); await flush(); m.advance(.1);
  assert.equal(note.querySelector('.speech-note-text h2'), hiddenContent);
  assert.equal(note.hidden, true);
  for (let i = 0; i < 900 && m.vending.busy; i++) m.advance(1 / 60);
  f.back(); f.finishBack(); await flush(); m.advance(.1);
  assert.equal(note.hidden, false);
  assert.equal(note.querySelector('.speech-note-text h2'), hiddenContent);
});

test('A missing bubble asset keeps the native speech bubble readable and current', async t => {
  t.mock.method(console, 'warn', () => {});
  const f = await fixture(t, { compactFailure: true }), m = f.mascot;
  const note = document.querySelector('#guideNote');
  assert.equal(note.hidden, false);
  assert.equal(note.classList.contains('model-bubble-ready'), false);
  const before = note.querySelector('h2').textContent;
  m.nextBubbleCard(); m.advance(.1);
  assert.notEqual(note.querySelector('h2').textContent, before);
  assert.equal(note.hidden, false);
});

test('Story buttons wrap in either direction while paused and keep separate home and tab positions', async t => {
  const { mascot } = await fixture(t, { rigged: true });
  const note = document.querySelector('#guideNote');
  const step = selector => {
    note.querySelector(selector).click();
    mascot.advance(.02);
    return note.querySelector('h2').textContent;
  };
  const previous = '[data-bubble-previous]', next = '[data-bubble-next]';
  step('[data-bubble-playback]');
  assert.equal(step(previous), BUBBLE_INDEX.about.at(-1).title);
  for (const card of BUBBLE_INDEX.about) assert.equal(step(next), card.title);
  assert.equal(step(next), BUBBLE_INDEX.about[0].title);
  const secondHome = step(next);
  mascot.showTabTopic('research');
  assert.equal(step(previous), BUBBLE_INDEX.tabs.research.at(-1).title);
  assert.equal(step(next), BUBBLE_INDEX.tabs.research[0].title);
  mascot.clearTabTopic();
  assert.equal(step(previous), BUBBLE_INDEX.about[0].title);
  assert.equal(step(next), secondHome);
});

test('Repeated context loss keeps the existing answer and restores the model around it', async t => {
  const f = await fixture(t, { rigged: true }), m = f.mascot;
  document.querySelector('#questionIdea').click(); await flush(); m.advance(.3);
  const answer = document.querySelector('#guideAnswer');
  const body = answer.querySelector('.speech-body');
  for (let i = 0; i < 3; i++) {
    f.event('webglcontextlost');
    assert.equal(answer.hidden, false);
    assert.equal(answer.classList.contains('model-bubble-ready'), false);
    assert.equal(answer.querySelector('.speech-body'), body);
    const draws = m.renderer.renders;
    m.advance(.1);
    assert.equal(m.renderer.renders, draws, 'No draw can use a lost context');
    f.event('webglcontextrestored'); m.advance(.1);
    assert(m.bubbleSurface.answerActive && m.state.nodes.MobileBubbleRig.visible);
    assert.equal(answer.querySelector('.speech-body'), body);
    assert(answer.classList.contains('model-bubble-ready'));
    assert.equal(m.bubbleSurface.face.material.map, null);
    assert.equal(m.renderer.blank, false);
  }
});

test('Returning home without an answer reuses the note and avoids repeated DOM projection', async t => {
  const f = await fixture(t, { rigged: true, width: 1440 }), m = f.mascot;
  m.advance(.25);
  const note = document.querySelector('#guideNote');
  const body = note.querySelector('.speech-body');
  const styleBefore = note.getAttribute('style');
  await openSection(f, 'timeline');
  for (let i = 0; i < 900 && m.vending.busy; i++) m.advance(1 / 60);
  await flush();
  f.back(); f.finishBack(); await flush(); f.assertUnlocked(); m.advance(.25);
  assert.equal(note.querySelector('.speech-body'), body);
  assert.equal(note.getAttribute('style'), styleBefore);
  assert(m.state.nodes.MobileBubbleRig.visible);
  const mutations = [];
  const observer = new window.MutationObserver(records => mutations.push(...records));
  observer.observe(note, { attributes: true, attributeFilter: ['style'] });
  m.advance(1);
  await flush();
  assert.equal(mutations.length, 0, 'Settled frames do not write overlay styles');
  observer.disconnect();
});

for (const rigged of [false, true]) {
  test(`Looking and sipping keep the story pointer rigid (${rigged ? 'full body' : 'legacy bust'})`, async t => {
    const { mascot: m } = await fixture(t, { rigged, width: 1440 });
    m.freeze();
    m.advance(.4);
    const frame = m.state.nodes.MobileBubbleFrame.geometry.attributes.position;
    const before = frame.version;
    m.look(4, 2); m.advance(1);
    m.sip('normal', 2);
    m.look(1436, 628); m.advance(2.2);
    assert.equal(m.bubbleSurface.rig.visible, true);
    assert.equal(frame.version, before, 'Gaze and sip never resculpt the pointer');
  });
}

for (const rigged of [true, false]) for (const width of [1440, 1024]) {
  test(`Idle notes and answers use the same desktop slot (${rigged ? 'full body' : 'legacy bust'}, ${width}px)`, { timeout: 30000 }, async t => {
    const f = await fixture(t, { rigged, width }), m = f.mascot;
    const slot = parseFloat(document.querySelector('.mascot-stage').style.getPropertyValue('--speech-width'));
    m.nextBubbleCard(); m.advance(.25);
    const note = m.bubbleSurface.rect;
    assert.equal(note.slotWidth, slot);
    document.querySelector('#questionIdea').click(); await flush(); m.advance(.25);
    const answer = m.bubbleSurface.rect;
    assert(m.bubbleSurface.answerActive);
    assert.equal(answer.slotWidth, slot);
    assert.equal(answer.width, note.width);
    assert.equal(answer.host.style.transform, '');
  });
}

// The hero fixture of hero-context.test.mjs, reduced to settled loads, with
// three additions: the stage reports a narrow section column while a section
// is open and the GPU stub records setSize/render order.
async function fixture(t, { rigged = true, width = 900, coarse = false, pixelRatio = 1, deferredFonts = false, compactFailure = false } = {}) {
  bundle ||= build({ entryPoints: [heroEntry],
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
          load(url, ready, _progress, failed) { globalThis.__heroGPU.loads.push({ url, ready, failed }); }
        }
      ` }));
    } }], external: ['three/addons/libs/meshopt_decoder.module.js'] });
  const modelUrl = rigged ? DEFAULT_MASCOT : LEGACY_BUST;
  const search = rigged ? '' : `?glb=${LEGACY_BUST}`;
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'), { url: `http://localhost:4173/${search}` });
  const win = dom.window, frames = new Map(), loads = [];
  let stageHeight = 635;
  const section = width <= 760 ? { width: 300, height: 210 } : { width: 263, height: 290 };
  const resizeObservers = [];
  let resolveFonts;
  if (deferredFonts) Object.defineProperty(win.document, 'fonts', { value: { ready: new Promise(resolve => { resolveFonts = resolve; }) } });
  Object.defineProperty(win, 'devicePixelRatio', { value: pixelRatio });
  let frameID = 0;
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
  win.matchMedia = query => ({ matches: query === '(pointer: coarse)' ? coarse : query.includes('max-width: 600px') ? width <= 600 : query.includes('max-width: 920px') ? width <= 920 : query.includes('max-width: 760px') ? width <= 760 : false, addEventListener() {}, removeEventListener() {} });
  win.requestAnimationFrame = request; win.cancelAnimationFrame = cancel;
  win.scrollBy = () => {}; win.scrollTo = () => {};
  win.HTMLElement.prototype.scrollIntoView = () => {};
  const hero = win.document.querySelector('#hero');
  win.HTMLElement.prototype.getBoundingClientRect = () => {
    const open = hero.dataset.view === 'section', w = open ? section.width : width, h = open ? section.height : stageHeight;
    return { left: 0, top: 0, right: w, bottom: h, width: w, height: h };
  };
  win.HTMLCanvasElement.prototype.getContext = () => new Proxy({ measureText: text => ({ width: String(text).length * 12 }) },
    { get(target, key) { return target[key] ?? (() => {}); } });
  for (const [key, value] of Object.entries({ window: win, document: win.document, location: win.location,
    matchMedia: win.matchMedia, requestAnimationFrame: request, cancelAnimationFrame: cancel,
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win),
    ResizeObserver: class { constructor(callback) { this.callback = callback; resizeObservers.push(this); } observe(target) { this.target = target; } disconnect() {} }, IntersectionObserver: class { observe() {} disconnect() {} },
    fetch: async () => ({ ok: false }) })) expose(key, value);
  class Renderer {
    constructor({ canvas }) { this.domElement = canvas; this.size = new THREE.Vector2(1, 1); this.pixelRatio = 1; this.blank = true; this.renders = 0; this.ops = []; this.capabilities = { getMaxAnisotropy: () => 1 }; this.debug = { checkShaderErrors: true }; }
    getSize(target) { return target.copy(this.size); }
    setDrawingBufferSize(w, h, ratio) {
      if (ratio !== this.pixelRatio) this.ops.push(['setPixelRatio', ratio]);
      this.pixelRatio = ratio;
      this.size.set(w, h);
      this.blank = true;
      this.ops.push(['setSize', w, h]);
    }
    setClearColor() {}
    render(scene, camera) { this.renders++; this.blank = false; this.ops.push(['render', this.size.x, this.size.y]); scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); }
  }
  expose('__heroGPU', { Renderer, loads });
  const stage = win.document.querySelector('.mascot-stage');
  Object.defineProperties(stage, { clientWidth: { get: () => width }, clientHeight: { get: () => stageHeight } });
  const dependency = name => name === 'three' ? THREE : name.endsWith('/meshopt_decoder.module.js') ? { MeshoptDecoder } : require(name);
  new Function('require', 'module', 'exports', (await bundle).outputFiles[0].text)(dependency, { exports: {} }, {});
  assert(loads.some(load => load.url === modelUrl), `${search ? 'Explicit legacy-bust' : 'Bare'} URL requested ${modelUrl}`);
  for (let i = 0; i < loads.length; i++) {
    const { url, ready, failed } = loads[i];
    if (compactFailure && url.includes('mobile-bubble')) { failed(new Error('compact asset unavailable')); continue; }
    const bytes = await readFile(new URL(`../${url}`, import.meta.url));
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(parser => { parser.loadTextureImage = async () => new THREE.Texture(); return { name: 'NoImageDecode' }; });
    ready(await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''));
  }
  const mascot = win.__mascot, root = win.document.querySelector('[data-mascot]');
  assert.equal(mascot.state.ready, true); assert.equal(mascot.vending.ready, true);
  assert.equal(Boolean(mascot.state.skeletal), rigged, `${modelUrl} selects the intended animation path`);
  assert.equal(stage.classList.contains('full-body'), rigged, `${modelUrl} selects the intended stage layout`);
  const assertUnlocked = () => {
    assert.equal(mascot.vending.busy, false);
    assert.equal(mascot.discard.active, false);
    assert([...win.document.querySelectorAll('.tab-btn')].every(button => !button.disabled));
  };
  return { mascot, root, frames, section, assertUnlocked, resolveFonts,
    notifyResize(w, h) {
      if (root.dataset.view === 'section') { section.width = w; section.height = h; }
      else { width = w; stageHeight = h; }
      for (const observer of resizeObservers) if (observer.target === stage) observer.callback([{ target: stage, contentRect: { width: w, height: h } }]);
    },
    runFrame() { const pending = [...frames.values()]; frames.clear(); for (const callback of pending) callback(performance.now()); },
    event(type) { mascot.renderer.domElement.dispatchEvent(new win.Event(type, { cancelable: true })); },
    choose: key => win.document.querySelector(`[data-tab="${key}"]`).click(),
    back: () => win.document.querySelector('[data-vending-back]').click(),
    finishBack(limit = rigged ? 2.9 : 1.3) {
      const remaining = mascot.discard.remaining;
      assert(remaining <= limit, `Back takes ${remaining}s of discard time (limit ${limit})`);
      mascot.advance(remaining + .2);
    } };
}
