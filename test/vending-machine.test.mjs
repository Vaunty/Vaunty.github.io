import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { createVendingMachine, DRINKS, VEND_DURATION, CABINET_POSE, panelHomography, fitCabinetInView, selectionMotion } from '../src/vending-machine.js';
import { createDrinkDiscard, DISCARD_DURATION } from '../src/drink-discard.js';

function fixture(t, { reduced = () => false, bank = null, viewport = { width: 800, height: 580 }, loadError = false } = {}) {
  const keys = bank ? Object.keys(DRINKS) : ['timeline', 'projects'];
  const labels = { timeline: 'Timeline', projects: 'Projects', research: 'Research', security: 'Security',
    experience: 'Leadership', industry: 'Industry resume', research_resume: 'Research resume', activity: 'Off duty' };
  const dom = new JSDOM(`<div class="stage"></div><nav class="tabs">${keys.map(key => `<button class="tab-btn" data-tab="${key}">${labels[key]}</button>`).join('')}</nav>`);
  const previousDocument = globalThis.document;
  globalThis.document = dom.window.document;
  t.after(() => {
    dom.window.close();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const model = new THREE.Group(), rig = new THREE.Group(); rig.name = 'VendingMachine'; model.add(rig);
  const compact = bank === 'compact';
  const shell = new THREE.Mesh(new THREE.BoxGeometry(compact ? 3.16 : 3, 5.6, compact ? 3 : 1.795));
  shell.position.z = compact ? -.26 : .3325; rig.add(shell);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(bank ? compact ? 1.20 : 1.02 : 2, bank ? compact ? 1.52 : 3.92 : 2, .024));
  panel.name = 'ScreenPanel';
  if (bank) panel.position.set(compact ? .75 : .85, compact ? -.25 : .06, compact ? .788 : .734);
  rig.add(panel);
  const drink = new THREE.Group(); drink.name = 'DispensedDrink'; drink.position.set(0, -2, 1); rig.add(drink);
  const library = new THREE.Group(); library.name = 'DrinkLibrary'; rig.add(library);
  for (const [index, key] of keys.entries()) {
    const button = new THREE.Mesh(new THREE.BoxGeometry(bank ? compact ? .54 : .98 : .3, bank ? compact ? .32 : .43 : .3, bank ? .1875 : .1));
    button.name = `Selection_${key}`; button.scale.z = .8; rig.add(button);
    if (bank) button.position.set(compact ? .75 + (index % 2 ? .30 : -.30) : .85,
      compact ? -.25 + .57 - Math.floor(index / 2) * .38 : 1.775 - index * .49, .7645);
    const template = new THREE.Group(); template.name = `Drink_${key}`; template.userData.drink = { key };
    template.add(new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, .6, 12))); library.add(template);
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, viewport.width / viewport.height, .1, 100);
  camera.position.z = 10; camera.updateMatrixWorld(true);
  const stage = document.querySelector('.stage');
  const originalButtons = [...document.querySelectorAll('.tab-btn')];
  Object.defineProperties(stage, { clientWidth: { get: () => viewport.width }, clientHeight: { get: () => viewport.height } });
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: viewport.width, height: viewport.height });
  let ready = 0;
  if (loadError) t.mock.method(console, 'warn', () => {});
  const vending = createVendingMachine({
    scene, camera, stage, reduced,
    loader: { load(_url, onLoad, _progress, onError) {
      if (loadError) onError(new Error('model unavailable'));
      else onLoad({ scene: model });
    } },
    onReady() { ready++; },
  });
  assert.equal(ready, loadError ? 0 : 1);
  const calls = { reach: [], receive: [], celebrate: [] };
  const callbacks = {
    reduced: false,
    getHandPose: () => ({ p: new THREE.Vector3(-1, .5, 1), q: new THREE.Quaternion(), s: new THREE.Vector3(.7, .7, .7) }),
    reach: (amount, target) => calls.reach.push({ amount, target }),
    receive: (delivered, profile) => calls.receive.push({ key: delivered.children[0].userData.drink.key, profile }),
    celebrate: progress => calls.celebrate.push(progress),
  };
  const controls = document.querySelector('nav.tabs');
  const assertComplete = () => {
    assert.equal(vending.busy, false);
    assert.equal(controls.hasAttribute('aria-busy'), false);
    assert.equal(controls.style.opacity, '');
    assert([...controls.querySelectorAll('button')].every(button => !button.disabled));
    assert.equal(vending.nodes.Selection_projects.scale.z, .8, 'Restore the authored button depth');
    assert.equal(vending.nodes.Selection_projects.position.z, 0, 'Restore the authored button position');
    assert.equal(drink.visible, false, 'The flying/dispenser copy must not remain visible');
    assert.deepEqual(calls.reach.at(-1), { amount: 0, target: null });
  };
  return { vending, callbacks, calls, controls, assertComplete, stage, camera, scene, viewport, originalButtons, win: dom.window };
}

