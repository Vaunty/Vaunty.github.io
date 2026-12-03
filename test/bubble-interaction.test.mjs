import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { bubbleControls, createBubbleAnswerBridge, createNoteInteraction, hasBubbleSelection } from '../src/bubble-interaction.js';

test('A selection holds the note and a click released on Next cannot advance it', () => {
  const { window } = new JSDOM('<aside><button data-bubble-previous></button><button data-bubble-playback aria-pressed="false" aria-label="Pause automatic notes" title="Pause automatic notes"></button><button data-bubble-next></button><p>Selectable text.</p><div role="status"></div></aside>');
  const doc = window.document;
  const host = doc.querySelector('aside'), next = host.querySelector('[data-bubble-next]');
  let advances = 0;
  const interaction = createNoteInteraction(host, direction => {
    advances += direction;
    return { title: 'Next title', body: 'The **next** note.' };
  });
  const selection = doc.getSelection(), range = doc.createRange();
  range.selectNodeContents(host.querySelector('p'));
  selection.addRange(range);
  doc.dispatchEvent(new window.Event('selectionchange')); // browsers fire this after any selection change
  assert.equal(selection.toString(), 'Selectable text.');
  assert.equal(hasBubbleSelection(host), true);
  assert.equal(interaction.held, true);
  next.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 }));
  assert.equal(advances, 0);
  assert.equal(selection.toString(), 'Selectable text.');

  // A real press on Next works even while text is selected, and drops the old highlight.
  next.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  next.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true }));
  next.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 }));
  assert.equal(advances, 1);
  assert.equal(selection.toString(), '');
  advances = 0;

  selection.removeAllRanges();
  doc.dispatchEvent(new window.Event('selectionchange'));
  assert.equal(interaction.held, false);
  next.focus();
  assert.equal(interaction.held, false, 'Focus left on a control after pressing it must not stop the notes');
  next.click();
  assert.equal(advances, 1, 'The native button supports keyboard activation');
  assert.equal(host.querySelector('[role="status"]').textContent, 'Next title. The next note.');
  next.blur();

  const playback = host.querySelector('[data-bubble-playback]');
  playback.click();
  assert.equal(playback.getAttribute('aria-pressed'), 'true');
  assert.equal(playback.getAttribute('aria-label'), 'Resume automatic notes');
  assert.equal(playback.title, 'Resume automatic notes');
  host.querySelector('[data-bubble-previous]').click();
  assert.equal(advances, 0, 'Manual reverse works while automatic advance is paused');
  assert.equal(interaction.held, true);
  playback.click();
  assert.equal(interaction.held, false);
  assert.equal(playback.getAttribute('aria-label'), 'Pause automatic notes');
  assert.equal(playback.title, 'Pause automatic notes');
});

test('An existing selection survives scene startup without a range read on every frame', () => {
  const { window } = new JSDOM('<aside><button data-bubble-previous></button><button data-bubble-playback></button><button data-bubble-next></button><p>Selected while loading</p><div role="status"></div></aside>');
  const doc = window.document, host = doc.querySelector('aside');
  const range = doc.createRange();
  range.selectNodeContents(host.querySelector('p'));
  const selection = doc.getSelection();
  selection.addRange(range);
  const interaction = createNoteInteraction(host, () => assert.fail('Keep the selected note'));
  assert.equal(interaction.held, true);
  selection.removeAllRanges();
  doc.dispatchEvent(new window.Event('selectionchange'));
  let reads = 0;
  doc.getSelection = () => { reads++; return selection; };
  for (let frame = 0; frame < 60; frame++) assert.equal(interaction.held, false);
  assert.equal(reads, 0);
  // A release can click the button before the browser dispatches selectionchange.
  selection.addRange(range);
  host.querySelector('[data-bubble-next]').dispatchEvent(new window.MouseEvent('click', {detail: 1}));
});

test('Answer updates leave native body links, actions and dismiss available', async () => {
  const { window } = new JSDOM('<aside hidden><button id="close">Dismiss</button><div class="response"></div></aside>', { url: 'http://localhost/' });
  const { document: doc } = window;
  const host = doc.querySelector('aside');
  const changes = [], closed = [];
  const bridge = createBubbleAnswerBridge({ host, onChange: (card, starting) => changes.push({ card, starting }), onClose: () => closed.push(true) });
  const resume = { title: 'First answer' }, project = { title: 'Second answer' };
  const close = doc.querySelector('#close');
  close.addEventListener('click', () => { host.hidden = true; host.bubbleCard = null; bridge.refresh(); });

  host.bubbleCard = resume;
  host.hidden = false;
  const response = host.querySelector('.response');
  response.innerHTML = '<p><a href="#/projects/pocketwatch">PocketWatch</a></p><div class="guide-actions"><a href="#/projects">Projects</a></div>';
  bridge.refresh();
  await Promise.resolve();
  assert.equal(bridge.active, true);
  assert.deepEqual(changes, [{ card: resume, starting: true }]);
  const [body, action] = response.querySelectorAll('a');
  for (const [link, expected] of [[body, '#/projects/pocketwatch'], [action, '#/projects']]) {
    link.focus();
    assert.equal(doc.activeElement, link);
    link.click();
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(window.location.hash, expected);
  }

  host.bubbleCard = project;
  response.textContent = 'Complete second answer.';
  await Promise.resolve();
  assert.deepEqual(changes.at(-1), { card: project, starting: false });
  close.click();
  assert.equal(bridge.active, false);
  assert.equal(closed.length, 1);
});

test('The projected answer exposes only the controls available in the current disclosure state', () => {
  const { document } = new JSDOM('<aside><button>Dismiss</button><details><summary>Follow-ups</summary><a href="#/projects">Projects</a></details></aside>').window;
  const host = document.querySelector('aside');
  assert.deepEqual(bubbleControls(host).map(node => node.textContent), ['Dismiss', 'Follow-ups']);
  host.querySelector('details').open = true;
  assert.deepEqual(bubbleControls(host).map(node => node.textContent), ['Dismiss', 'Follow-ups', 'Projects']);
  host.hidden = true;
  assert.equal(bubbleControls(host).length, 0);
});
