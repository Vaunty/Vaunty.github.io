import { BUBBLE_INDEX } from './content.js';
import { richText, richBody, bubblePlainText } from './rich-text.js';
import { esc } from './util.js';

export { BUBBLE_INDEX };

export function renderBubbleNote(card) {
  return '<div class="speech-heading"><span class="speech-tag">' + esc(card.tag || 'Portfolio guide') + '</span></div>' +
    '<h2>' + esc(card.title) + '</h2><p class="speech-body">' + richBody(card.body) + '</p>' +
    (card.footer ? '<p class="speech-footer speech-note-footer">' + richText(card.footer) + '</p>' : '');
}

// Rough reading time plus a beat to notice a new note.
export function readingTime(card) {
  const words = [card.title, card.body, card.footer].filter(Boolean).flatMap(text => bubblePlainText(text).trim().split(/\s+/));
  return Math.min(26, Math.max(11, 3.5 + words.length * .30));
}