for (const settleAt of [null, .15, .65, 1.3, 3.0]) {
  test(`The discard precedes every press and delivery, with settlement at ${settleAt ?? 'normal completion'}`, async t => {
    const { vending, callbacks, calls, controls, camera, scene, assertComplete } = fixture(t);
    const rig = new THREE.Group(); scene.add(rig);
    const nodes = { DrinkRig: rig };
    for (const name of ['Box', 'Straw', 'Liquid']) {
      nodes[name] = new THREE.Mesh(new THREE.BoxGeometry(.2, .5, .2)); rig.add(nodes[name]);
    }
    const state = { nodes, heldDrink: null, drinkProfile: null };
    let restores = 0, deliveries = 0;
    const discard = createDrinkDiscard({ scene, camera, state, onRestored() { restores++; } });
    discard.begin(false);
    const selection = vending.select('projects', { ...callbacks,
      preparation: { duration: discard.remaining, update: dt => discard.update(dt), finish: () => discard.finish() },
      reach(amount, target) {
        assert.equal(discard.active, false, 'A button cannot be pressed during disposal');
        assert.equal(nodes.Box.visible, false, 'No old/default drink can survive into the press');
        callbacks.reach(amount, target);
      },
      receive(drink, profile) {
        assert.equal(discard.active, false);
        assert.equal(nodes.Box.visible || nodes.Straw.visible || nodes.Liquid.visible, false);
        deliveries++; callbacks.receive(drink, profile);
      },
    });
    assert.equal(vending.busy, true, 'The preselection discard is part of the busy interval');
    assert([...controls.querySelectorAll('button')].every(button => button.disabled));
    assert.equal(vending.select('timeline', callbacks), null, 'A repeated click cannot start a second throw or delivery');
    if (settleAt === null) {
      vending.update(DISCARD_DURATION / 2);
      assert.equal(calls.reach.length, 0); assert.equal(deliveries, 0);
      assert.equal(vending.nodes.DispensedDrink.visible, false);
      vending.update(DISCARD_DURATION / 2 + .8);
      assert(calls.reach.at(-1).amount > .99);
      assert.equal(deliveries, 0);
      vending.update(4);
    } else {
      vending.update(settleAt);
      vending.settle();
    }
    await selection;
    assertComplete();
    assert.equal(deliveries, 1); assert.equal(restores, 0);
    assert.equal(nodes.Box.parent, rig, 'The original carton remains available for Back');
    assert.equal(rig.children.length, 3, 'The outgoing clone is removed, not retained as a hidden leak');
  });
}

for (const phase of [
  { name: 'during the button press, before flight', time: .8, deliveries: 0 },
  { name: 'during the drink flight', time: 1.5, deliveries: 0 },
  { name: 'after the handoff, before completion', time: 1.92, deliveries: 1 },
]) {
  test(`Reduced-motion settlement completes exactly once ${phase.name}`, { timeout: 2000 }, async t => {
    const { vending, callbacks, calls, controls, assertComplete } = fixture(t);
    assert.equal(vending.settle(), false, 'Idle settlement is harmless');
    let resolutions = 0;
    const selection = vending.select('projects', callbacks).then(() => { resolutions++; });
    assert.equal(vending.busy, true);
    assert([...controls.querySelectorAll('button')].every(button => button.disabled));
    vending.update(phase.time);
    assert.equal(calls.receive.length, phase.deliveries);
    if (phase.time < .9) {
      assert(vending.nodes.Selection_projects.position.z < 0, 'The key moves axially');
      assert.equal(vending.nodes.Selection_projects.scale.z, .8, 'Pressing must not squash the key');
    }

    assert.equal(vending.settle(), true);
    assertComplete();
    assert.equal(vending.progress, 1);
    assert.deepEqual(calls.receive, [{ key: 'projects', profile: DRINKS.projects }]);
    await selection;
    assert.equal(resolutions, 1);
    const reachCount = calls.reach.length, celebrationCount = calls.celebrate.length;
    assert.equal(vending.settle(), false);
    vending.update(20);
    await Promise.resolve();
    assert.equal(calls.receive.length, 1);
    assert.equal(calls.reach.length, reachCount);
    assert.equal(calls.celebrate.length, celebrationCount);
    assert.equal(resolutions, 1);
  });
}

test('Reduced-motion selection finishes immediately and permits a subsequent selection', { timeout: 2000 }, async t => {
  const { vending, callbacks, calls, assertComplete } = fixture(t);
  const first = vending.select('projects', { ...callbacks, reduced: true });
  assertComplete();
  await first;
  assert.deepEqual(calls.receive.map(call => call.key), ['projects']);
  assert.equal(calls.celebrate.length, 0);
  assert.equal(vending.settle(), false);

  const second = vending.select('timeline', callbacks);
  assert.equal(vending.busy, true);
  assert.equal(vending.settle(), true);
  await second;
  assert.deepEqual(calls.receive.map(call => call.key), ['projects', 'timeline']);
  assert.equal(vending.nodes.Selection_timeline.scale.z, .8);
  assertComplete();
});

test('Normal animation and settlement share one handoff without duplicate delivery', { timeout: 2000 }, async t => {
  const { vending, callbacks, calls, assertComplete } = fixture(t);
  const selection = vending.select('projects', callbacks);
  vending.update(VEND_DURATION);
  await selection;
  assertComplete();
  assert.equal(calls.receive.length, 1);
  assert.equal(calls.celebrate.length, 0, 'Information is ready at delivery, without blocking on a sip');
  assert.equal(vending.settle(), false);
  assert.equal(calls.receive.length, 1);
});

