import { TIMELINE, TIMELINE_GROUPS } from './content.js';
import { timelineVisual } from './section-visuals.js';
import { esc } from './util.js';
import { linkedPeople } from './profile-links.js';
import { entryLinks } from './entry-links.js';
import { breakbricksFigure } from './breakbricks-media.js';

const yearCaptions = {
  2023: 'Games, AI art & first programs',
  2024: 'Python, Java & cybersecurity',
  2025: 'From Cornell to Seoul',
  2026: 'Teaching and security',
};

const years = [...new Set(TIMELINE.map(event => event.year))].sort((a, b) => a - b);

function normalizeSearch(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/['’]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const searchText = new Map(TIMELINE.map(event => {
  const fields = [event.date, event.dateTime, event.title, event.org, event.desc, event.dateLabel, event.dateNote, event.evidenceNote, TIMELINE_GROUPS[event.group].label];
  for (const session of event.schedule ?? []) fields.push(session.date, session.activity);
  // Visitors also type club and project names without spaces, e.g. "NextGenCyber".
  const compactNames = [event.title, event.org].map(name => normalizeSearch(name).replaceAll(' ', ''));
  return [event.id, [normalizeSearch(fields.join(' ')), ...compactNames].join(' ')];
}));

function yearButton(year) {
  return `<button type="button" data-year="${year}" aria-pressed="false" aria-controls="timelineResults">
    <strong>${year}</strong><span>${esc(yearCaptions[year] || 'Milestones')}</span></button>`;
}

function eventMarkup(event, open) {
  const topic = TIMELINE_GROUPS[event.group];
  const profiles = new Set();
  const dateLabel = event.dateLabel ? `<small>${esc(event.dateLabel)}</small>` : '';
  const mark = timelineVisual(event.id);
  const breakbricks = event.id === 'breakbricks-roblox';
  const visual = breakbricks
    ? `<div class="breakbricks-timeline-media">${mark}${breakbricksFigure('timeline')}</div>`
    : mark;
  return `<article class="tl-item" id="card-timeline-${esc(event.id)}" data-card-id="${esc(event.id)}" tabindex="-1">
    <details${open ? ' open' : ''}>
      <summary>
        <span class="tl-date"><time datetime="${esc(event.dateTime)}">${esc(event.date)}</time>${dateLabel}</span>
        <span class="tl-heading"><span class="tl-cat" style="--tl-c:${esc(topic.color)}">${esc(topic.label)}</span>
          <strong class="tl-title">${esc(event.title)}</strong></span>
        <span class="tl-expand" aria-hidden="true"></span>
      </summary>
      <div class="tl-story${breakbricks ? ' tl-story-breakbricks' : ''}">
        ${visual}
        <div class="tl-story-text">
          <p class="tl-org">${linkedPeople(event.org, profiles)}</p><p class="tl-desc">${linkedPeople(event.desc, profiles)}</p>
          ${event.schedule ? `<ul class="tl-desc" aria-label="Program schedule">${event.schedule.map(session =>
            `<li><strong>${esc(session.date)}</strong> · ${esc(session.activity)}</li>`).join('')}</ul>` : ''}
          ${event.dateNote ? `<p class="tl-date-note">${esc(event.dateNote)}</p>` : ''}
          ${event.evidenceNote ? `<p class="tl-date-note">${esc(event.evidenceNote)}</p>` : ''}
          ${entryLinks('timeline', event)}
          <a class="tl-permalink" href="#/timeline/${esc(event.id)}" aria-label="Link to ${esc(event.title)}">Link to this milestone</a>
        </div>
      </div>
    </details></article>`;
}

