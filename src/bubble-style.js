import { BUBBLE_SHAPE } from './model-bubble.js';
import { renderBubbleNote } from './bubble.js';

// These metrics are also used by the guide's native answer fallback.
export const BUBBLE_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';

export function bubbleTypography(faceWidth) {
  const body = Math.min(18, Math.max(15.5, faceWidth * .038));
  return { body, title: body * 1.22, padding: faceWidth > 380 ? 20 : 14 };
}

export function sizeBubbleText(element, slotWidth, slotLeft, model, slotTop = 4) {
  const rim = model ? Math.round(slotWidth * BUBBLE_SHAPE.frameInset / BUBBLE_SHAPE.width / 2) : 0;
  const width = Math.max(1, slotWidth - 2 * rim);
  const left = slotLeft + rim;
  const top = slotTop + rim;
  const type = bubbleTypography(width);
  const minHeight = model ? Math.ceil(width * (.65 - BUBBLE_SHAPE.frameInset) / BUBBLE_SHAPE.faceWidth) : 0;
  const styles = { left, top, width, 'min-height': minHeight, '--speech-body-size': type.body, '--speech-title-size': type.title, '--speech-padding': type.padding };
  for (const [name, value] of Object.entries(styles)) {
    const px = value + 'px';
    if (element.style.getPropertyValue(name) !== px) element.style.setProperty(name, px);
  }
  element.classList.toggle('model-bubble-ready', model);
  return { left, top, width, minHeight, rim };
}

export function createIdleBubbleMeasure(note) {
  const probe = note.cloneNode(true);
  probe.removeAttribute('id');
  probe.removeAttribute('aria-label');
  probe.classList.add('speech-measure');
  probe.inert = true;
  probe.setAttribute('aria-hidden', 'true');
  probe.querySelector('[role="status"]').remove();
  const text = probe.querySelector('.speech-note-text');
  let previous;
  return (cards, width, model, revision) => {
    if (previous?.cards === cards && previous.width === width && previous.model === model && previous.revision === revision) return previous.height;
    sizeBubbleText(probe, width, 0, model);
    probe.hidden = false;
    note.after(probe);
    const height = Math.max(...cards.map(card => {
      text.innerHTML = renderBubbleNote(card);
      return probe.offsetHeight;
    }));
    probe.remove();
    previous = { cards, width, model, revision, height };
    return height;
  };
}