test('The dispenser opens and equips only the served bottle clone, preserving capped stock', async t => {
  const { vending, callbacks } = fixture(t);
  const template = vending.nodes.Drink_projects;
  const body = template.children[0]; body.name = 'Drink_projects_Body';
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, .06, 8)); cap.name = 'Drink_projects_Cap';
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, .4, 8)); straw.name = 'Drink_projects_Straw'; straw.visible = false;
  template.add(cap, straw);
  Object.assign(template.userData.drink, { kind: 'bottle', bodyNode: body.name, capNode: cap.name,
    sipStyle: 'straw', strawNode: straw.name, strawTip: [.03, .55, 0], strawNormal: [0, 1, 0] });
  const selection = vending.select('projects', callbacks);
  const served = vending.nodes.DispensedDrink.children[0];
  assert.equal(served.getObjectByName(cap.name), undefined);
  assert.equal(served.getObjectByName(straw.name).visible, true);
  assert(served.getObjectByName(body.name));
  assert.equal(template.getObjectByName(cap.name), cap, 'Stock keeps its physical cap');
  assert.equal(straw.visible, false, 'Stock does not gain a floating held-only straw');
  assert.equal(served.getObjectByName(body.name).geometry, body.geometry, 'Serving does not duplicate or mutate geometry');
  vending.settle(); await selection;
});

test('HTML panel homography matches the tilted 3D panel at corners and every button center', () => {
  const camera = new THREE.PerspectiveCamera(32, 1.4, .1, 100);
  camera.position.set(2, 1, 10); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
  const panel = new THREE.Object3D();
  panel.position.set(-1.3, .1, 0);
  panel.quaternion.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.06, -.32, 0, 'YXZ')));
  panel.updateMatrixWorld(true);
  const viewport = { width: 980, height: 700 }, css = { width: 310, height: 380 };
  const project = (u, v) => {
    const point = panel.localToWorld(new THREE.Vector3((u - .5) * 2.54, (.5 - v) * 3, .746)).project(camera);
    return new THREE.Vector2((point.x + 1) * viewport.width / 2, (1 - point.y) * viewport.height / 2);
  };
  const quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => project(u, v));
  const values = panelHomography(quad, css.width, css.height);
  assert(values && values.every(Number.isFinite));
  assert(Math.abs(values[3]) + Math.abs(values[7]) > 1e-6, 'A real perspective panel requires projective, not bounding-box, mapping');
  const matrix = new THREE.Matrix4().fromArray(values);
  for (const u of [0, .25, .5, .75, 1]) for (const v of [0, .125, .375, .625, .875, 1]) {
    const actual = new THREE.Vector4(u * css.width, v * css.height, 0, 1).applyMatrix4(matrix);
    const expected = project(u, v);
    assert(Math.hypot(actual.x / actual.w - expected.x, actual.y / actual.w - expected.y) < 1e-7, `Visible label/hit area agrees with the 3D plane at ${u},${v}`);
  }
  assert.equal(panelHomography(quad, 0, css.height), null);
});

test('Still cabinets skip projection work while actual transforms and presentation changes invalidate it', async t => {
  const { vending, camera, controls, viewport, callbacks, stage, win } = fixture(t, { bank: 'compact' });
  const rect = { x0: .035, x1: .48, y0: .025, y1: .95 };
  assert.equal(vending.projectControls(), false, 'Readiness without layout is not a valid cached projection');
  vending.layout(rect, 10);
  const originalProject = THREE.Vector3.prototype.project;
  let projections = 0, skipped = 0;
  t.mock.method(THREE.Vector3.prototype, 'project', function (camera) { projections++; return originalProject.call(this, camera); });
  const initialTransform = controls.style.transform;
  for (let frame = 0; frame < 120; frame++) {
    vending.update(1 / 60);
    if (!vending.projectControls()) skipped++;
  }
  assert.equal(skipped, 120); assert.equal(projections, 0);
  assert.equal(controls.style.transform, initialTransform);
  t.diagnostic('120/120 still frames skipped: 0 corner projections instead of 480');
  const changed = mutate => {
    const before = projections;
    mutate();
    assert.equal(vending.projectControls(), true);
    assert.equal(projections - before, 4, 'A changed presentation projects exactly four physical corners');
    assert.equal(vending.projectControls(), false, 'The resulting projection is cached immediately');
  };
  changed(() => { camera.position.x += .2; }); // No caller updateMatrixWorld required.
  changed(() => { camera.zoom = 1.1; camera.updateProjectionMatrix(); });
  changed(() => { camera.projectionMatrix.elements[8] += .04; });
  changed(() => { vending.nodes.VendingMachine.rotation.y += .15; });
  changed(() => { vending.nodes.VendingMachine.parent.position.x += .1; });
  const cameraParent = new THREE.Group(); cameraParent.add(camera);
  changed(() => { cameraParent.position.y = .1; });

  let before = projections;
  vending.setVisible(false); assert.equal(vending.projectControls(), false);
  assert.equal(projections, before);
  vending.setVisible(true); assert.equal(vending.projectControls(), true);
  assert.equal(projections - before, 4, 'Showing the same cached geometry still restores its presentation');
  before = projections;
  viewport.width = 390; viewport.height = 727;
  camera.aspect = viewport.width / viewport.height; camera.updateProjectionMatrix();
  vending.layout(rect, 10);
  assert(projections > before, 'Layout invalidates dimensions and CSS size');
  assert.equal(vending.projectControls(), false);

  const selected = vending.select('projects', callbacks);
  camera.position.x += .05;
  assert.equal(vending.projectControls(), false, 'Busy controls do not project an invisible moving camera');
  vending.settle(); await selected;
  before = projections;
  assert.equal(vending.projectControls(), true);
  assert.equal(projections - before, 4, 'Settlement invalidates the paused controls');

  const rig = vending.nodes.VendingMachine;
  rig.rotation.y = Math.PI;
  assert.equal(vending.projectControls(), true);
  assert.equal(controls.style.visibility, 'hidden');
  before = projections;
  for (let i = 0; i < 120; i++) assert.equal(vending.projectControls(), false);
  assert.equal(projections, before, 'A back-facing static panel also remains cached');
  vending.resetOrientation();
  assert.equal(controls.style.visibility, '');
  assert(projections > before, 'Reset restores the physical labels without waiting for a frame');
  assert.equal(vending.projectControls(), false);

  const move = new win.MouseEvent('pointermove', { clientX: viewport.width - 5, clientY: 5 });
  Object.defineProperty(move, 'pointerType', { value: 'mouse' }); stage.dispatchEvent(move);
  before = projections;
  for (let i = 0; i < 12; i++) { vending.update(1 / 60); vending.projectControls(); }
  assert.equal(projections - before, 12 * 4, 'Every moving parallax frame gets one fresh projection');
});

