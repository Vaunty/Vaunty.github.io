import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createSectionStack } from '../src/stack-sections.js';

test('Article artwork and nested headings stay in a lower stacking context than the reading controls', async t => {
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'));
  t.after(() => dom.window.close());
  const { document, getComputedStyle } = dom.window;
  const toolbar = document.querySelector('.section-toolbar');
  const body = document.querySelector('#drawerBody');
  body.innerHTML = '<section class="activity-card"><header class="playtest-heading"><h3>Roblox playtesting</h3><img alt=""></header></section><section class="tl-year"><header><h3>2026</h3></header></section>';
  assert.equal(getComputedStyle(toolbar).position, 'sticky');
  assert(Number(getComputedStyle(toolbar).zIndex) > 0);
  for (const content of toolbar.parentElement.children) {
    if (content !== toolbar) assert.equal(getComputedStyle(content).isolation, 'isolate');
  }
  for (const heading of body.querySelectorAll('header')) {
    assert(['', 'auto'].includes(getComputedStyle(heading).zIndex), 'Only the masthead receives the site header stacking order');
  }
  // An auto end line lets an absolutely positioned logo use both rows' combined height.
  const logo = getComputedStyle(body.querySelector('.playtest-heading img'));
  assert.equal(logo.gridArea.split('/')[2]?.trim(), '2', 'The narrow logo ends above the playtesting metadata');
});

test('The real page footer cannot pin over the home chat or an inline section', async t => {
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'));
  const win = dom.window, root = win.document.querySelector('[data-stack-root]');
  const hero = root.querySelector('#hero'), footer = root.querySelector('footer');
  win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  // Both are visible and tall enough for the former two-card stack to activate.
  Object.defineProperty(hero, 'offsetHeight', { get: () => hero.dataset.view === 'home' ? 1000 : 2400 });
  Object.defineProperty(footer, 'offsetHeight', { value: 180 });
  const stack = createSectionStack(root);
  t.after(() => { stack.destroy(); dom.window.close(); });
  for (const view of ['home', 'section', 'home']) {
    hero.dataset.view = view;
    stack.refresh();
    assert.equal(root.classList.contains('stack-root'), false, 'One interactive page does not form an overlapping card stack');
    assert.equal(hero.classList.contains('stack-card'), false, 'Chat controls scroll naturally with their scene');
    assert.equal(footer.classList.contains('stack-card'), false, 'The footer never becomes a higher-z covering card');
    assert.equal(footer.style.zIndex, '');
  }
});
