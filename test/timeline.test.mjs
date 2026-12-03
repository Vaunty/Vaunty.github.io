import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { TIMELINE } from '../src/content.js';
import { renderTimeline } from '../src/timeline.js';

test('year, topic and text combine; a visitor can recover from an empty intersection', () => {
  const { window } = new JSDOM('<main></main>');
  const root = window.document.querySelector('main');
  renderTimeline(root);
  const click = selector => root.querySelector(selector).click();
  assert.equal(root.querySelectorAll('.tl-item').length, TIMELINE.length);
  click('[data-year="2025"]');
  assert.equal(root.querySelectorAll('.tl-item').length, TIMELINE.filter(event => event.year === 2025).length);
  click('.tl-topic-picker > summary');
  click('[data-filter="global"]');
  assert.equal(root.querySelectorAll('.tl-item').length, 2);
  const input = root.querySelector('input');
  input.value = 'final conference Seoul';
  input.dispatchEvent(new window.Event('input'));
  assert.ok(root.querySelector('#card-timeline-ifwy-seoul details').open);
  input.value = 'unknown milestone';
  input.dispatchEvent(new window.Event('input'));
  click('[data-reset-timeline]');
  assert.equal(root.querySelectorAll('.tl-item').length, TIMELINE.length);
  assert.equal(window.document.activeElement, input);
  assert.equal(root.querySelector('[data-year="all"]').getAttribute('aria-pressed'), 'true');
  input.value = 'NextGenCyber vice-president';
  input.dispatchEvent(new window.Event('input'));
  assert.deepEqual([...root.querySelectorAll('.tl-item')].map(row => row.dataset.cardId), ['nextgen-vice-president']);
  input.value = 'American Dream Mall';
  input.dispatchEvent(new window.Event('input'));
  const program = root.querySelector('#card-timeline-well-program details');
  assert.equal(root.querySelectorAll('.tl-item').length, 1);
  assert.equal(program.open, true);
  assert.match(program.querySelector('ul').textContent, /July 22 · Field trip to American Dream Mall/);
  assert.match(program.querySelector('.tl-date-note').textContent, /syllabus/);
  window.close();
});

test('changing direction preserves opened stories, date qualifiers and milestone URLs', () => {
  const { window } = new JSDOM('<main></main>');
  const root = window.document.querySelector('main');
  renderTimeline(root);
  const findPyCon = () => root.querySelector('#card-timeline-pycon-2024');
  findPyCon().querySelector('summary').click();
  const order = root.querySelector('select');
  order.value = 'asc';
  order.dispatchEvent(new window.Event('change'));
  assert.equal(root.querySelector('.tl-item').dataset.cardId, 'kean-start');
  assert.equal(findPyCon().querySelector('details').open, true);
  assert.match(findPyCon().textContent, /personal attendance dates are not recorded/);
  assert.match(findPyCon().querySelector('summary').textContent, /Conference schedule/);
  assert.match(root.querySelector('#card-timeline-spyder-verse summary').textContent, /Repository created/);
  assert.equal(findPyCon().querySelector('.tl-permalink').hash, '#/timeline/pycon-2024');
  assert.equal(root.querySelector('#card-timeline-upe-induction time').dateTime, '2026');
  window.close();
});

test('the first-year timeline distinguishes dated work and attendance from semester honors', () => {
  const { window } = new JSDOM('<main></main>');
  const root = window.document.querySelector('main');
  renderTimeline(root);
  root.querySelector('[data-year="2023"]').click();
  const dates = [...root.querySelectorAll('time')].map(item => item.dateTime);
  assert.deepEqual(dates, ['2023-12-16', '2023-11-08', '2023-10-27', '2023-10-17', '2023-10-15', '2023-09-05', '2023']);
  assert.match(root.querySelector('.tl-season').textContent, /season/);
  const work = root.querySelector('#card-timeline-game-preservation');
  assert.equal(work.querySelector('[data-gallery-photo]').getAttribute('href'), 'assets/gallery/game-preservation-outline.webp');
  assert.match(work.querySelector('.tl-date').textContent, /outline/);
  window.close();
});

test('Dean’s List searches use the academic term even when the notice appeared the next year', () => {
  const { window } = new JSDOM('<main></main>');
  const root = window.document.querySelector('main');
  renderTimeline(root);
  const search = root.querySelector('input');
  for (const query of ["dean's list", 'deans list', 'Dean’s List']) {
    search.value = query;
    search.dispatchEvent(new window.Event('input'));
    assert.deepEqual([...root.querySelectorAll('.tl-item')].map(el => el.dataset.cardId).sort(), [
      'deans-list-fall-2023', 'deans-list-fall-2024', 'deans-list-spring-2025', 'deans-list-spring-2026',
    ]);
  }
  root.querySelector('[data-year="2024"]').click();
  assert.equal(root.querySelector('time').textContent, 'Fall 2024');
  assert.match(root.querySelector('.tl-desc').textContent, /February 5, 2025/);
  window.close();
});