for (const bank of ['legacy', 'compact']) {
  test(`${bank} bank labels and hit regions follow all eight physical key faces through rotation and mobile layout`, t => {
    const { vending, controls, camera, stage, viewport, win } = fixture(t, { bank });
    camera.updateMatrixWorld(true);
    const buttons = [...controls.querySelectorAll('button')];
    assert.equal(controls.dataset.columns, bank === 'compact' ? '2' : '1');
    assert.equal(controls.dataset.rows, bank === 'compact' ? '4' : '8');
    const value = (element, name) => parseFloat(element.style.getPropertyValue(`--key-${name}`)) / 100;
    const rects = buttons.map(button => ({ left: value(button, 'left'), top: value(button, 'top'),
      width: value(button, 'width'), height: value(button, 'height') }));
    for (const [index, a] of rects.entries()) {
      assert(Object.values(a).every(Number.isFinite));
      assert(a.left >= 0 && a.top >= 0 && a.left + a.width <= 1 && a.top + a.height <= 1);
      for (const b of rects.slice(index + 1)) {
        assert(a.left + a.width <= b.left || b.left + b.width <= a.left ||
          a.top + a.height <= b.top || b.top + b.height <= a.top, 'Key hit regions do not overlap');
      }
    }
    const verifyFaces = surface => {
      const matrix = new THREE.Matrix4().fromArray(surface.style.transform.slice(9, -1).split(',').map(Number));
      const width = parseFloat(surface.style.width), height = parseFloat(surface.style.height);
      const boxPoint = new THREE.Vector3();
      for (const [index, key] of Object.keys(DRINKS).entries()) {
        const button = vending.nodes[`Selection_${key}`], box = button.geometry.boundingBox;
        for (const [u, v] of [[0, 0], [1, 0], [.5, .5], [1, 1], [0, 1]]) {
          boxPoint.set(THREE.MathUtils.lerp(box.min.x, box.max.x, u),
            THREE.MathUtils.lerp(box.max.y, box.min.y, v), box.max.z);
          const expected = button.localToWorld(boxPoint.clone()).project(camera);
          const a = rects[index];
          const actual = new THREE.Vector4((a.left + u * a.width) * width, (a.top + v * a.height) * height, 0, 1).applyMatrix4(matrix);
          assert(Math.hypot(actual.x / actual.w - (expected.x + 1) * stage.clientWidth / 2,
            actual.y / actual.w - (1 - expected.y) * stage.clientHeight / 2) < .0001,
          `${key}: HTML corner or center follows its real physical face`);
        }
      }
    };
    vending.layout({ x0: .035, x1: .48, y0: .025, y1: .95 }, 10);
    verifyFaces(controls);
    const rig = vending.nodes.VendingMachine;
    rig.rotation.set(.23, -.65, .07); rig.updateMatrixWorld(true); vending.projectControls();
    verifyFaces(controls);
    rig.rotation.y = Math.PI; rig.updateMatrixWorld(true); vending.projectControls();
    assert.equal(controls.style.visibility, 'hidden', 'Back-facing overlay is hidden');
    win.innerWidth = 320; viewport.width = 320; viewport.height = 605;
    camera.aspect = viewport.width / viewport.height; camera.updateProjectionMatrix();
    vending.layout({ x0: .005, x1: .66, y0: .25, y1: .95 }, 10);
    // A manual geometry rotation is intentionally reset by a fresh layout.
    vending.resetOrientation();
    assert.equal(controls.parentElement, stage);
    assert.equal(stage.querySelector('.vending-key-numbers'), null);
    verifyFaces(controls);
    assert(buttons.every(button => !button.style.left && !button.style.width && !button.style.position),
      'Each original button uses the same physical-face CSS variables at phone size');
    assert.deepEqual([...controls.querySelectorAll('button')], buttons, 'Phone layout preserves native keyboard targets and handlers');
  });
}

