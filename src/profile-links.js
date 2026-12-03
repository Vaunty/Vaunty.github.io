import { TABS } from './content.js';
import { esc } from './util.js';

export function profileUrl(person) {
  if (/^https:\/\//i.test(person.url || '')) return person.url;
  return /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(person.github || '') ? `https://github.com/${person.github}` : null;
}

// These speakers feature in guide stories, outside the card rosters.
const profiles = new Map([
  ['Pamela Gibbs', 'https://www.linkedin.com/in/pamelasgibbs/'],
  ['Vito Cangelosi', 'https://www.linkedin.com/in/vito-cangelosi/'],
  ['Kathryn S. McKinley', 'https://www.linkedin.com/in/kathryn-s-mckinley-3b1b2ab9/'],
]);
for (const tab of Object.values(TABS)) {
  for (const card of tab.cards ?? []) {
    for (const person of card.people ?? []) {
      const url = profileUrl(person);
      // Prefer a supplied personal or professional page in prose. Each project
      // roster still links to the account credited on that particular project.
      if (url?.startsWith('https://') && (person.url || !profiles.has(person.name))) profiles.set(person.name, url);
    }
  }
}

const escapedNames = [...profiles.keys()].sort((a, b) => b.length - a.length)
  .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const names = new RegExp('\\b(?:' + escapedNames.join('|') + ')\\b', 'g');

// Match plain authored prose only. Rich text passes existing link labels through
// its own renderer, so a profile can never become a link inside another link.
export function linkedPeople(text, destinations = new Set()) {
  const source = String(text ?? '');
  let html = '', end = 0;
  for (const match of source.matchAll(names)) {
    const name = match[0];
    html += esc(source.slice(end, match.index));
    const url = profiles.get(name);
    html += destinations.has(url) ? esc(name)
      : `<a class="person-mention" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`;
    destinations.add(url);
    end = match.index + name.length;
  }
  return html + esc(source.slice(end));
}
