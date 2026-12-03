import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { createCabinetOrbit } from '../src/cabinet-orbit.js';

function fixture(t, options = {}) {
  const dom = new JSDOM('<div class="stage"><canvas></canvas><button>Projects</button><input></div>');
  const { window: win } = dom, doc = win.document;
  const element = doc.querySelector('.stage'), button = doc.querySelector('button'), canvas = doc.querySelector('canvas'), input = doc.querySelector('input');
  element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 480 });
  const captures = [], releases = [], captured = new Map();
  for (const node of [element, canvas, button]) {
    node.setPointerCapture = id => { captured.set(id, node); captures.push({ id, node }); };
    node.hasPointerCapture = id => captured.get(id) === node;
    node.releasePointerCapture = id => { captured.delete(id); releases.push(id); };
  }
  const parent = new THREE.Group(), object = new THREE.Object3D(), camera = new THREE.PerspectiveCamera();
  const base = new THREE.Quaternion().setFromEuler(new THREE.Euler(.08, -.4, 0, 'YXZ'));
  object.quaternion.copy(base); parent.add(object);
  const state = { disabled: false, reduced: false, hit: true, changes: 0 };
  const orbit = createCabinetOrbit({ object, element, camera, hitTest: () => state.hit,
    disabled: () => state.disabled, reducedMotion: () => state.reduced, onChange: () => { state.changes++; }, ...options });
  t.after(() => { orbit.destroy(); dom.window.close(); });
  let clock = 0;
  function pointer(type, x, y, extra = {}) {
    const { target = canvas, id = 1, pointerType = 'mouse', time = clock + 16, ...rest } = extra;
    clock = time;
    const event = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...rest });
    Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: pointerType }, timeStamp: { value: time } });
    target.dispatchEvent(event);
    return event;
  }
  function click(target = button, detail = 1) {
    const event = new win.MouseEvent('click', { bubbles: true, cancelable: true, detail }); target.dispatchEvent(event); return event;
  }
  function advance(seconds = 1, fps = 60) {
    const count = Math.round(seconds * fps);
    for (let i = 0; i < count; i++) orbit.update(seconds / count);
  }
  return { win, doc, element, button, canvas, input, parent, object, camera, base, state, orbit, captures, releases, pointer, click, advance };
}

test('Cabinet-only hit capture preserves taps, keyboard activation, text inputs and outside touch scrolling', t => {
  const f = fixture(t);
  let clicks = 0;
  f.button.addEventListener('click', () => { clicks++; });
  f.state.hit = false;
  const outside = f.pointer('pointerdown', 20, 20, { pointerType: 'touch' });
  const scroll = new f.win.Event('touchmove', { bubbles: true, cancelable: true }); f.doc.dispatchEvent(scroll);
  assert.equal(f.captures.length, 0); assert.equal(outside.defaultPrevented, false); assert.equal(scroll.defaultPrevented, false);
  f.state.hit = true;
  f.pointer('pointerdown', 100, 100, { target: f.input });
  assert.equal(f.captures.length, 0, 'text fields are never captured');
  f.pointer('pointerdown', 100, 100, { target: f.button });
  assert.equal(f.captures.at(-1).node, f.button, 'capture stays on the original key so taps retain their click target');
  f.pointer('pointermove', 103, 102, { target: f.button });
  f.advance(.1);
  f.pointer('pointerup', 103, 102, { target: f.button });
  assert.equal(f.click().defaultPrevented, false); assert.equal(clicks, 1);
  assert.equal(f.orbit.wasDrag, false); assert.equal(f.orbit.settled, true);
  assert.ok(f.object.quaternion.angleTo(f.base) < 1e-7);
  f.click(f.button, 0); assert.equal(clicks, 2);
});

test('A drag suppresses both the raycast release and following DOM click, but never the next deliberate tap', t => {
  const f = fixture(t);
  let clicks = 0;
  f.button.addEventListener('click', () => { clicks++; });
  f.pointer('pointerdown', 100, 100, { target: f.button });
  f.pointer('pointermove', 140, 120, { target: f.button });
  assert.equal(f.orbit.dragging, true); assert.equal(f.orbit.wasDrag, true);
  f.orbit.update(1 / 60);
  f.pointer('pointerup', 140, 120, { target: f.button });
  assert.equal(f.orbit.dragging, false);
  assert.equal(f.orbit.consumeDrag(), true); assert.equal(f.orbit.consumeDrag(), false);
  assert.equal(f.click().defaultPrevented, true, 'consuming raycast suppression must not leak the synthetic button click');
  assert.equal(clicks, 0); assert.deepEqual(f.releases, [1]);
  f.pointer('pointerdown', 100, 100, { target: f.button });
  f.pointer('pointerup', 100, 100, { target: f.button });
  assert.equal(f.click().defaultPrevented, false); assert.equal(clicks, 1);
});