test('Compact keys stay on the machine through drag, vend and Back, with no detached grid', async t => {
  const { vending, controls, stage, camera, win, callbacks } = fixture(t, {
    bank: 'compact', viewport: { width: 1120, height: 622 },
  });
  win.innerWidth = 1440;
  const rect = { x0: .035, x1: .48, y0: .025, y1: .95 };
  vending.layout(rect, 10);
  assert.equal(controls.parentElement, stage);
  assert.match(controls.style.transform, /^matrix3d\(/);
  assert.equal(stage.ownerDocument.querySelector('.vending-menu, .vending-key-numbers'), null);
  const key = vending.nodes.Selection_timeline, box = key.geometry.boundingBox;
  const project = (x, y) => {
    const p = key.localToWorld(new THREE.Vector3(x, y, box.max.z)).project(camera);
    return new THREE.Vector2((p.x + 1) * stage.clientWidth / 2, (1 - p.y) * stage.clientHeight / 2);
  };
  const width = project(box.min.x, box.max.y).distanceTo(project(box.max.x, box.max.y));
  const height = project(box.min.x, box.max.y).distanceTo(project(box.min.x, box.min.y));
  assert(width > 30 && width < 60 && height > 20 && height < 40,
    `Fixture reproduces the small desktop physical faces, measured ${width.toFixed(1)}x${height.toFixed(1)}px`);
  const buttons = [...controls.querySelectorAll('button')], rig = vending.nodes.VendingMachine;
  const base = rig.quaternion.clone();
  const p = rig.localToWorld(new THREE.Vector3()).project(camera);
  const x = (p.x + 1) * stage.clientWidth / 2, y = (1 - p.y) * stage.clientHeight / 2;
  const pointer = (type, clientX, clientY, target) => {
    const event = new win.MouseEvent(type, { bubbles: true, clientX, clientY, button: 0 });
    Object.defineProperties(event, { pointerId: { value: 4 }, pointerType: { value: 'touch' } });
    target.dispatchEvent(event);
  };
  pointer('pointerdown', x, y, stage);
  pointer('pointermove', x + 140, y + 80, stage.ownerDocument); vending.update(.15);
  pointer('pointerup', x + 140, y + 80, stage.ownerDocument); vending.update(.2);
  assert(rig.quaternion.angleTo(base) > .1, 'The physical object remains draggable');
  vending.layout(rect, 10);
  assert.equal(controls.parentElement, stage, 'Layout while rotated does not detach selections');
  const selection = vending.select('projects', callbacks);
  assert.equal(controls.style.opacity, '0');
  assert(buttons.every(button => button.disabled));
  vending.update(.9);
  assert.equal(controls.parentElement, stage);
  vending.settle(); await selection;
  assert(buttons.every(button => !button.disabled));
  assert.equal(controls.style.opacity, '');
  vending.setVisible(false);
  assert(controls.hidden);
  vending.resetOrientation(); vending.setVisible(true); vending.projectControls();
  assert.equal(controls.hidden, false);
  assert.equal(controls.style.visibility, '');
  assert.equal(controls.parentElement, stage);
  assert.deepEqual([...controls.querySelectorAll('button')], buttons);
});

test('Tiny and coarse-pointer layouts keep the same on-machine keyboard controls and update their projection', t => {
  const { vending, controls, stage, camera, viewport, win } = fixture(t, {
    bank: 'compact', viewport: { width: 1440, height: 900 },
  });
  win.innerWidth = 1800;
  const rect = { x0: .035, x1: .48, y0: .025, y1: .95 };
  vending.layout(rect, 10);
  assert.equal(controls.parentElement, stage);
  const button = controls.querySelector('[data-tab="projects"]');
  let clicks = 0; button.addEventListener('click', () => { clicks++; });
  button.focus();
  const rig = vending.nodes.VendingMachine;
  rig.rotation.y = Math.PI; rig.updateMatrixWorld(true); vending.projectControls();
  assert.equal(controls.style.visibility, 'hidden');
  const resize = (width, height, browserWidth = width) => {
    viewport.width = width; viewport.height = height; win.innerWidth = browserWidth;
    camera.aspect = width / height; camera.updateProjectionMatrix(); vending.layout(rect, 10);
  };
  for (const [width, height] of [[1120, 622], [320, 605], [390, 727], [1440, 900]]) {
    resize(width, height);
    assert.equal(controls.parentElement, stage);
    assert.equal(stage.ownerDocument.activeElement, button, 'Resize leaves the original focused element in place');
    assert.equal(controls.style.visibility, '');
    assert.match(controls.style.transform, /^matrix3d\(/);
    assert.equal(stage.ownerDocument.querySelectorAll('nav.tabs').length, 1);
    assert.equal(stage.ownerDocument.querySelector('.vending-menu, .vending-key-numbers'), null);
    const transform = new THREE.Matrix4().fromArray(controls.style.transform.slice(9, -1).split(',').map(Number));
    const u = parseFloat(button.style.getPropertyValue('--key-left')) + parseFloat(button.style.getPropertyValue('--key-width')) / 2;
    const v = parseFloat(button.style.getPropertyValue('--key-top')) + parseFloat(button.style.getPropertyValue('--key-height')) / 2;
    const actual = new THREE.Vector4(u / 100 * parseFloat(controls.style.width), v / 100 * parseFloat(controls.style.height), 0, 1).applyMatrix4(transform);
    const expected = vending.contact('projects').point.project(camera);
    assert(Math.hypot(actual.x / actual.w - (expected.x + 1) * width / 2,
      actual.y / actual.w - (1 - expected.y) * height / 2) < .0001, 'Resize maintains exact physical key alignment');
  }
  button.dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 0 }));
  assert.equal(clicks, 1, 'Keyboard activation still reaches the original handler');
  win.matchMedia = () => ({ matches: true });
  vending.layout(rect, 10);
  assert.equal(controls.parentElement, stage, 'Coarse pointers use the same physical selections');
  assert.equal(stage.ownerDocument.activeElement, button);
});

