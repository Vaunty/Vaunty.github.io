import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createCardTilt } from '../src/card-tilt.js';

function fixture(t) {
  const dom = new JSDOM('<main><article data-tilt-card><h3>Project</h3><p>Readable, selectable text.</p><a href="#target">Read more</a></article></main>', { pretendToBeVisual: true });
  const win = dom.window, doc = win.document, root = doc.querySelector('main');
  const media = new Map();
  win.matchMedia = query => {
    if (!media.has(query)) {
      const value = new win.EventTarget(); value.media = query; value.matches = !query.includes('reduced-motion');
      media.set(query, value);
    }
    return media.get(query);
  };
  let id = 0, time = 0;
  const frames = new Map();
  win.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
  win.cancelAnimationFrame = key => frames.delete(key);
  const tilt = createCardTilt(root);
  t.after(() => { tilt.destroy(); win.close(); });
  const reads = new Map();
  function size(card, width = 360, height = 240) {
    reads.set(card, 0);
    card.getBoundingClientRect = () => {
      reads.set(card, reads.get(card) + 1);
      // Transforms change the measured rect in real browsers. If the controller
      // rereads while tilted this deliberately shifted box would cause drift.
      const shifted = card.classList.contains('is-tilting');
      return { left: shifted ? 30 : 10, top: shifted ? 70 : 40, width, height };
    };
    return card;
  }
  const card = size(root.querySelector('article'));
  function event(type, target = card, extra = {}) {
    const { pointerType = 'mouse', ...options } = extra;
    const e = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: 370, clientY: 40, ...options });
    Object.defineProperty(e, 'pointerType', { value: pointerType });
    target.dispatchEvent(e); return e;
  }
  function advance(seconds = 1, fps = 60) {
    for (let i = 0; i < Math.ceil(seconds * fps); i++) {
      time += 1000 / fps;
      const pending = [...frames.values()]; frames.clear();
      for (const callback of pending) callback(time);
    }
  }
  function setMedia(reduced, matches) {
    const value = [...media.values()].find(entry => entry.media.includes('reduced-motion') === reduced);
    value.matches = matches; value.dispatchEvent(new win.Event('change'));
  }
  return { win, doc, root, card, tilt, event, advance, frames, reads, size, setMedia };
}

test('Tilt is bounded, caches its neutral rectangle and sleeps once hover or return has settled', t => {
  const f = fixture(t);
  f.card.style.setProperty('--tilt-x', '.15deg');
  f.event('pointermove'); f.advance(.1);
  const early = parseFloat(f.card.style.getPropertyValue('--tilt-y'));
  assert(early > 0 && early < 2.2, 'Tilt eases rather than jumping to the target');
  for (let i = 0; i < 20; i++) f.event('pointermove');
  f.advance(1);
  assert.equal(f.reads.get(f.card), 1, 'Moving the pointer does not repeatedly measure transformed geometry');
  assert.equal(parseFloat(f.card.style.getPropertyValue('--tilt-x')), 2.2);
  assert.equal(parseFloat(f.card.style.getPropertyValue('--tilt-y')), 2.2);
  assert.equal(f.card.style.getPropertyValue('--tilt-light-x'), '100.00%');
  assert.equal(f.frames.size, 0, 'A stationary hover must not run a perpetual animation loop');
  f.event('pointerout', f.card, { relatedTarget: f.doc.body });
  f.advance(.1);
  assert(parseFloat(f.card.style.getPropertyValue('--tilt-y')) < 2.2);
  f.advance(1);
  assert.equal(f.card.style.getPropertyValue('--tilt-x'), '.15deg', 'Prior inline custom properties are restored');
  assert.equal(f.card.style.getPropertyValue('--tilt-y'), '');
  assert.equal(f.card.classList.contains('is-tilting'), false);
  assert.equal(f.frames.size, 0);
});