// The user-visible result: the applied orientation relative to rest, as
// yaw/pitch/roll. Measuring object.quaternion (not the input) proves no input,
// inertia or numerical path escapes the bounds.
function deviation(f, rest = f.base) {
  const e = new THREE.Euler().setFromQuaternion(rest.clone().invert().multiply(f.object.quaternion), 'YXZ');
  return { yaw: e.y, pitch: e.x, roll: e.z };
}
function assertBounded(f, label, rest = f.base, extra = { yaw: 0, pitch: 0 }) {
  const d = deviation(f, rest), { limits } = f.orbit;
  assert.ok(Math.abs(d.yaw) <= limits.yaw + extra.yaw + 1e-9, `${label}: yaw ${THREE.MathUtils.radToDeg(d.yaw)} deg`);
  assert.ok(Math.abs(d.pitch) <= limits.pitch + extra.pitch + 1e-9, `${label}: pitch ${THREE.MathUtils.radToDeg(d.pitch)} deg`);
  assert.ok(Math.abs(d.roll) < 1e-6 + (extra.roll || 0), `${label}: roll ${THREE.MathUtils.radToDeg(d.roll)} deg`);
  return d;
}

test('Sustained and repeated drags stay within restrained yaw/pitch limits, without roll, flips or jumps', t => {
  const f = fixture(t);
  const { limits } = f.orbit;
  assert.ok(limits.yaw > THREE.MathUtils.degToRad(5) && limits.yaw <= THREE.MathUtils.degToRad(12), 'a restrained but noticeable yaw range');
  assert.ok(limits.pitch > THREE.MathUtils.degToRad(2) && limits.pitch <= THREE.MathUtils.degToRad(6), 'a smaller pitch range keeps the top and underside hidden');
  // Direct input remains available with reduced motion, without smoothing or
  // inertia. This lets the test inspect every incremental orientation exactly.
  f.state.reduced = true;
  f.pointer('pointerdown', 100, 100);
  let previous = f.object.quaternion.clone();
  for (let i = 1; i <= 80; i++) {
    f.pointer('pointermove', 100, 100 + i * 20);
    const q = f.object.quaternion;
    assert.ok(q.toArray().every(Number.isFinite) && Math.abs(q.length() - 1) < 1e-10);
    assert.ok(q.angleTo(previous) < .101, 'each 20px step stays a small increment');
    assertBounded(f, `downward drag ${i}`);
    previous.copy(q);
  }
  const pinned = deviation(f);
  assert.ok(pinned.pitch > .97 * limits.pitch, 'a long drag approaches the pitch limit');
  // Twenty further drags in the same direction cannot wind past it.
  for (let repeat = 0; repeat < 20; repeat++) {
    f.pointer('pointerup', 100, 1700); f.pointer('pointerdown', 100, 100);
    for (let i = 1; i <= 10; i++) f.pointer('pointermove', 100, 100 + i * 40);
    assertBounded(f, `repeat ${repeat}`);
  }
  // Pulling back responds one-to-one at once: there is no stored wind-up.
  f.pointer('pointerup', 100, 500); f.pointer('pointerdown', 100, 500);
  const atLimit = deviation(f).pitch;
  f.pointer('pointermove', 100, 490);
  const sensitivity = 2.4 / 480;
  assert.ok(10 * sensitivity < atLimit && Math.abs(atLimit - deviation(f).pitch - 10 * sensitivity) < 1e-6, 'reversal immediately turns back by the full drag');
  // Sideways and diagonal drags in both directions: yaw is bounded too.
  for (const [dx, dy] of [[40, 0], [-40, 0], [35, -25], [-35, 25]]) {
    for (let i = 1; i <= 60; i++) { f.pointer('pointermove', 100 + dx * i, 490 + dy * i); assertBounded(f, `drag ${dx},${dy} step ${i}`); }
    const d = deviation(f);
    if (dx) assert.ok(Math.abs(d.yaw) > .95 * limits.yaw && Math.sign(d.yaw) === Math.sign(dx), 'yaw follows the drag direction up to its limit');
    f.pointer('pointerup', 0, 0); f.pointer('pointerdown', 100, 490);
  }
  f.pointer('pointerup', 100, 490);
  const stopped = f.object.quaternion.clone(); f.advance(2);
  assert.ok(f.object.quaternion.angleTo(stopped) < 1e-7, 'reduced motion has no inertial continuation');
  assert.deepEqual(f.object.scale.toArray(), [1, 1, 1]); assert.deepEqual(f.object.position.toArray(), [0, 0, 0]);
});