test('The full cabinet depth and every parallax extreme fit inside desktop and phone rectangles', () => {
  const bounds = new THREE.Box3(new THREE.Vector3(-1.5, -2.8, -.565), new THREE.Vector3(1.5, 2.8, 1.23));
  const center = bounds.getCenter(new THREE.Vector3());
  for (const setup of [
    { aspect: 1.65, rect: { x0: .035, x1: .48, y0: .025, y1: .95 } },
    { aspect: .64, rect: { x0: .005, x1: .66, y0: .25, y1: .95, alignY: 'top' } },
  ]) {
    const camera = new THREE.PerspectiveCamera(32, setup.aspect, .1, 100);
    camera.position.set(2, 3, 12); camera.lookAt(.4, -.2, 0); camera.updateMatrixWorld(true);
    const fitted = fitCabinetInView(bounds, setup.rect, camera, 10);
    const worldAnchor = fitted.anchor.clone().applyQuaternion(camera.quaternion).add(camera.position);
    assert(fitted.scale > 0);
    for (const yaw of [-CABINET_POSE.yawRange, 0, CABINET_POSE.yawRange]) for (const pitch of [-CABINET_POSE.pitchRange, 0, CABINET_POSE.pitchRange]) {
      const rotation = camera.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(CABINET_POSE.pitch + pitch, CABINET_POSE.yaw + yaw, 0, 'YXZ')));
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
        const p = new THREE.Vector3(x, y, z).sub(center).multiplyScalar(fitted.scale).applyQuaternion(rotation).add(worldAnchor).project(camera);
        const screenX = (p.x + 1) / 2, screenY = (1 - p.y) / 2;
        assert(screenX >= setup.rect.x0 - 1e-8 && screenX <= setup.rect.x1 + 1e-8, 'Cabinet side/depth stays within available width');
        assert(screenY >= setup.rect.y0 - 1e-8 && screenY <= setup.rect.y1 + 1e-8, 'Cabinet top/base stay within available height');
      }
    }
  }
});

