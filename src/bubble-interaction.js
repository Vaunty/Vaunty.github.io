import { bubblePlainText } from './rich-text.js';

export const bubbleControls = host => host.hidden ? [] :
  [...host.querySelectorAll('button, a[href], summary')].filter(control =>
    control.matches('summary') || !control.closest('details:not([open])'));

// A DOM Range may start outside the card and still select some of its text.
export function hasBubbleSelection(host) {
  const selection = host.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed) return false;
  for (let i = 0; i < selection.rangeCount; i++) {
    if (selection.getRangeAt(i).intersectsNode(host)) return true;
  }
  return false;
}

const NOTE_CONTROL = '[data-bubble-previous], [data-bubble-playback], [data-bubble-next]';
const isNoteControl = node => !!node?.closest?.(NOTE_CONTROL);
// A tapped button keeps focus on phones; only keyboard focus should count.
const keyboardFocus = node => { try { return node.matches(':focus-visible'); } catch { return true; } };

export function createNoteInteraction(host, move) {
  const doc = host.ownerDocument;
  const playback = host.querySelector('[data-bubble-playback]');
  const status = host.querySelector('[role="status"]');
  let hovered = false, over = false, pointer = null, pressed = null, paused = false;
  // A selection can already exist when the scene takes over from the native card.
  let selected = hasBubbleSelection(host);
  doc.addEventListener('selectionchange', () => { selected = hasBubbleSelection(host); });

  // Reading holds the note: the mouse over its text, a press on it, a text
  // selection, or focus on one of its links. The controls never hold it, so
  // Resume and Next keep the notes moving while the pointer and focus stay there.
  host.addEventListener('pointerover', event => {
    over = event.pointerType === 'mouse';
    hovered = over && !isNoteControl(event.target);
  });
  host.addEventListener('pointerleave', () => { hovered = over = false; });
  host.addEventListener('pointerdown', event => {
    pointer = event.pointerId;
    pressed = event.target.closest?.(NOTE_CONTROL) || null;
  });
  for (const name of ['pointerup', 'pointercancel']) doc.addEventListener(name, event => {
    if (event.pointerId === pointer) pointer = null;
  }, true);

  playback.addEventListener('click', () => {
    paused = !paused;
    const label = paused ? 'Resume automatic notes' : 'Pause automatic notes';
    playback.setAttribute('aria-pressed', String(paused));
    playback.setAttribute('aria-label', label);
    playback.title = label;
  });
  function step(event, direction) {
    // A drag that selects text and is released over a control isn't a press.
    // Keyboard activation has no pointer press (detail 0) and always counts.
    if (event.detail && pressed !== event.currentTarget) return;
    pressed = null;
    // The old note's highlight would otherwise hold the next one.
    if (hasBubbleSelection(host)) doc.getSelection().removeAllRanges();
    const card = move(direction);
    status.textContent = card ? card.title + '. ' + bubblePlainText(card.body) : '';
  }
  host.querySelector('[data-bubble-previous]').addEventListener('click', event => step(event, -1));
  host.querySelector('[data-bubble-next]').addEventListener('click', event => step(event, 1));

  // A ring on the pause button shows the time left before the next note.
  let shownProgress = -1, shownHold = null;
  function progress(fraction, holding) {
    const value = Math.round(Math.min(1, Math.max(0, fraction || 0)) * 200) / 200;
    if (value !== shownProgress) playback.style.setProperty('--note-progress', String(shownProgress = value));
    if (holding !== shownHold) playback.toggleAttribute('data-holding', shownHold = holding);
  }

  return {
    get held() {
      const focused = doc.activeElement;
      return paused || hovered || pointer !== null || selected || (host.contains(focused) && !isNoteControl(focused));
    },
    // The bubble also stops drifting under a pointer or focus on the controls,
    // so the buttons stay put while someone is about to press them.
    get steady() {
      const focused = doc.activeElement;
      return over || pointer !== null || selected || (host.contains(focused) && keyboardFocus(focused));
    },
    progress,
  };
}

export function createBubbleAnswerBridge({ host, onChange, onClose }) {
  let source = null;

  function refresh() {
    const card = host.hidden ? null : host.bubbleCard;
    if (card === source) return;
    const previous = source;
    source = card;
    if (card) onChange(card, !previous);
    else if (previous) onClose();
  }

  const observer = new host.ownerDocument.defaultView.MutationObserver(refresh);
  observer.observe(host, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true });
  return { refresh, get active() { return Boolean(source); } };
}
