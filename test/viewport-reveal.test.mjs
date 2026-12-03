import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createViewportReveal } from '../src/viewport-reveal.js';

function fixture(t, reduced = false) {
  const dom = new JSDOM(), win = dom.window, frames = new Map(), scrolls = [];
  let next = 0, scroll = 600, height = 440, time = 0;
  win.requestAnimationFrame = callback => { frames.set(++next, callback); return next; };
  win.cancelAnimationFrame = id => frames.delete(id);
  Object.defineProperties(win, { scrollY: { get: () => scroll }, scrollX: { get: () => 7 } });
  win.scrollBy = options => { scroll += options.top; scrolls.push({ ...options, position: scroll }); };
  win.scrollTo = options => { scroll = options.top; scrolls.push({ ...options, position: scroll }); };
  const measure = () => ({ top: 240 - scroll, bottom: 240 - scroll + height });
  const reveal = createViewportReveal(win, measure, () => reduced);
  const frame = (dt = 16) => { time += dt; const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(time)); };
  const finish = () => { for (let i = 0; frames.size && i < 30; i++) frame(); assert.equal(frames.size, 0); };
  t.after(() => { reveal.destroy(); dom.window.close(); });
  return { win, reveal, frame, finish, scrolls, measure, height: value => { height = value; }, scroll: value => { scroll = value; } };
}

for (const reduced of [false, true]) test('A below-fold answer reveals once with reduced motion ' + reduced, t => {
  const f = fixture(t, reduced);
  f.reveal.request(); f.frame();
  assert.equal(f.scrolls.length, 0, 'Layout can settle before the reveal');
  f.height(520); f.frame(); f.finish();
  assert(f.measure().top >= 12 && f.measure().bottom <= f.win.innerHeight - 12);
  assert.equal(f.scrolls.length === 1, reduced, 'Normal motion eases across frames; reduced motion moves once');
  assert(f.scrolls.every(s => s.behavior === 'instant'), 'No native smooth animation can outlive cancellation');
  assert(f.scrolls.every((s, i, list) => !i || s.position <= list[i - 1].position), 'The reveal never overshoots or reverses');
  const count=f.scrolls.length;
  f.scroll(1000); f.frame(); f.frame();
  assert.equal(f.scrolls.length, count, 'Reading elsewhere never triggers scroll chasing');
});

test('User intent stops before the first movement and midway through the reveal without changing focus', t => {
  const f=fixture(t);
  const input=f.win.document.createElement('input');f.win.document.body.append(input);input.focus();
  for (const advance of [0, 5]) for (const type of ['pointerdown','touchmove','wheel','Tab','PageDown']) {
    f.scroll(600);f.reveal.request();f.frame();f.frame();
    for(let i=0;i<advance;i++)f.frame();
    const before=f.win.scrollY,count=f.scrolls.length;
    const event=['Tab','PageDown'].includes(type)?new f.win.KeyboardEvent('keydown',{key:type}):new f.win.Event(type);
    f.win.dispatchEvent(event);f.finish();
    assert.equal(f.win.scrollY,before);
    assert.equal(f.scrolls.length,count,'No automatic movement after user intent');
    assert.equal(f.win.document.activeElement,input);
  }
});

test('Replacement, explicit cancellation and hiding the document stop an active reveal', t => {
  const f=fixture(t);
  f.reveal.request();f.frame();f.frame();f.frame();f.frame();
  f.scroll(500);f.reveal.request();f.frame();f.frame();f.finish();
  assert.equal(f.measure().top,12,'A replacement starts from the current position');
  for(const stop of [()=>f.reveal.cancel(),()=>f.win.document.dispatchEvent(new f.win.Event('visibilitychange'))]){
    f.scroll(600);f.reveal.request();f.frame();f.frame();f.frame();f.frame();
    const before=f.win.scrollY;stop();f.finish();assert.equal(f.win.scrollY,before);
  }
});

test('Keyboard-shortened view starts a long answer at its title; cancelled answers do not scroll', t => {
  const f = fixture(t);
  Object.defineProperty(f.win, 'visualViewport', { value: { offsetTop: 80, height: 300 } });
  f.height(700); f.reveal.request(); f.frame(); f.frame(); f.finish();
  assert.equal(f.measure().top, 92);
  const count=f.scrolls.length;
  f.reveal.request(); f.reveal.cancel(); f.finish();
  assert.equal(f.scrolls.length, count);
});

test('A selected player can follow a late layout change until the visitor interacts or the initial layout window ends', t => {
  const f = fixture(t, true);
  let observer, expire, observed = null;
  f.win.ResizeObserver = class {
    constructor(callback) { this.callback = callback; observer = this; }
    observe(el) { observed = el; }
    disconnect() { observed = null; }
  };
  t.mock.method(f.win, 'setTimeout', (callback, ms) => {
    assert(ms > 0 && ms <= 3000);
    expire = callback;
    return 1;
  });
  for (const stop of [() => f.win.dispatchEvent(new f.win.Event('wheel')), () => expire()]) {
    f.scroll(220); f.height(200);
    f.reveal.request(f.win.document.body); f.finish();
    assert.equal(observed, f.win.document.body);
    f.height(800); observer.callback([], observer); f.finish();
    assert.equal(f.measure().top, 12);
    const count = f.scrolls.length;
    stop();
    assert.equal(observed, null);
    f.scroll(600); observer.callback([], observer); f.finish();
    assert.equal(f.scrolls.length, count);
  }
});