test('Cabinet parallax is damped, bounded, nonaccumulating, and neutral during vend or reduced motion', t => {
  let reduced = false;
  const { vending, callbacks, controls, stage, win } = fixture(t, { reduced: () => reduced });
  vending.layout({ x0: .035, x1: .48, y0: .025, y1: .95 }, 10);
  const rig = vending.nodes.VendingMachine, baseline = rig.quaternion.clone();
  const authoredPose = new THREE.Quaternion().setFromEuler(new THREE.Euler(.08, -.40, 0, 'YXZ'));
  assert(rig.quaternion.angleTo(authoredPose) < 1e-7, 'The cabinet starts at the persistent three-quarter pose');
  vending.layout({ x0: .005, x1: .66, y0: .25, y1: .95, alignY: 'top' }, 10);
  assert(rig.quaternion.angleTo(baseline) < 1e-7, 'Resizing/layout preserves the three-quarter baseline');
  assert.match(controls.style.transform, /^matrix3d\(/);
  assert.equal(controls.style.transformOrigin, '0 0');
  assert.equal(vending.nodes.VendingContactShadow.material.depthWrite, false);
  const move = pointerType => {
    const event = new win.MouseEvent('pointermove', { clientX: 790, clientY: 10 });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    stage.dispatchEvent(event);
  };
  move('mouse'); vending.update(.05);
  const earlyAngle = rig.quaternion.angleTo(baseline);
  assert(earlyAngle > 0 && earlyAngle < .02, 'The heavy cabinet eases toward the pointer');
  vending.update(3);
  const target = rig.quaternion.clone(), targetAngle = target.angleTo(baseline);
  assert(targetAngle > earlyAngle && targetAngle < .06);
  for (let i = 0; i < 10; i++) vending.update(1);
  assert(rig.quaternion.angleTo(target) < .00002, 'Idle updates do not add rotations cumulatively');

  stage.dispatchEvent(new win.Event('pointerleave')); vending.update(3);
  assert(rig.quaternion.angleTo(baseline) < .00002);
  move('mouse'); vending.update(3);
  vending.select('projects', callbacks); vending.update(.2);
  assert(rig.quaternion.angleTo(baseline) < targetAngle, 'Selection recenters instead of tracking during the reach');
  vending.settle();
  reduced = true; vending.update(.01);
  assert(rig.quaternion.angleTo(baseline) < 1e-7);
  reduced = false; move('touch'); vending.update(2);
  assert(rig.quaternion.angleTo(baseline) < 1e-7);
  move('mouse'); vending.update(2); win.dispatchEvent(new win.Event('blur')); vending.update(3);
  assert(rig.quaternion.angleTo(baseline) < .00002);
  vending.setVisible(false); move('mouse'); vending.update(2);
  assert.equal(controls.hidden, true);
  assert(rig.quaternion.angleTo(baseline) < .00002);
});

test('On-machine labels stay concise while the same original buttons retain full accessible names', t => {
  const { controls, stage, originalButtons } = fixture(t, { bank: 'compact' });
  assert.deepEqual([...controls.querySelectorAll('button')], originalButtons);
  assert.deepEqual(originalButtons.map(button => button.querySelector('.vending-key-label').textContent),
    ['Timeline', 'Projects', 'Research', 'Security', 'Roles', 'Off duty', 'Research\nCV', 'Industry\nCV']);
  for (const button of originalButtons) {
    assert.equal(button.children.length, 1);
    assert.match(button.getAttribute('aria-label'), new RegExp(DRINKS[button.dataset.tab].name));
    assert.equal(button.title, button.getAttribute('aria-label'));
    assert.equal(button.querySelector('button, a, input, [tabindex]'), null, 'Label spans add no duplicate interactive target');
  }
  assert.equal(controls.querySelector('[data-tab="experience"]').getAttribute('aria-label'), 'Leadership — Fanta');
  assert.equal(controls.querySelector('[data-tab="industry"]').getAttribute('aria-label'), 'Industry resume — Coca-Cola');
  assert.equal(controls.parentElement, stage);
});

test('A failed model load leaves the original HTML navigation and keyboard actions intact', t => {
  const { vending, controls, stage, originalButtons, win } = fixture(t, { bank: 'compact', loadError: true });
  assert.equal(vending.ready, false);
  vending.layout({ x0: .005, x1: .92, y0: .25, y1: .95 }, 10);
  assert.equal(controls.previousElementSibling, stage);
  assert.equal(controls.className, 'tabs');
  assert.deepEqual([...controls.querySelectorAll('button')], originalButtons);
  assert.deepEqual(originalButtons.map(button => button.textContent),
    ['Timeline', 'Projects', 'Research', 'Security', 'Leadership', 'Off duty', 'Research resume', 'Industry resume']);
  assert(originalButtons.every(button => !button.children.length && !button.disabled && !button.hasAttribute('aria-label')));
  assert.equal(controls.style.transform, '');
  let clicked = 0; originalButtons[0].addEventListener('click', () => { clicked++; });
  originalButtons[0].focus(); originalButtons[0].dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 0 }));
  assert.equal(clicked, 1); assert.equal(stage.ownerDocument.activeElement, originalButtons[0]);
});

test('Tapping a multi-material physical key resolves its owning selection and ignores busy or hidden cabinets', t => {
  const { vending, camera, stage, callbacks } = fixture(t);
  const button = vending.nodes.Selection_projects;
  vending.nodes.Selection_timeline.position.x = -1;
  button.position.set(.6, 0, 1.3);
  const face = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .1));
  face.name = 'Selection_projects_1'; face.position.z = .25; button.add(face);
  vending.nodes.VendingMachine.updateMatrixWorld(true); camera.updateMatrixWorld(true);
  const p = face.getWorldPosition(new THREE.Vector3()).project(camera);
  const x = (p.x + 1) * stage.clientWidth / 2, y = (1 - p.y) * stage.clientHeight / 2;
  assert.equal(vending.pick(x, y), 'projects', 'Primitive names must not be mistaken for a section key');
  vending.select('projects', callbacks);
  assert.equal(vending.pick(x, y), null);
  vending.settle(); vending.setVisible(false);
  assert.equal(vending.pick(x, y), null);
});

