import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createSectionHistory, parseSectionRoute } from '../src/section-history.js';

const sections = ['timeline', 'projects', 'research'];
const afterEvent = (win, type, action) => new Promise(resolve => {
  win.addEventListener(type, () => setImmediate(resolve), { once: true });
  action();
});
function fixture(t, hash = '') {
  const dom = new JSDOM('<a href="#/projects/pocketwatch">Project</a>', { url: `https://example.test/?glb=review.glb${hash}` });
  const win = dom.window, restored = [];
  win.history.replaceState({ other: 'preserved' }, '');
  win.history.scrollRestoration = 'auto';
  const navigation = createSectionHistory(win, sections, view => restored.push(view));
  t.after(() => { navigation.destroy(); dom.window.close(); });
  return { win, navigation, restored };
}

test('Routes accept tabs/cards, reject unknown tabs and malformed URI escapes', () => {
  assert.deepEqual(parseSectionRoute('#/projects/pocketwatch', sections), { section: 'projects', card: 'pocketwatch' });
  assert.deepEqual(parseSectionRoute('#/research', sections), { section: 'research', card: null });
  assert.deepEqual(parseSectionRoute('#/', sections), { section: null, card: null });
  for (const hash of ['#/unknown/test', '#/projects/a/b', '#/projects/%ZZ', '#existing']) assert.equal(parseSectionRoute(hash, sections), null);
});

test('Vending visits keep query/state, publish route URLs and avoid duplicate entries', t => {
  const { win, navigation } = fixture(t, '#existing');
  assert.equal(win.history.scrollRestoration, 'manual');
  const length = win.history.length;
  navigation.record('projects', 'projects');
  navigation.record('projects', 'projects');
  navigation.record('unknown', 'projects');
  assert.equal(win.history.length, length + 1);
  assert.equal(win.history.state.other, 'preserved');
  assert.equal(win.location.href, 'https://example.test/?glb=review.glb#/projects');
  navigation.record(null, null);
  assert.equal(win.location.hash, '#/');
  navigation.destroy();
  assert.equal(win.history.scrollRestoration, 'auto');
});

test('An initial card route restores once without pushing history', t => {
  const { win, navigation, restored } = fixture(t, '#/projects/pocketwatch');
  const length = win.history.length;
  assert.equal(restored.length, 0, 'UI controls can finish setup before restoration');
  navigation.start();
  assert.deepEqual(restored, [{ section: 'projects', card: 'pocketwatch', drink: 'projects' }]);
  assert.equal(win.history.length, length);
});

test('Native hash edits restore once despite popstate plus hashchange and preserve the held drink', async t => {
  const { win, navigation, restored } = fixture(t);
  navigation.record('research', 'research');
  const length = win.history.length;
  await afterEvent(win, 'hashchange', () => { win.location.hash = '#/projects/pocketwatch'; });
  assert.equal(restored.length, 1);
  assert.deepEqual(restored[0], { section: 'projects', card: 'pocketwatch', drink: 'research' });
  assert.equal(win.history.length, length + 1, 'No second push from restoration');
  await afterEvent(win, 'hashchange', () => { win.location.hash = '#/not-a-section'; });
  assert.equal(restored.length, 1);
});

test('Plain route anchors, repeat clicks and Back/Forward preserve card, drink and leaving scroll position', async t => {
  const { win, navigation, restored } = fixture(t);
  navigation.record('research', 'research');
  Object.defineProperty(win, 'scrollY', { value: 480, configurable: true });
  const length = win.history.length;
  win.document.querySelector('a').click();
  assert.equal(restored.length, 1);
  assert.equal(restored[0].drink, 'research');
  assert.equal(win.history.length, length + 1);
  win.document.querySelector('a').click();
  assert.equal(restored.length, 2, 'Same-card clicks request another reveal');
  assert.equal(win.history.length, length + 1);
  await afterEvent(win, 'popstate', () => win.history.back());
  assert.equal(restored.length, 3);
  assert.deepEqual(restored.at(-1), { section: 'research', drink: 'research', card: null, scroll: { x: 0, y: 480 } });
  await afterEvent(win, 'popstate', () => win.history.forward());
  assert.equal(restored.length, 4);
  assert.equal(restored.at(-1).card, 'pocketwatch');
});

test('A quick scroll and a finished scroll are saved before native history traversal', async t => {
  const { win, navigation, restored } = fixture(t);
  navigation.record('projects', 'projects');
  Object.defineProperty(win, 'scrollY', { value: 610, writable: true });
  win.dispatchEvent(new win.Event('scroll'));
  await afterEvent(win, 'popstate', () => win.history.back());
  await afterEvent(win, 'popstate', () => win.history.forward());
  assert.equal(restored.at(-1).scroll.y, 610);
  win.scrollY = 700;
  win.dispatchEvent(new win.Event('scroll'));
  win.scrollY = 800;
  win.dispatchEvent(new win.Event('scroll'));
  assert.equal(win.history.state.portfolioView.scroll.y, 700, 'A burst of scroll frames is coalesced');
  win.dispatchEvent(new win.Event('scrollend'));
  assert.equal(win.history.state.portfolioView.scroll.y, 800);
});

test('Modified/external clicks retain browser behavior and destroy removes listeners', t => {
  const { win, navigation, restored } = fixture(t);
  const anchor = win.document.querySelector('a');
  const event = new win.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
  anchor.dispatchEvent(event);
  assert.equal(event.defaultPrevented, false);
  assert.equal(restored.length, 0);
  navigation.destroy();
  win.dispatchEvent(new win.HashChangeEvent('hashchange'));
  assert.equal(restored.length, 0);
});