test('Touch, pen, narrow/coarse media and reduced motion remain neutral; changing preferences cancels motion immediately', t => {
  const f = fixture(t);
  for (const pointerType of ['touch', 'pen']) {
    f.event('pointermove', f.card, { pointerType }); f.advance(.2);
    assert.equal(f.card.classList.contains('is-tilting'), false);
  }
  f.setMedia(false, false); f.event('pointermove'); f.advance(.2);
  assert.equal(f.frames.size, 0); assert.equal(f.reads.get(f.card), 0);
  f.setMedia(false, true); f.event('pointermove'); f.advance(.1);
  assert(f.card.classList.contains('is-tilting'));
  f.setMedia(true, true);
  assert.equal(f.frames.size, 0); assert.equal(f.card.style.getPropertyValue('--tilt-x'), '');
  f.event('pointermove'); assert.equal(f.frames.size, 0);
  f.setMedia(true, false); f.event('pointermove'); f.advance(.1);
  f.setMedia(false, false);
  assert.equal(f.card.classList.contains('is-tilting'), false);
  assert.equal(f.frames.size, 0);
});

test('Dynamic card replacement and removal release held styles even when the animation loop is asleep', async t => {
  const f = fixture(t);
  f.event('pointermove'); f.advance(1);
  assert(f.card.classList.contains('is-tilting')); assert.equal(f.frames.size, 0);
  f.root.innerHTML = '<article data-tilt-card><h3>New section</h3></article>';
  await Promise.resolve();
  assert.equal(f.card.classList.contains('is-tilting'), false);
  assert.equal(f.card.style.getPropertyValue('--tilt-y'), '');
  const next = f.size(f.root.firstElementChild, 900, 250);
  f.event('pointermove', next, { clientX: 910 }); f.advance(1);
  assert(parseFloat(next.style.getPropertyValue('--tilt-y')) < 1.3, 'Wide editorial cards receive less rotation');
  f.root.remove(); await Promise.resolve();
  assert.equal(next.classList.contains('is-tilting'), false);
  assert.equal(f.frames.size, 0);
  f.doc.body.append(f.root); f.event('pointermove', next); f.advance(.1);
  f.tilt.destroy();
  assert.equal(next.classList.contains('is-tilting'), false);
  f.event('pointermove', next); assert.equal(f.frames.size, 0, 'Destroy removes delegated event handlers');
});

test('Links, focus, text selection and scroll keep native behavior without moving focused content', t => {
  const f = fixture(t), link = f.card.querySelector('a');
  f.event('pointermove'); f.advance(.2);
  assert.equal(f.event('pointerdown', link).defaultPrevented, false);
  let clicks = 0; link.addEventListener('click', () => clicks++);
  const click = f.event('click', link);
  assert.equal(click.defaultPrevented, false); assert.equal(clicks, 1);
  link.focus(); f.event('pointermove'); f.advance(.5);
  assert.equal(f.card.classList.contains('is-tilting'), false);
  link.blur(); f.event('pointermove'); f.advance(.2);
  const range = f.doc.createRange(); range.selectNodeContents(f.card.querySelector('p'));
  f.doc.getSelection().addRange(range); f.doc.dispatchEvent(new f.win.Event('selectionchange'));
  f.event('pointermove'); assert.equal(f.frames.size, 0);
  assert.equal(f.doc.getSelection().toString(), 'Readable, selectable text.');
  f.doc.getSelection().removeAllRanges(); f.event('pointermove'); f.advance(.2);
  const scroll = new f.win.Event('scroll', { bubbles: true, cancelable: true }); f.root.dispatchEvent(scroll);
  assert.equal(scroll.defaultPrevented, false);
  assert.equal(f.frames.size, 0); assert.equal(f.card.classList.contains('is-tilting'), false);
  f.event('pointermove'); f.advance(.2); f.win.dispatchEvent(new f.win.Event('blur'));
  assert.equal(f.frames.size, 0); assert.equal(f.card.classList.contains('is-tilting'), false);
});

test('Unsupported motion APIs leave the section usable without initialization errors', () => {
  const dom = new JSDOM('<main><article data-tilt-card>Static card</article></main>');
  const controller = createCardTilt(dom.window.document.querySelector('main'));
  assert.doesNotThrow(() => { controller.reset(); controller.destroy(); });
  assert.equal(dom.window.document.querySelector('article').getAttribute('style'), null);
  assert.doesNotThrow(() => createCardTilt(null).destroy());
  dom.window.close();
});
