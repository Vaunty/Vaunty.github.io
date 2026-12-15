import { esc } from './util.js';
import { linkedPeople } from './profile-links.js';

const richToken = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^\s)]+)\)/g;
const sectionHref = /^#\/[a-z_]+(?:\/[a-z0-9_-]+)?$/i;

function isBubbleHref(href) {
  if (sectionHref.test(href)) return true;
  if (!/^https:\/\//i.test(href)) return false;
  try { return Boolean(new URL(href).hostname); } catch { return false; }
}

function bubbleLink(href, label) {
  const external = /^https:\/\//i.test(href);
  const attributes = external ? ` target="_blank" rel="noopener noreferrer" aria-label="${esc(label)} (opens in a new tab)"` : '';
  return `<a href="${esc(href)}"${attributes}>${esc(label)}</a>`;
}

export function richText(value, destinations = new Set()) {
  const source = String(value ?? '');
  let html = '', end = 0;
  for (const match of source.matchAll(richToken)) {
    const [token, strong, label, href] = match;
    html += linkedPeople(source.slice(end, match.index), destinations);
    if (strong) html += '<strong>' + richText(strong, destinations) + '</strong>';
    else if (isBubbleHref(href)) {
      html += destinations.has(href) ? esc(label) : bubbleLink(href, label);
      destinations.add(href);
    } else html += esc(token);
    end = match.index + token.length;
  }
  return html + linkedPeople(source.slice(end), destinations);
}

// A multi-line answer renders one block per line: “• ” items get a hanging
// indent, and a blank line or the first line after a list starts a new
// paragraph. The newline characters stay inside the blocks, so textContent
// still equals the plain answer and a copied reply keeps its line breaks.
export function richBody(value, destinations = new Set()) {
  const source = String(value ?? '');
  if (!source.includes('\n')) return richText(source, destinations);
  const lines = source.split('\n');
  let html = '', carried = '', gap = false, previous = '';
  lines.forEach((line, index) => {
    const newline = index < lines.length - 1 ? '\n' : '';
    if (!line) { carried += newline; gap = Boolean(html); return; }
    const kind = line.startsWith('• ') ? 'speech-item' : 'speech-line';
    const paragraph = gap || (kind === 'speech-line' && previous === 'speech-item');
    html += `<span class="${kind}${paragraph ? ' speech-gap' : ''}">${carried}${richText(line, destinations)}${newline}</span>`;
    carried = ''; gap = false; previous = kind;
  });
  return html + carried;
}

export function bubblePlainText(value) {
  return String(value ?? '').replace(richToken, (token, strong, label, href) =>
    strong ? bubblePlainText(strong) : isBubbleHref(href) ? label : token);
}