export function renderTimeline(body, filters = {}, saveReading = () => {}) {
  let year = years.some(value => String(value) === filters.year) ? filters.year : 'all';
  let topic = Object.hasOwn(TIMELINE_GROUPS, filters.topic) ? filters.topic : 'all';
  const expanded = new Set();
  const topics = [['all', 'All topics'], ...Object.entries(TIMELINE_GROUPS).map(([key, group]) => [key, group.label])];
  body.innerHTML = `<div class="timeline-tools">
    <div class="tl-year-selector" role="group" aria-label="Browse by year">
      <div class="tl-year-label"><span>Browse by year</span><button type="button" data-year="all" aria-pressed="true" aria-controls="timelineResults">All years</button></div>
      <div class="tl-years">${years.map(yearButton).join('')}</div>
    </div>
    <div class="tl-toolbar">
      <div class="timeline-search"><label class="sr-only" for="timelineSearch">Find a milestone</label>
        <input type="search" id="timelineSearch" placeholder="Find a milestone…" autocomplete="off" aria-controls="timelineResults">
        <button type="button" id="clearTimelineSearch" hidden>Clear search</button></div>
      <details class="tl-topic-picker"><summary>Topic <span data-topic-name>All</span></summary>
        <div class="tl-filters" role="group" aria-label="Filter timeline by topic">${topics.map(([key, label]) =>
          `<button type="button" class="tl-filter-btn" data-filter="${esc(key)}" aria-pressed="${key === 'all'}" aria-controls="timelineResults">${esc(label)}</button>`).join('')}</div>
      </details>
    </div>
    <div class="tl-result-tools"><p class="timeline-summary" role="status" aria-live="polite" aria-atomic="true"></p>
      <label class="tl-order"><span class="sr-only">Order milestones by start date</span><select aria-controls="timelineResults">
        <option value="desc">Newest first</option><option value="asc">Oldest first</option></select></label></div>
    </div><div id="timelineResults" class="timeline-list"></div>`;

  const search = body.querySelector('#timelineSearch');
  const clear = body.querySelector('#clearTimelineSearch');
  const picker = body.querySelector('.tl-topic-picker');
  const order = body.querySelector('.tl-order select');
  const results = body.querySelector('#timelineResults');
  const summary = body.querySelector('.timeline-summary');
  search.value = filters.search || '';
  order.value = filters.order === 'asc' ? 'asc' : 'desc';

  function update() {
    // Keep individual disclosure choices while the visitor searches or changes years.
    for (const article of results.querySelectorAll('[data-card-id]')) {
      if (article.querySelector('details').open) expanded.add(article.dataset.cardId);
      else expanded.delete(article.dataset.cardId);
    }
    const words = normalizeSearch(search.value).split(' ').filter(Boolean);
    const matches = TIMELINE.filter(event => (year === 'all' || String(event.year) === year)
      && (topic === 'all' || event.group === topic)
      && words.every(word => searchText.get(event.id).includes(word)));
    const direction = order.value === 'asc' ? 1 : -1;
    // Year-only machine dates represent seasons. Keep those in their own group so
    // "Spring 2026" never masquerades as January 1 or sorts ahead of November.
    matches.sort((a, b) => direction * (a.year - b.year) ||
      Number(a.dateTime.length === 4) - Number(b.dateTime.length === 4) ||
      direction * a.dateTime.localeCompare(b.dateTime));
    const groups = new Map();
    for (const event of matches) {
      if (!groups.has(event.year)) groups.set(event.year, []);
      groups.get(event.year).push(event);
    }
    const constrained = year !== 'all' || topic !== 'all' || words.length > 0;
    summary.textContent = constrained ? `${matches.length} of ${TIMELINE.length} milestones` : `${matches.length} milestones`;
    clear.hidden = !search.value;
    for (const button of body.querySelectorAll('[data-year]')) button.setAttribute('aria-pressed', String(button.dataset.year === year));
    for (const button of picker.querySelectorAll('[data-filter]')) button.setAttribute('aria-pressed', String(button.dataset.filter === topic));
    picker.querySelector('[data-topic-name]').textContent = TIMELINE_GROUPS[topic]?.label ?? 'All';
    results.innerHTML = matches.length ? [...groups].map(([groupYear, events]) =>
      `<section class="tl-year" aria-labelledby="tl-year-${groupYear}">
        <header><h3 id="tl-year-${groupYear}">${groupYear}</h3><span>${events.length} milestone${events.length === 1 ? '' : 's'}</span></header>
        ${events.map((event, i) => {
          const season = event.dateTime.length === 4 && events.some(other => other.dateTime.length > 4) &&
            (i === 0 || events[i - 1].dateTime.length > 4);
          return (season ? '<p class="tl-season">Dated by season</p>' : '') +
            eventMarkup(event, expanded.has(event.id) || matches.length === 1);
        }).join('')}</section>`).join('')
      : '<div class="timeline-empty"><p>No matching milestones.</p><button type="button" data-reset-timeline>Show all milestones</button></div>';
  }

  function commitFilters() {
    update();
    saveReading();
  }

  body.querySelector('.tl-year-selector').addEventListener('click', event => {
    const button = event.target.closest('[data-year]');
    if (button) { year = button.dataset.year; commitFilters(); }
  });
  picker.addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (button) { topic = button.dataset.filter; commitFilters(); }
  });
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape' && picker.open) {
      event.stopPropagation();
      picker.open = false;
      picker.querySelector('summary').focus();
    }
  });
  search.addEventListener('input', update);
  clear.addEventListener('click', () => { search.value = ''; commitFilters(); search.focus({ preventScroll: true }); });
  order.addEventListener('change', commitFilters);
  results.addEventListener('click', event => {
    if (!event.target.closest('[data-reset-timeline]')) return;
    search.value = ''; year = 'all'; topic = 'all';
    commitFilters(); search.focus({ preventScroll: true });
  });
  update();
}
