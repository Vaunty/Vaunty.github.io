import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createInteractionHints } from '../src/interaction-hints.js';

class FakeClock {
  now = 0;
  nextId = 1;
  tasks = new Map();

  setTimeout = (fn, delay = 0) => {
    this.lastDelay = Number(delay);
    const id = this.nextId++;
    this.tasks.set(id, { at: this.now + Number(delay), fn });
    return id;
  };

  clearTimeout = id => { this.tasks.delete(id); };

  tick(ms) {
    const end = this.now + ms;
    while (true) {
      const due = [...this.tasks.entries()]
        .filter(([, task]) => task.at <= end)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      this.tasks.delete(due[0]);
      this.now = due[1].at;
      due[1].fn();
    }
    this.now = end;
  }
}

function rect(element, left, top, width = 44, height = 44) {
  element.getBoundingClientRect = () => ({
    left, top, width, height, right: left + width, bottom: top + height,
    x: left, y: top, toJSON() {},
  });
  return element;
}

function fixture({ width = 1024, height = 768, reduced = false, onlyVending = false } = {}) {
  const profiles = onlyVending ? '' : `
    <div class="home-profile-actions">
      <a title="LinkedIn" href="https://linkedin.test/">LinkedIn</a>
      <a title="GitHub" href="https://github.test/">GitHub</a>
      <button id="photoGalleryTrigger">Photos</button>
    </div>
    <button id="heroMusicToggle" aria-expanded="false">Music</button>`;
  const dom = new JSDOM(`<!doctype html><html><body>
    <section id="hero" class="mascot-ready" data-view="home">${profiles}
      <form id="mascotAskForm"><input id="mascotAskInput"></form>
      <aside id="guideAnswer" hidden></aside>
      <details class="home-selections"><summary>Browse sections</summary>
        <nav><button class="tab-btn" data-tab="projects">Projects</button></nav>
      </details>
    </section>
    <dialog id="photoAlbum"></dialog>
  </body></html>`, { url: 'https://portfolio.test/' });
  const { document } = dom.window;
  const state = { visibility: 'visible', focused: true };
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state.visibility });
  Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => state.focused });
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: height });
  const media = {
    matches: reduced,
    listeners: new Set(),
    addEventListener(type, listener) { if (type === 'change') this.listeners.add(listener); },
    removeEventListener(type, listener) { if (type === 'change') this.listeners.delete(listener); },
    set(value) { this.matches = value; for (const listener of this.listeners) listener({ matches: value }); },
  };
  dom.window.matchMedia = () => media;

  if (!onlyVending) {
    rect(document.querySelector('[title="LinkedIn"]'), width - 190, 12);
    rect(document.querySelector('[title="GitHub"]'), width - 138, 12);
    rect(document.getElementById('photoGalleryTrigger'), width - 86, 12, 54, 44);
    rect(document.getElementById('heroMusicToggle'), width - 50, 72);
  }
  rect(document.querySelector('.home-selections summary'), 16, 88, 120, 36);
  rect(document.querySelector('.home-selections .tab-btn'), 20, 132, 100, 36);
  return { dom, document, window: dom.window, state, media, hero: document.getElementById('hero') };
}

const visibleHint = doc => doc.querySelector('.interaction-hint:not([hidden])');

test('the first cue waits 18 seconds, gives Photos its slight extra weight for 3 seconds, then waits 90 seconds', () => {
  const f = fixture();
  const clock = new FakeClock();
  const randomValues = [0, .24];
  const hints = createInteractionHints({
    doc: f.document, win: f.window, root: f.hero, clock,
    random: () => randomValues.shift() ?? 0,
    initialDelay: [18_000, 18_000], repeatDelay: [90_000, 90_000], storage: false,
  });
  assert.equal(clock.lastDelay, 18_000);
  clock.tick(17_999);
  assert.equal(visibleHint(f.document), null);
  clock.tick(1);
  const arrow = visibleHint(f.document);
  assert(arrow);
  assert.equal(arrow.dataset.target, 'photos');
  assert.equal(arrow.dataset.point, 'up');
  assert.equal(arrow.textContent.trim(), '', 'The cue is an unlabeled SVG, not tutorial copy');
  assert.equal(f.document.querySelectorAll('.interaction-hint').length, 1);
  clock.tick(2_999);
  assert(visibleHint(f.document));
  clock.tick(1);
  assert.equal(visibleHint(f.document), null);
  assert.equal(clock.lastDelay, 90_000);
  assert.equal(clock.tasks.size, 1);
  hints.destroy();
  f.dom.window.close();
});

