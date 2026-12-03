import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createCompanionSticky } from '../src/companion-sticky.js';

function fixture({ view = 'section', position = 'sticky', viewportHeight = 800, companionHeight = 510 } = {}) {
  const dom = new JSDOM('<section id="hero"><div class="mascot-companion"></div></section>');
  const win = dom.window, doc = win.document;
  const root = doc.getElementById('hero');
  const companion = doc.querySelector('.mascot-companion');
  root.dataset.view = view;
  companion.style.position = position;
  let scrollY = 0, ch = companionHeight, vh = viewportHeight;
  Object.defineProperty(win, 'scrollY', { configurable: true, get: () => scrollY });
  Object.defineProperty(win, 'innerHeight', { configurable: true, get: () => vh });
  companion.getBoundingClientRect = () => ({ top: 0, bottom: ch, height: ch, width: 300, left: 0, right: 300 });
  const sticky = createCompanionSticky({ root, companion, margin: 24 });
  return {
    root, companion, sticky,
    setScroll(y) { scrollY = y; win.dispatchEvent(new win.Event('scroll')); },
    setHeight(h) { ch = h; sticky.refresh(false); },
    setViewport(h) { vh = h; win.dispatchEvent(new win.Event('resize')); },
    topPx() { return parseFloat(companion.style.getPropertyValue('--companion-top')); },
  };
}

test('Companion rail stays pinned at top margin when shorter than viewport', () => {
  const f = fixture({ viewportHeight: 800, companionHeight: 510 });
  assert.equal(f.topPx(), 24);
  f.setScroll(400);
  assert.equal(f.topPx(), 24);
  f.setScroll(1200);
  assert.equal(f.topPx(), 24);
  f.sticky.destroy();
});

test('Tall companion rail with chat bubble moves dynamically down and back up with scroll', () => {
  const f = fixture({ viewportHeight: 800, companionHeight: 920 });
  // minTop = 800 - 920 - 24 = -144
  assert.equal(f.topPx(), 24);
  f.setScroll(100);
  assert.equal(f.topPx(), -76, 'Downward scroll reveals lower portion of tall bubble');
  f.setScroll(500);
  assert.equal(f.topPx(), -144, 'Clamps cleanly so Ask bar stays pinned at viewport bottom');
  f.setScroll(1500);
  assert.equal(f.topPx(), -144, 'Remains dynamically pinned all the way down the section');
  f.setScroll(1400);
  assert.equal(f.topPx(), -44, 'Scrolling back up immediately reveals upper portion of bubble');
  f.setScroll(1250);
  assert.equal(f.topPx(), 24, 'Top of bubble reaches top margin without scrolling to y=0');
  f.sticky.refresh(true);
  assert.equal(f.topPx(), 24);
  f.sticky.destroy();
});

test('Companion sticky clears custom offset outside section view or on static mobile layout', () => {
  const f = fixture({ view: 'section', position: 'sticky', viewportHeight: 800, companionHeight: 920 });
  f.setScroll(300);
  assert.equal(f.topPx(), -144);
  f.companion.style.position = 'static';
  f.sticky.refresh(false);
  assert.equal(f.companion.style.getPropertyValue('--companion-top'), '');
  f.companion.style.position = 'sticky';
  f.root.dataset.view = 'home';
  f.sticky.refresh(false);
  assert.equal(f.companion.style.getPropertyValue('--companion-top'), '');
  f.sticky.destroy();
});
