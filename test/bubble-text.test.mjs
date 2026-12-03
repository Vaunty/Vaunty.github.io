import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { BUBBLE_INDEX, renderBubbleNote } from '../src/bubble.js';
import { richText, bubblePlainText } from '../src/rich-text.js';

const parse = html => JSDOM.fragment(html);

test('Every rotating note keeps its title, body and footer as selectable text nodes', () => {
  for (const card of [...BUBBLE_INDEX.about, ...Object.values(BUBBLE_INDEX.tabs).flat()]) {
    const note = parse(renderBubbleNote(card));
    assert.equal(note.querySelector('h2').textContent, card.title);
    assert.equal(note.querySelector('.speech-body').textContent, bubblePlainText(card.body));
    assert.equal(note.querySelector('.speech-note-footer')?.textContent, card.footer ? bubblePlainText(card.footer) : undefined);
    if (card.body.includes('**')) assert(note.querySelector('strong'));
  }
});

test('Notes and answers can share safe bold markup and native internal and external links', () => {
  const input = '**Visit [PocketWatch](#/projects/pocketwatch)** and [read the docs](https://example.com/?x=1&y=2).';
  const body = parse(richText(input));
  const internal = body.querySelector('strong a');
  assert.equal(internal.textContent, 'PocketWatch');
  assert.equal(internal.getAttribute('href'), '#/projects/pocketwatch');
  assert.equal(internal.hasAttribute('target'), false);
  const external = body.querySelector('a[target="_blank"]');
  assert.equal(external.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(external.getAttribute('href'), 'https://example.com/?x=1&y=2');
  assert.equal(bubblePlainText(input), 'Visit PocketWatch and read the docs.');
});

test('Literal HTML and unsupported URLs stay as text', () => {
  const input = '**<img src=x>** [bad](javascript:alert(1)) [bad2](//example.com) [bad3](#/../admin) [<b>](https://example.com/)';
  const body = parse(richText(input));
  assert.equal(body.querySelector('img, b'), null);
  assert.equal(body.querySelector('strong').textContent, '<img src=x>');
  assert.equal(body.querySelectorAll('a').length, 1);
  assert.equal(body.querySelector('a').textContent, '<b>');
  assert.match(body.textContent, /javascript:alert/);
});