test('Fast flicks, release inertia and repeated gestures cannot escape the limits at 30, 60 and 144Hz', t => {
  for (const fps of [30, 60, 144]) {
    const f = fixture(t);
    let time = 0;
    for (let flick = 0; flick < 24; flick++) {
      const direction = flick % 6 < 4 ? 1 : -1;
      f.pointer('pointerdown', 300, 240, { time: time += 16 });
      for (let i = 1; i <= 4; i++) f.pointer('pointermove', 300 + direction * i * 90, 240 + direction * i * 45, { time: time += 8 });
      f.pointer('pointerup', 300 + direction * 360, 240 + direction * 180, { time: time += 8 });
      for (let frame = 0; frame < Math.round(fps * .4); frame++) { f.orbit.update(1 / fps); assertBounded(f, `${fps}Hz flick ${flick} frame ${frame}`); }
    }
    const resting = f.object.quaternion.clone(); f.advance(2, fps);
    assert.ok(f.object.quaternion.angleTo(resting) < 1e-7, 'inertia has a short, finite tail and no drift');
    assertBounded(f, `${fps}Hz final`);
  }
});

test('Offsets stay relative to the resting orientation; hover parallax plus a full offset stays within 12/6 degrees', t => {
  const f = fixture(t); f.state.reduced = true;
  const sensitivity = 2.4 / 480, { limits } = f.orbit;
  f.pointer('pointerdown', 100, 100); f.pointer('pointermove', 120, 100); f.pointer('pointerup', 120, 100);
  const small = deviation(f);
  // A 20px drag far from the limit is nearly one-to-one, purely about the
  // resting up axis (the soft limit resists only in proportion to travel).
  const expected = limits.yaw * (1 - Math.exp(-20 * sensitivity / limits.yaw));
  assert.ok(Math.abs(small.yaw - expected) < 1e-9 && Math.abs(small.pitch) < 1e-12 && Math.abs(small.roll) < 1e-9);
  const offset = f.base.clone().invert().multiply(f.object.quaternion);
  const nextBase = new THREE.Quaternion().setFromEuler(new THREE.Euler(.1, -.35, 0, 'YXZ'));
  f.orbit.setBaseQuaternion(nextBase);
  assert.ok(f.object.quaternion.angleTo(nextBase.clone().multiply(offset)) < 1e-7, 'a new authored base retains the user offset');
  f.orbit.reset(); assert.ok(f.object.quaternion.angleTo(nextBase) < 1e-7);
  // The vending hover parallax (at most 0.045 rad yaw / 0.025 rad pitch) is
  // composed into the base. Even at its extreme with a full user offset, the
  // presented cabinet stays within 12 degrees yaw and 6 degrees pitch of rest.
  const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -.4, 0, 'YXZ'));
  for (const [yawSign, pitchSign] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    f.orbit.setBaseQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchSign * .025, -.4 + yawSign * .045, 0, 'YXZ')));
    f.pointer('pointerdown', 100, 100);
    for (let i = 1; i <= 50; i++) f.pointer('pointermove', 100 + yawSign * i * 30, 100 + pitchSign * i * 30);
    f.pointer('pointerup', 0, 0);
    const d = deviation(f, rest);
    assert.ok(Math.abs(d.yaw) <= THREE.MathUtils.degToRad(12) && Math.abs(d.pitch) <= THREE.MathUtils.degToRad(6) && Math.abs(d.roll) < THREE.MathUtils.degToRad(.25),
      `total presentation ${[d.yaw, d.pitch, d.roll].map(THREE.MathUtils.radToDeg)}`);
    f.orbit.reset();
  }
});