test('loader, section, gallery, picker, answer, busy scene, background, input focus and reduced motion suppress cues', () => {
  const cases = [
    ['slow loader', f => { f.hero.classList.remove('mascot-ready'); }],
    ['section', f => { f.hero.dataset.view = 'section'; }],
    ['gallery', f => { f.document.getElementById('photoAlbum').setAttribute('open', ''); }],
    ['picker', f => { f.document.getElementById('heroMusicToggle').setAttribute('aria-expanded', 'true'); }],
    ['answer', f => { f.document.getElementById('guideAnswer').hidden = false; }],
    ['background tab', f => { f.state.visibility = 'hidden'; }],
    ['window blur', f => { f.state.focused = false; }],
    ['input focus', f => { f.document.getElementById('mascotAskInput').focus(); }],
    ['reduced motion', f => { f.media.matches = true; }],
  ];
  for (const [name, block] of cases) {
    const f = fixture();
    const clock = new FakeClock();
    block(f);
    const hints = createInteractionHints({
      doc: f.document, win: f.window, root: f.hero, clock, random: () => 0,
      initialDelay: [10, 10], storage: false,
    });
    clock.tick(20);
    assert.equal(visibleHint(f.document), null, `${name} blocks the cue`);
    assert.equal(clock.tasks.size, 0, `${name} suspends its timer`);
    hints.destroy();
    f.dom.window.close();
  }

  const f = fixture();
  const clock = new FakeClock();
  const hints = createInteractionHints({
    doc: f.document, win: f.window, root: f.hero, clock, random: () => 0,
    initialDelay: [10, 10], storage: false, isBusy: () => true,
  });
  clock.tick(20);
  assert.equal(visibleHint(f.document), null, 'scene choreography blocks the cue');
  hints.destroy();
  f.dom.window.close();
});

test('interrupting surfaces and viewport changes cancel a live cue and require fresh idle time', () => {
  const f = fixture();
  const clock = new FakeClock();
  const hints = createInteractionHints({
    doc: f.document, win: f.window, root: f.hero, clock, random: () => 0,
    initialDelay: [10, 10], repeatDelay: [50, 50], storage: false,
  });
  clock.tick(10);
  assert(visibleHint(f.document));
  f.document.getElementById('heroMusicToggle').setAttribute('aria-expanded', 'true');
  hints.refresh();
  assert.equal(visibleHint(f.document), null);
  assert.equal(clock.tasks.size, 0);
  f.document.getElementById('heroMusicToggle').setAttribute('aria-expanded', 'false');
  hints.refresh();
  assert.equal(clock.lastDelay, 50);
  clock.tick(50);
  assert(visibleHint(f.document));
  f.window.dispatchEvent(new f.window.Event('orientationchange'));
  assert.equal(visibleHint(f.document), null, 'rotation removes a stale anchor immediately');
  assert.equal(clock.lastDelay, 50);
  clock.tick(50);
  assert(visibleHint(f.document), 'the next cue recomputes its viewport anchor');
  f.window.dispatchEvent(new f.window.Event('resize'));
  assert.equal(visibleHint(f.document), null, 'resize also clears the old anchor');
  hints.destroy();
  f.dom.window.close();
});

