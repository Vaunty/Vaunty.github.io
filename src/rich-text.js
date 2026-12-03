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

export function bubblePlainText(value) {
  return String(value ?? '').replace(richToken, (token, strong, label, href) =>
    strong ? bubblePlainText(strong) : isBubbleHref(href) ? label : token);
}