test('Smoothing and bounded inertia converge consistently at 30, 60 and 144Hz', t => {
  const results = [];
  for (const fps of [30, 60, 144]) {
    const f = fixture(t);
    f.pointer('pointerdown', 100, 100, { time: 0 });
    f.pointer('pointermove', 220, 100, { time: 16 });
    f.advance(.5, fps);
    const released = f.object.quaternion.clone();
    f.pointer('pointerup', 220, 100, { time: 32 });
    f.advance(1.5, fps);
    assert.ok(f.object.quaternion.angleTo(released) < .13, 'a release adds less than 7.5 degrees, even after a fast flick');
    const stopped = f.object.quaternion.clone(); f.advance(3, fps);
    assert.ok(f.object.quaternion.angleTo(stopped) < 1e-7, 'inertia has a short, finite tail');
    results.push(stopped);
  }
  for (const result of results) assert.ok(result.angleTo(results[0]) < 1e-6, 'frame rate does not change the final orientation');
});

test('Settle returns smoothly to the authored pose within 280ms and reset restores it immediately', t => {
  const f = fixture(t);
  f.pointer('pointerdown', 100, 100); f.pointer('pointermove', 300, 180); f.advance(.2);
  const before = f.object.quaternion.clone();
  f.orbit.settle();
  assert.equal(f.orbit.dragging, false); assert.equal(f.orbit.settled, false);
  assert.ok(f.object.quaternion.angleTo(before) < 1e-7, 'settle does not snap on request');
  let angle = before.angleTo(f.base);
  for (let i = 0; i < 28; i++) {
    f.orbit.update(.01);
    const next = f.object.quaternion.angleTo(f.base);
    assert.ok(next <= angle + 1e-7, 'settlement is monotonic and cannot overshoot'); angle = next;
  }
  assert.equal(f.orbit.settled, true); assert.ok(angle < 1e-7);
  f.pointer('pointerdown', 100, 100); f.pointer('pointermove', 300, 180); f.advance(.1);
  f.orbit.reset(); assert.equal(f.orbit.settled, true); assert.equal(f.orbit.wasDrag, false);
  assert.ok(f.object.quaternion.angleTo(f.base) < 1e-7);
  f.pointer('pointerdown', 100, 100); f.pointer('pointermove', 300, 180); f.advance(.1);
  f.state.reduced = true; f.orbit.settle();
  assert.equal(f.orbit.settled, true, 'reduced-motion settlement is immediate');
});

test('Cancellation, lost capture, disable and destruction stop gestures without stale motion or blocked controls', t => {
  for (const method of ['pointercancel', 'lostpointercapture', 'blur', 'disabled']) {
    const f = fixture(t);
    f.pointer('pointerdown', 100, 100, { pointerType: 'touch' });
    const touch = new f.win.Event('touchmove', { bubbles: true, cancelable: true }); f.doc.dispatchEvent(touch);
    assert.equal(touch.defaultPrevented, true, 'only a touch begun on the cabinet claims scrolling');
    f.pointer('pointermove', 180, 130, { pointerType: 'touch' }); f.orbit.update(.02);
    if (method === 'blur') f.win.dispatchEvent(new f.win.Event('blur'));
    else if (method === 'disabled') { f.state.disabled = true; f.orbit.update(.01); }
    else f.pointer(method, 180, 130, { pointerType: 'touch' });
    const stopped = f.object.quaternion.clone(); f.advance(1);
    assert.equal(f.orbit.dragging, false); assert.ok(f.object.quaternion.angleTo(stopped) < 1e-7);
    assert.equal(f.releases.length, 1);
    f.state.hit = false;
    f.pointer('pointerdown', 10, 10, { target: f.input });
    assert.equal(f.click(f.input).defaultPrevented, false, 'a later input tap never inherits drag suppression');
    f.orbit.destroy(); assert.ok(f.object.quaternion.angleTo(f.base) < 1e-7);
    const changes = f.state.changes;
    f.state.disabled = false; f.state.hit = true;
    f.pointer('pointerdown', 100, 100); f.pointer('pointermove', 300, 100); f.advance(1);
    assert.equal(f.state.changes, changes, 'destroy removes all listeners and frame work');
  }
});