test('Physical keys cannot be selected through the cabinet, opaque foreground geometry or their back faces', t => {
  const { vending, camera, stage } = fixture(t);
  const rig = vending.nodes.VendingMachine, button = vending.nodes.Selection_projects;
  vending.nodes.Selection_timeline.position.x = -1;
  button.position.set(.6, 0, 1.35);
  const pickButton = () => {
    rig.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const p = button.getWorldPosition(new THREE.Vector3()).project(camera);
    return vending.pick((p.x + 1) * stage.clientWidth / 2, (1 - p.y) * stage.clientHeight / 2);
  };
  assert.equal(pickButton(), 'projects');
  const blocker = new THREE.Mesh(new THREE.BoxGeometry(.8, .8, .1), new THREE.MeshStandardMaterial());
  blocker.position.set(.6, 0, 1.65); rig.add(blocker);
  assert.equal(pickButton(), null, 'The nearest opaque surface blocks a key behind it');
  blocker.visible = false;
  assert.equal(pickButton(), 'projects', 'Hidden meshes do not create invisible blockers');
  blocker.visible = true; blocker.material.transparent = true; blocker.material.opacity = .25;
  assert.equal(pickButton(), 'projects', 'Display glass is not an opaque blocker');
  blocker.material.transparent = false; blocker.material.opacity = 1;
  vending.nodes.DrinkLibrary.add(blocker);
  assert.equal(pickButton(), 'projects', 'A hidden drink-library subtree is excluded');
  button.rotation.y = Math.PI;
  assert.equal(pickButton(), null, 'A key cannot activate from its back even when no body is behind it');
  button.rotation.y = 0;
  rig.rotation.y = Math.PI;
  assert.equal(pickButton(), null, 'The cabinet back occludes its front keys after a full spin');
  rig.rotation.y = Math.PI / 2;
  assert.equal(pickButton(), null, 'The cabinet side cannot activate a key behind it');
  rig.rotation.y = 0;
  assert.equal(pickButton(), 'projects', 'Normal picking returns after rotation resets');
});

test('Stance settles before reach, hand retracts before return, and delivery occurs with both hands home', async t => {
  const { vending, callbacks, calls, assertComplete } = fixture(t);
  let currentStance = 0, currentReach = 0, frame = 0, preparationFinished = 0;
  const button = vending.nodes.Selection_projects;
  const originalScale = button.scale.clone();
  const sequence = vending.select('projects', { ...callbacks,
    preparation: { duration: .55, update() {}, finish() { preparationFinished++; } },
    approach(amount) { currentStance = amount; },
    reach(amount, target, normal) {
      currentReach = amount;
      if (amount > 1e-8) assert.equal(currentStance, 1, 'No torso motion during reach/contact/retraction');
      if (target) {
        assert(target.distanceTo(vending.contact('projects').point) < 1e-9, 'Contact follows the actual key surface after travel');
        assert(Math.abs(normal.length() - 1) < 1e-9);
      }
      callbacks.reach(amount, target);
    },
    receive(drink, profile) {
      assert.equal(currentReach, 0); assert.equal(currentStance, 0, 'Body and camera envelope is home at handoff');
      callbacks.receive(drink, profile);
    },
  });
  while (vending.busy && frame++ < 700) {
    vending.update(1 / 240);
    assert(button.scale.equals(originalScale));
    assert(button.position.z >= -.012 - 1e-9 && button.position.z <= 0, `frame ${frame}: key z ${button.position.z}`);
    if (button.position.z < -1e-8) assert.equal(currentReach, 1, 'The finger remains in contact throughout axial key travel');
  }
  await sequence; assertComplete();
  assert.equal(preparationFinished, 1); assert.equal(calls.receive.length, 1);
  assert(frame / 240 >= 2.5 && frame / 240 < 2.51, 'Full disposal + interaction remains about 2.5 seconds');
  for (const boundary of [0, .40, .46, .78, .91, 1.14, 1.16, 1.90, VEND_DURATION]) {
    const a = selectionMotion(boundary - 1e-5), b = selectionMotion(boundary + 1e-5);
    for (const key of ['approach', 'reach', 'flight']) assert(Math.abs(a[key] - b[key]) < 1e-7, `${key} settles with zero velocity at phase boundaries`);
  }
});

test('Dragged cabinet resets during disposal before the interaction pose is measured, and Back resets it', async t => {
  const { vending, callbacks, controls, stage, win } = fixture(t, { bank: 'legacy', viewport: { width: 1440, height: 900 } });
  vending.layout({ x0: .03, x1: .48, y0: .025, y1: .95 }, 10);
  const rig = vending.nodes.VendingMachine, base = rig.quaternion.clone();
  const event = (type, x, y, target = controls.querySelector('button')) => {
    const e = new win.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'touch' } });
    target.dispatchEvent(e);
  };
  event('pointerdown', 200, 100); event('pointermove', 300, 180, stage.ownerDocument); vending.update(.15);
  event('pointerup', 300, 180, stage.ownerDocument); vending.update(.2);
  assert(rig.quaternion.angleTo(base) > .1);
  assert.equal(vending.consumeDrag(), true); assert.equal(vending.consumeDrag(), false);
  let preparationFinished = false;
  const sequence = vending.select('projects', { ...callbacks,
    preparation: { duration: .55, update() {}, finish() {
      preparationFinished = true;
      assert(vending.orbit.settled); assert(rig.quaternion.angleTo(base) < 1e-6, 'Compute stance only after the authored pose is restored');
    } },
    approach(amount) { if (amount) assert(preparationFinished); },
  });
  vending.update(.20); assert.equal(preparationFinished, false);
  vending.update(.35); assert.equal(preparationFinished, true);
  vending.settle(); await sequence;
  event('pointerdown', 200, 100); event('pointermove', 100, 260, stage.ownerDocument); vending.update(.15);
  event('pointerup', 100, 260, stage.ownerDocument); vending.update(.2);
  assert(rig.quaternion.angleTo(base) > .1);
  vending.resetOrientation(); assert(rig.quaternion.angleTo(base) < 1e-6); assert(vending.orbit.settled);
});