test('used controls are suppressed for the session and activity dismisses a live arrow', () => {
  const f = fixture();
  const clock = new FakeClock();
  f.window.sessionStorage.setItem('portfolio-interaction-hints-used-v1', JSON.stringify(['photos']));
  const hints = createInteractionHints({
    doc: f.document, win: f.window, root: f.hero, clock, random: () => 0,
    initialDelay: [10, 10], repeatDelay: [20, 20],
  });
  clock.tick(10);
  assert.equal(visibleHint(f.document).dataset.target, 'linkedin');
  const linkedin = f.document.querySelector('[title="LinkedIn"]');
  linkedin.addEventListener('click', event => event.preventDefault());
  linkedin.dispatchEvent(new f.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(visibleHint(f.document), null, 'using the highlighted control dismisses the cue');
  assert.deepEqual(JSON.parse(f.window.sessionStorage.getItem('portfolio-interaction-hints-used-v1')).sort(), ['linkedin', 'photos']);
  clock.tick(20);
  assert.equal(visibleHint(f.document).dataset.target, 'github');
  hints.destroy();

  const nextVisit = createInteractionHints({
    doc: f.document, win: f.window, root: f.hero, clock, random: () => 0,
    initialDelay: [10, 10], storage: f.window.sessionStorage,
  });
  clock.tick(10);
  assert.equal(visibleHint(f.document).dataset.target, 'github', 'session storage suppresses both used controls');
  nextVisit.destroy();
  f.dom.window.close();
});

test('vending hints anchor outside the fallback menu or whole key bank in default, mobile and rig-review layouts', () => {
  const modes = [
    { name: 'fallback', width: 320, configure(f) {
      f.hero.classList.remove('mascot-ready');
      f.hero.classList.add('mascot-fallback');
    }, anchor: 'fallback-summary' },
    { name: 'default', width: 1024, configure(f) {
      const bank = f.document.querySelector('.home-selections nav');
      bank.classList.add('vending-controls', 'vending-projected');
      rect(bank, 410, 170, 180, 260);
    }, anchor: 'projected-bank', placement: 'right' },
    { name: 'rig-review mobile', width: 320, configure(f) {
      f.document.documentElement.classList.add('mascot-review');
      const bank = f.document.querySelector('.home-selections nav');
      bank.classList.add('vending-controls', 'vending-projected');
      rect(bank, 190, 130, 116, 230);
    }, anchor: 'projected-bank', placement: 'left' },
  ];
  for (const mode of modes) {
    const f = fixture({ width: mode.width, height: 480, onlyVending: true });
    const clock = new FakeClock();
    mode.configure(f);
    const hints = createInteractionHints({
      doc: f.document, win: f.window, root: f.hero, clock, random: () => 0,
      initialDelay: [10, 10], storage: false,
    });
    clock.tick(10);
    const arrow = visibleHint(f.document);
    assert(arrow, `${mode.name} gets a cue`);
    assert.equal(arrow.dataset.target, 'vending');
    assert.equal(arrow.dataset.anchor, mode.anchor);
    if (mode.placement) assert.equal(arrow.dataset.placement, mode.placement);
    if (mode.placement === 'right') assert.equal(arrow.dataset.point, 'left');
    if (mode.placement === 'left') assert.equal(arrow.dataset.point, 'right');
    const left = Number.parseFloat(arrow.style.left), top = Number.parseFloat(arrow.style.top);
    assert(left >= 8 && left <= mode.width - 48, `${mode.name} stays inside the viewport horizontally`);
    assert(top >= 8 && top <= 432, `${mode.name} stays inside the viewport vertically`);
    if (mode.name === 'default') assert(left >= 598, 'desktop cue clears the whole bank on its right');
    if (mode.name === 'rig-review mobile') assert(left + 40 <= 182, 'mobile cue clears the whole bank on its left');
    hints.destroy();
    f.dom.window.close();
  }
});

test('phone toolbar cues use one 24px size token and a 2px gap while vending keeps the larger cue', () => {
  const phone = fixture({ width: 390, height: 844 });
  const phoneClock = new FakeClock();
  const phoneHints = createInteractionHints({
    doc: phone.document, win: phone.window, root: phone.hero, clock: phoneClock,
    random: () => 0, initialDelay: [10, 10], storage: false,
  });
  phoneClock.tick(10);
  const toolbarArrow = visibleHint(phone.document);
  assert.equal(toolbarArrow.dataset.target, 'photos');
  assert.equal(toolbarArrow.style.getPropertyValue('--hint-size'), '24px');
  assert.equal(toolbarArrow.style.top, '58px', 'the 44px toolbar control plus a 2px gap sets the phone anchor');
  phoneHints.destroy();
  phone.dom.window.close();

  const vending = fixture({ width: 390, height: 844, onlyVending: true });
  const bank = vending.document.querySelector('.home-selections nav');
  bank.classList.add('vending-controls', 'vending-projected');
  rect(bank, 220, 130, 150, 260);
  const vendingClock = new FakeClock();
  const vendingHints = createInteractionHints({
    doc: vending.document, win: vending.window, root: vending.hero, clock: vendingClock,
    random: () => 0, initialDelay: [10, 10], storage: false,
  });
  vendingClock.tick(10);
  assert.equal(visibleHint(vending.document).style.getPropertyValue('--hint-size'), '40px');
  vendingHints.destroy();
  vending.dom.window.close();
});

test('hint CSS animates three out-and-back cycles only along the pointing direction without clipping paint', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const start = html.indexOf('/* Sparse, silent discovery cues.');
  const end = html.indexOf('.home-profile-actions', start);
  const css = html.slice(start, end);
  assert.match(css, /contain:\s*layout;/);
  assert.doesNotMatch(css, /contain:[^;]*paint/);
  assert.match(css, /width:\s*var\(--hint-size\);\s*height:\s*var\(--hint-size\)/,
    'the CSS box consumes the same size token used by placement math');
  assert.match(css, /\.interaction-hint\s*\{[^}]*transform:\s*rotate\(var\(--hint-rotation\)\)/s,
    'direction rotation lives on the wrapper so it cannot flatten the nudge');
  assert.match(css, /\.interaction-hint\.is-visible \.interaction-hint-arrow\s*\{[^}]*animation:\s*interaction-hint-nudge 1s ease-in-out 3/s,
    'the nudge starts only when the delayed cue becomes visible');
  assert.match(css, /50%\s*\{[^}]*translateX\(7px\)/s);
  assert.doesNotMatch(css.slice(css.indexOf('@keyframes interaction-hint-nudge')), /rotate\(/,
    'the child animation translates independently of direction rotation');
  assert.doesNotMatch(css, /translateY/, 'the keyframe has no lateral wag');
  assert.match(css, /interaction-hint-outline[^}]*stroke:\s*#fffdf5/);
  assert.match(css, /interaction-hint-core[^}]*stroke:\s*#164f3b/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*\.interaction-hint\s*\{\s*display:\s*none/);
});
