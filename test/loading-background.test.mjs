import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const hero = await readFile(new URL('../src/hero.js', import.meta.url), 'utf8');

const findRule = (sheet, selector) => [...sheet.cssRules].find(rule => rule.selectorText === selector);

test('the first-paint loader and transparent WebGL handoff share one stage background', () => {
  const dom = new JSDOM(html, {
    url: 'http://localhost:4173/',
    runScripts: 'dangerously',
  });
  const { document } = dom.window;
  const sheet = document.styleSheets[0];
  const root = findRule(sheet, ':root');
  const loader = findRule(sheet, '.crayon-loader');
  const artwork = findRule(sheet, '.crayon-art');
  const scenery = findRule(sheet, '.home-scenery');
  const section = findRule(sheet, "html:has(.vending-hero[data-view='section']) .home-scenery");
  const background = root.style.getPropertyValue('--home-stage-background').trim();
  const mascot = document.querySelector('[data-mascot]');

  assert.equal(mascot.dataset.mascotGlb, 'assets/mascot-rigged-arm-review.glb', 'the ordinary HTML route names the production full-body rig');
  assert.match(hero, /const DEFAULT_MASCOT_GLB = 'assets\/mascot-rigged-arm-review\.glb'/);
  assert.match(hero, /root\.dataset\.mascotGlb \|\| DEFAULT_MASCOT_GLB/, 'the runtime fallback uses the same full-body rig constant');
  assert.match(background, /^radial-gradient\(/);
  assert.match(loader.style.background, /var\(--home-stage-background\)/);
  assert.match(loader.style.background, /\bfixed\b/);
  assert.equal(artwork.style.getPropertyValue('mix-blend-mode'), 'multiply', 'opaque white artwork margins blend into the shared backdrop');
  assert.match(scenery.style.background, /var\(--home-stage-background\)/);
  assert.equal(scenery.style.opacity, '1', 'the backdrop paints before the home selector can match');
  assert.equal(section.style.opacity, '0', 'section routes still dismiss the home backdrop');
  assert.equal(dom.window.getComputedStyle(document.querySelector('.page-container')).backgroundColor, 'rgba(0, 0, 0, 0)');
  assert.match(hero, /renderer\.setClearColor\(0x000000,\s*0\)/);
  assert(!document.documentElement.classList.contains('legacy-bust'));
  assert(!document.documentElement.classList.contains('mascot-review'));
  assert.equal(document.querySelectorAll('iframe').length, 0, 'the initial scene is not hidden inside an app iframe');

  dom.window.close();
});

