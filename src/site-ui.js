import { TIMELINE, TABS, CHIPS } from './content.js';
import { answerQuestion, resetConversation } from './chat-engine.js';
import { renderTimeline } from './timeline.js';
import { renderActivity } from './activity.js';
import { createSectionStack, scrollToStackTarget } from './stack-sections.js';
import { DRINKS } from './drink-catalog.js';
import { SECTION_GUIDES, contextualQuestion } from './section-guide.js';
import { BUBBLE_FONT, bubbleTypography } from './bubble-style.js';
import { BUBBLE_SHAPE } from './model-bubble.js';
import { createViewportReveal } from './viewport-reveal.js';
import { createSectionHistory } from './section-history.js';
import { createCompanionSticky } from './companion-sticky.js';
import { createHeroMusicPicker } from './hero-music-picker.js';
import { getSpotifyPlayer } from './spotify-player.js';
import { esc, prefersReducedMotion, scrollBehavior } from './util.js';
import { richText, richBody, bubblePlainText } from './rich-text.js';
import { cardVisual, portraitSources } from './section-visuals.js';
import { breakbricksFigure } from './breakbricks-media.js';
import { linkedPeople, profileUrl } from './profile-links.js';
import { entryLinks, linkGroup } from './entry-links.js';
import { closePhotoGalleryForRoute } from './photo-gallery.js';
import { createInteractionHints } from './interaction-hints.js';

const sectionStack = createSectionStack();

const form = document.getElementById('mascotAskForm');
const input = document.getElementById('mascotAskInput');
const submit = form.querySelector('.ask-submit');
const guideStatus = document.getElementById('guideStatus');
const hero = document.getElementById('hero');
const stage = hero.querySelector('.mascot-stage');
const page = hero.closest('.page-container');
const viewport = window.visualViewport;
let keyboardBaseline = window.innerHeight;

function clearHomeViewport() {
  page?.classList.remove('is-keyboard-open');
  page?.style.removeProperty('--home-viewport-height');
  page?.style.removeProperty('--home-viewport-top');
}

function syncHomeViewport() {
  if (!page || !viewport) return;
  // Safari can shrink or pan only the visual viewport when the keyboard opens.
  // Ignore pinch zoom and keep the composer inside the visible rectangle.
  const composing = hero.dataset.view === 'home' && document.activeElement === input;
  if (!composing) keyboardBaseline = window.innerHeight;
  const keyboardOpen = composing && Math.abs(viewport.scale - 1) < .02 &&
    Math.max(keyboardBaseline, window.innerHeight) - viewport.height > 96;
  if (keyboardOpen) {
    page.classList.add('is-keyboard-open');
    page.style.setProperty('--home-viewport-height', `${viewport.height}px`);
    page.style.setProperty('--home-viewport-top', `${viewport.offsetTop}px`);
  } else {
    clearHomeViewport();
  }
}

input.addEventListener('focus', syncHomeViewport);
input.addEventListener('blur', clearHomeViewport);
window.addEventListener('resize', syncHomeViewport, { passive: true });
viewport?.addEventListener('resize', syncHomeViewport, { passive: true });
viewport?.addEventListener('scroll', syncHomeViewport, { passive: true });
const companionSticky = createCompanionSticky({ root: hero, companion: hero.querySelector('.mascot-companion') });
const heroMusic = createHeroMusicPicker({
  toggle: document.getElementById('heroMusicToggle'),
  panel: document.getElementById('heroMusicPanel'),
  wrap: hero.querySelector('.hero-music-wrap'),
});
const answerPanel = document.getElementById('guideAnswer');
const focusedQuestion = document.getElementById('askGuide');
const answerText = document.getElementById('answerText');
const chips = document.querySelector('.ask-chips');
const soundControl = document.querySelector('.mascot-sound');
const drawer = document.getElementById('tabDrawer');
const body = document.getElementById('drawerBody');
const title = document.getElementById('drawerTitle');

const tabs = [...document.querySelectorAll('.tab-btn')];
const sectionLabels = Object.fromEntries(tabs.map(button => [button.dataset.tab, button.textContent.trim()]));
const homeTitle = document.title;
let active = null, dispensed = null, selecting = false, pendingHistory = null, lastAnswerWidth = 0;
const sectionPortrait = document.getElementById('sectionPortrait');
const firewallMark = document.getElementById('firewallMark');
// Security has one featured card and three regular cards. With two columns
// the last row has room for artwork without adding a row or moving a card.
const portraitLayout = window.ResizeObserver && new window.ResizeObserver(entries => {
  const grid = entries[0]?.target;
  if (!sectionPortrait || active !== 'security' || !grid?.isConnected) return;
  const columns = window.getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/);
  const host = columns.length === 2 ? grid : drawer.querySelector('.section-return');
  if (sectionPortrait.parentElement !== host) host.append(sectionPortrait);
});
function showSectionPortrait(world = 'base') {
  if (!active || !sectionPortrait) return;
  const base = `assets/section-portraits/${world}/${active}`;
  if (sectionPortrait.getAttribute('src') === base + '.webp') return;
  sectionPortrait.hidden = false;
  sectionPortrait.srcset = `${base}.webp 256w, ${base}@3x.webp 960w`;
  sectionPortrait.src = base + '.webp';
}
window.addEventListener('portfolio-music-theme', () => {
  if (active) showSectionPortrait(getSpotifyPlayer(document).snapshot.theme?.effect);
});
sectionPortrait?.addEventListener('error', () => {
  if (!active) return;
  if (sectionPortrait.getAttribute('src')?.startsWith('assets/section-portraits/base/')) sectionPortrait.hidden = true;
  else showSectionPortrait();
});
const sectionQuestions = Object.fromEntries(Object.entries(SECTION_GUIDES).map(([section, guide]) =>
  [section, guide.questions.map(([, question]) => question)]));
const portfolioQuestions = [...new Set([...CHIPS.map(chip => chip.q), ...Object.values(sectionQuestions).flat()])];
const questionHistory = new Map();
let highlightedCard = null, highlightTimer = null;
let cancelReturnFocus;

// Visitors can select a section before the renderer or its models have loaded.
export function currentSectionDrink() {
  return active ? dispensed : null;
}

const navigation = createSectionHistory(window, Object.keys(SECTION_GUIDES), view => {
  closePhotoGalleryForRoute(document);
  pendingHistory = view;
  if (!selecting) void restoreHistory();
}, (section, anchor) => section && section === active ? captureReading(anchor) : null);
for (const event of ['toggle', 'input', 'change']) body.addEventListener(event, navigation.scheduleSave, true);

const readingGroups = '.entry-disclosure, .tl-item > details, .tl-topic-picker, .card-credits[data-compact], .resume-text';
function groupKey(group) {
  return (group.closest('[data-card-id]')?.dataset.cardId || '') + '/' + group.className;
}

function captureReading(anchor = document.activeElement) {
  const reading = { open: [...body.querySelectorAll(readingGroups)].filter(group => group.open).map(groupKey) };
  if (anchor?.matches('a[href]') && body.contains(anchor)) {
    reading.link = { card: anchor.closest('[data-card-id]')?.dataset.cardId, href: anchor.getAttribute('href') };
  }
  if (active === 'timeline') reading.filters = {
    year: body.querySelector('[data-year][aria-pressed="true"]')?.dataset.year,
    topic: body.querySelector('[data-filter][aria-pressed="true"]')?.dataset.filter,
    search: body.querySelector('#timelineSearch').value,
    order: body.querySelector('.tl-order select').value,
  };
  const zoom = body.querySelector('#resumeZoom');
  if (zoom) reading.zoom = zoom.value;
  const resumeScroll = body.querySelector('.resume-scroll');
  if (resumeScroll) reading.resumeScrollLeft = resumeScroll.scrollLeft;
  return reading;
}

function restoreReading(reading, card) {
  const open = new Set(reading.open);
  for (const group of body.querySelectorAll(readingGroups)) group.open = open.has(groupKey(group));
  const zoom = body.querySelector('#resumeZoom');
  if (zoom && [...zoom.options].some(option => option.value === reading.zoom)) {
    zoom.value = reading.zoom;
    zoom.dispatchEvent(new window.Event('change'));
  }
  const resumeScroll = body.querySelector('.resume-scroll');
  if (resumeScroll && Number.isFinite(reading.resumeScrollLeft) && reading.resumeScrollLeft >= 0) {
    resumeScroll.scrollLeft = reading.resumeScrollLeft;
  }
  const link = reading.link && [...body.querySelectorAll('a[href]')].find(anchor =>
    anchor.getAttribute('href') === reading.link.href && anchor.closest('[data-card-id]')?.dataset.cardId === reading.link.card);
  sectionStack.focusWithoutScroll(link || document.getElementById(`card-${active}-${card}`) || title);
}

const motion = () => scrollBehavior(window);
const answerReveal = createViewportReveal(
  window,
  () => (answerPanel.hidden ? null : answerPanel.getBoundingClientRect()),
  () => prefersReducedMotion(window),
);

function measureAnswer() {
  if (!answerPanel.hidden) {
    const width = answerPanel.getBoundingClientRect().width;
    if (width && width !== lastAnswerWidth) {
      lastAnswerWidth = width;
      const type = bubbleTypography(width * BUBBLE_SHAPE.faceWidth / BUBBLE_SHAPE.width);
      answerPanel.style.setProperty('--speech-font', BUBBLE_FONT);
      answerPanel.style.setProperty('--speech-body-size', `${type.body}px`);
      answerPanel.style.setProperty('--speech-title-size', `${type.title}px`);
      answerPanel.style.setProperty('--speech-padding', `${type.padding}px`);
      answerPanel.style.setProperty('--speech-rim', `${width * BUBBLE_SHAPE.frameInset / BUBBLE_SHAPE.width / 2}px`);
    }
  }
  const height = answerPanel.hidden ? 0 : Math.ceil(answerPanel.getBoundingClientRect().height);
  if (stage.dataset.answerHeight === String(height)) return;
  stage.dataset.answerHeight = String(height);
  stage.dispatchEvent(new window.CustomEvent('mascot-answer-layout', { detail: { height } }));
}

const answerSizeObserver = window.ResizeObserver ? new window.ResizeObserver(measureAnswer) : null;
if (answerSizeObserver) answerSizeObserver.observe(answerPanel);
else answerText.addEventListener('toggle', measureAnswer, true);
document.fonts?.ready.then(measureAnswer);

function clearAnswer() {
  answerReveal.cancel();
  const clear = () => {
    answerPanel.hidden = true;
    answerText.replaceChildren();
    hero.classList.remove('is-answering');
    answerPanel.bubbleCard = null;
    stage.dispatchEvent(new window.CustomEvent('mascot-answer-change'));
    measureAnswer();
  };
  if (answerPanel.hidden) clear();
  else sectionStack.setExpanded(hero, false, clear, stage);
  companionSticky.refresh(true);
  document.getElementById('questionIdea')?.setAttribute('aria-expanded', 'false');
  focusedQuestion.setAttribute('aria-expanded', 'false');
  guideStatus.textContent = '';
}

function setGuideBusy(busy, key) {
  const wasBusy = form.getAttribute('aria-busy') === 'true';
  if (busy) form.setAttribute('aria-busy', 'true');
  else form.removeAttribute('aria-busy');
  input.disabled = busy;
  submit.disabled = busy;
  document.getElementById('questionIdea').disabled = busy;
  if (busy) {
    input.placeholder = `Opening ${sectionLabels[key]}…`;
    guideStatus.textContent = `Opening ${sectionLabels[key]}. Questions unlock when it is ready.`;
  } else if (wasBusy) {
    input.placeholder = active ? 'Ask a question…' : 'Ask about my work…';
    guideStatus.textContent = '';
  }
}

function updateGuide() {
  resetConversation(active);
  clearAnswer();
  let ideaBtn = document.getElementById('questionIdea');
  if (!ideaBtn) {
    chips.innerHTML = '<button type="button" class="ask-chip question-idea" id="questionIdea" aria-controls="guideAnswer" aria-expanded="false"><span aria-hidden="true">↗</span> Random Question</button>';
    ideaBtn = document.getElementById('questionIdea');
    ideaBtn.addEventListener('click', () => askSuggestedQuestion('portfolio'));
  } else {
    ideaBtn.setAttribute('aria-expanded', 'false');
  }
  if (soundControl && soundControl.parentNode !== chips) chips.appendChild(soundControl);
  input.placeholder = active ? 'Ask a question…' : 'Ask about my work…';
  document.getElementById('companionHint').textContent = active
    ? 'A question? Ask me below.'
    : 'Pick a drink from the machine to explore.';
}

function removeRepeatedAnswerActions() {
  const links = new Map(Array.from(answerText.querySelectorAll('.speech-body a'), link => [link.getAttribute('href'), link]));
  const destinations = new Set(links.keys());
  for (const control of answerText.querySelectorAll('.guide-actions > *')) {
    const destination = control.hasAttribute('data-vending-back') ? '#/' : control.getAttribute('href') || '#/' + control.dataset.openTab;
    if (destinations.has(destination)) {
      const inline = links.get(destination);
      if (inline?.textContent === 'View details') inline.textContent = control.textContent;
      control.remove();
    } else {
      destinations.add(destination);
    }
  }
}

function ask(q, { fresh = false } = {}) {
  // Home selections own the speech slot until their section appears. Once a
  // section is already visible, its guide must stay usable during the short
  // presentation turn that continues after the drink handoff.
  const sceneBusy = selecting || window.__mascot?.vending?.busy || window.__mascot?.discard?.active;
  if ((!active && sceneBusy) || !q.trim()) return false;
  if (fresh) resetConversation(active);
  const card = answerQuestion(contextualQuestion(q, active), {
    drinkKey: dispensed,
    worldId: document.documentElement.dataset.musicTheme,
    player: getSpotifyPlayer(document).snapshot,
  });
  if (!card) return false;
  if (!active && document.documentElement.classList.contains('has-music-dock') &&
      window.matchMedia?.('(max-width: 600px) and (max-height: 740px)').matches) {
    getSpotifyPlayer(document).collapse();
  }
  sectionStack.setExpanded(hero, true, () => {
    const followups = (card.suggestions || []).slice(0, 2)
      .map(s => `<button type="button" data-question="${esc(s)}">${esc(s)}</button>`).join('');
    const actions = (card.actions || []).filter(a => a.card || a.tab !== active)
      .map(a => a.home
        ? `<button type="button" data-vending-back>${esc(a.label)}</button>`
        : a.tab && a.card
        ? `<a href="#/${encodeURIComponent(a.tab)}/${encodeURIComponent(a.card)}">${esc(a.label)}</a>`
        : a.tab
        ? `<button type="button" data-open-tab="${esc(a.tab)}">${esc(a.label)}</button>`
        : `<a href="${esc(a.href)}"${/^https?:/i.test(a.href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(a.label)}</a>`)
      .join('');
    answerText.innerHTML = `<div class="speech-heading"><span class="speech-tag">${esc(card.tag || 'Portfolio guide')}</span></div>
      <h2 id="answerTitle" tabindex="-1">${esc(card.title)}</h2>
      <p class="speech-body">${richBody(card.body)}</p>
      <div class="speech-footer">
        <p class="asked-question">${esc(q)}</p>
        <details class="answer-followups"><summary>Follow-ups</summary>
          <div class="guide-followups">${followups}</div>
          <div class="guide-actions">${actions}</div>
        </details>
      </div>`;
    removeRepeatedAnswerActions();
    const disclosure = answerText.querySelector('.answer-followups');
    if (!disclosure.querySelector('button, a[href]')) disclosure.remove();
    answerPanel.bubbleCard = { ...card, footer: `You asked: ${q}` };
    answerPanel.hidden = false;
    hero.classList.add('is-answering');
    stage.dispatchEvent(new window.CustomEvent('mascot-answer-change'));
    // Each reply has its own reading position, including replies opened from
    // a follow-up at the bottom of the previous answer.
    answerText.scrollTop = 0;
    measureAnswer();
  }, stage);
  companionSticky.refresh(true);
  document.getElementById('questionIdea').setAttribute('aria-expanded', 'true');
  focusedQuestion.setAttribute('aria-expanded', 'true');
  guideStatus.textContent = `${card.title}. ${bubblePlainText(card.body)}`;
  answerReveal.request();
  return true;
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const q = input.value.trim();
  if (!q || !ask(q)) return;
  input.value = '';
  sectionStack.focusWithoutScroll(document.getElementById('answerTitle'));
});

document.addEventListener('click', e => {
  if (e.target.closest('[data-vending-back]')) { closeDrawer(); return; }
  const qBtn = e.target.closest('[data-question]');
  if (qBtn && ask(qBtn.dataset.question)) {
    sectionStack.focusWithoutScroll(document.getElementById('answerTitle'));
  }
  const tabBtn = e.target.closest('[data-open-tab]');
  if (tabBtn) selectTab(tabBtn.dataset.openTab, tabBtn.dataset.openCard);
});

document.getElementById('closeAnswer').addEventListener('click', () => {
  clearAnswer();
  sectionStack.focusWithoutScroll(input);
});

hero.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.isComposing && !answerPanel.hidden) {
    e.preventDefault();
    e.stopPropagation();
    clearAnswer();
    sectionStack.focusWithoutScroll(input);
  }
});

tabs.forEach((btn, i) => {
  btn.id = `tab-${btn.dataset.tab}`;
  btn.setAttribute('aria-controls', 'tabDrawer');
  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', () => selectTab(btn.dataset.tab));
  btn.addEventListener('keydown', e => {
    const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length
      : e.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? tabs.length - 1 : null;
    if (next !== null) { e.preventDefault(); tabs[next].focus(); }
  });
});

updateGuide();

const compactCredits = window.matchMedia?.('(max-width: 600px), (pointer: coarse)');
compactCredits?.addEventListener?.('change', ({ matches }) => {
  for (const group of body.querySelectorAll('details.card-credits')) {
    const focused = document.activeElement;
    if (!matches) group.toggleAttribute('data-was-open', group.open);
    group.open = !matches || group.contains(focused) || group.hasAttribute('data-was-open');
    group.toggleAttribute('data-compact', matches);
    group.querySelectorAll('[role="img"][tabindex]').forEach(mark => { mark.tabIndex = matches ? -1 : 0; });
    if (!matches && focused === group.querySelector('summary')) {
      group.querySelector('.credit-list :is(a, [tabindex])')?.focus({ preventScroll: true });
    }
  }
});

function cardCredits(card) {
  const compact = compactCredits?.matches;
  const marks = [];
  const rows = [];
  for (const person of card.people || []) {
    const { name, role, avatar } = person;
    const url = profileUrl(person);
    const platform = person.url ? (person.profileLabel || (/linkedin\.com\//i.test(person.url) ? 'LinkedIn' : 'research page')) : 'GitHub';
    const initials = name.split(/\s+/).slice(0, 2).map(part => part[0]).join('');
    const mark = `<span class="person-face" aria-hidden="true"><span>${esc(initials)}</span>${avatar ? `<img src="${esc(avatar)}"${portraitSources(avatar)} alt="" width="108" height="108" loading="lazy" decoding="async">` : ''}</span>`;
    const label = esc(role ? `${name}, ${role}` : name);
    const credit = `${mark}<span class="credit-tooltip" aria-hidden="true"><strong>${esc(name)}</strong>${role ? `<span class="credit-role">${esc(role)}</span>` : ''}</span>`;
    rows.push(url
      ? `<a class="person-credit" href="${esc(url)}" target="_blank" rel="noreferrer" aria-label="${label} (${platform}; opens in a new tab)">${credit}</a>`
      : `<span class="person-credit" role="img" tabindex="${compact ? -1 : 0}" aria-label="${label}">${credit}</span>`);
    marks.push(mark);
  }
  if (!rows.length) return '';
  const label = esc(card.creditLabel || 'Credits');
  return `<details class="card-credits" aria-label="${label}" ${compact ? 'data-compact' : 'open'}><summary>${label} (${rows.length})<span class="credit-preview" aria-hidden="true">${marks.slice(0, 2).join('')}</span></summary><div class="credit-list"><span class="credit-caption" aria-hidden="true">${label}</span>${rows.join('')}</div></details>`;
}

function renderCards(cards) {
  body.innerHTML = `<div class="card-grid">${cards.map(c => {
    const profiles = new Set((c.people || []).map(profileUrl));
    return `<article class="info-card" id="card-${active}-${esc(c.id)}" data-card-id="${esc(c.id)}" tabindex="-1">
    <header class="work-heading"><div><h3>${esc(c.title)}</h3><p class="info-meta">${linkedPeople(c.meta, profiles)}</p></div>${cardVisual(c)}</header>
    ${c.image ? `<div class="game-cover">
      <img class="game-cover-scene" src="${esc(c.image.windup)}" alt="" loading="lazy" decoding="async">
      <img class="game-cover-title" src="${esc(c.image.src)}" alt="${esc(c.image.alt)}" width="${c.image.width}" height="${c.image.height}" loading="lazy" decoding="async">
    </div>` : ''}
    <p class="info-desc">${linkedPeople(c.desc, profiles)}</p>
    ${c.id === 'interactive-3d-portfolio' ? cabinetStudy() : c.id === 'breakbricks-roblox' ? breakbricksFigure() : ''}
    <div class="card-footer">${entryLinks(active, c)}
      ${c.tags?.length ? `<details class="entry-disclosure card-tags"><summary>Tags <span class="entry-count">(${c.tags.length})</span></summary><p>${esc(c.tags.join(', '))}</p></details>` : ''}
      ${cardCredits(c)}</div></article>`;
  }).join('')}</div>`;
  // Initials stay visible behind an unavailable image, without broken-image UI.
  body.querySelectorAll('.card-credits img').forEach(img => img.addEventListener('error', () => { img.hidden = true; }));
}

function cabinetStudy() {
  return `<figure class="cabinet-study"><a href="assets/gallery/cabinet-evolution.webp" data-gallery-photo aria-haspopup="dialog" aria-controls="photoAlbum" aria-label="Enlarge the three Blender cabinet designs">
    <img src="assets/gallery/cabinet-evolution.webp" srcset="assets/gallery/cabinet-evolution.webp 864w, assets/gallery/originals/cabinet-evolution.webp 1560w" sizes="auto, (max-width: 600px) 90vw, 400px" width="1560" height="870" loading="lazy" decoding="async" alt="Three cabinet builds: a mint prototype with large keys, a deeper cabinet with stocked shelves, and the red two-column design on the home screen.">
    <span aria-hidden="true">Enlarge ↗</span></a><figcaption>Moving the keys to one side of the cabinet made room to show the drinks behind glass.</figcaption></figure>`;
}

function renderResume(resume) {
  const count = resume.pages.length;
  const pagesHtml = resume.pages.map((p, i) =>
    `<figure><img src="${esc(p.image)}" alt="${esc(title.textContent)}, page ${i + 1}. Full text is available above." width="${p.width}" height="${p.height}" loading="lazy" decoding="async"/><figcaption>Page ${i + 1} of ${count}</figcaption></figure>`,
  ).join('');
  const transcriptHtml = resume.pages.map((p, i) =>
    `<h3>Page ${i + 1}</h3><div class="resume-transcript">${esc(p.text)}</div>`,
  ).join('');
  const relatedWork = resume.relatedWork?.length
    ? `<nav class="resume-related" aria-label="Supporting work">${linkGroup(resume.relatedWork, 'Explore the work')}</nav>`
    : '';
  body.innerHTML = `<section class="resume-viewer" aria-label="${esc(title.textContent)} viewer"><div class="resume-toolbar"><span>${count} ${count === 1 ? 'page' : 'pages'} · ${esc(resume.edition)}</span><label>Zoom <select id="resumeZoom"><option value="100">Fit width</option><option value="125">125%</option><option value="150">150%</option><option value="200">200%</option></select></label><a class="download-btn" href="${esc(resume.pdf)}" download>Download PDF ↓</a></div><details class="resume-text"><summary>Read resume as text</summary>${transcriptHtml}</details><p class="viewer-help">Zoom in for detail, then scroll sideways to read across the page.</p><div class="resume-scroll" tabindex="0" aria-label="Resume pages; scroll horizontally when zoomed"><div class="resume-pages">${pagesHtml}</div></div><p class="viewer-error" hidden>The page preview couldn’t load. Open the text version above or download the PDF.</p></section>`;
  body.querySelector('.resume-toolbar').insertAdjacentHTML('afterend', relatedWork);
  body.querySelector('#resumeZoom').addEventListener('change', e => {
    body.querySelector('.resume-pages').style.width = `${e.target.value}%`;
  });
  const viewerError = body.querySelector('.viewer-error');
  body.querySelectorAll('.resume-pages img').forEach(img =>
    img.addEventListener('error', () => { viewerError.hidden = false; }),
  );
}

async function selectTab(key, card = null) {
  if (selecting || !SECTION_GUIDES[key]) return;
  if (active === key) {
    navigation.record(key, dispensed || key, card);
    revealCard(key, card);
    return;
  }
  heroMusic.close();
  selecting = true;
  let guideLocked = false;
  try {
    if (!active) {
      clearAnswer();
      setGuideBusy(true, key);
      guideLocked = true;
      try { await window.__mascot?.vend?.(key); } catch {}
      dispensed = key;
    }
    if (!pendingHistory) {
      navigation.record(key, dispensed || key, card);
      openTab(key, card);
    }
  } finally {
    selecting = false;
    if (guideLocked) setGuideBusy(false);
    if (pendingHistory) void restoreHistory();
  }
}

function openTab(key, card = null, reading = null) {
  const data = key === 'activity' ? {} : TABS[key];
  if (!data) return;
  cancelReturnFocus?.();
  const wasOpen = !drawer.hidden;
  portraitLayout?.disconnect();
  active = key;
  // Leave the document reader and its toolbar full width. Leadership's dense
  // credit cards also leave a quieter spot next to the return control.
  const portraitHost = ['industry', 'research_resume', 'experience', 'security'].includes(key) ? '.section-return' : '.drawer-header';
  firewallMark.hidden = key !== 'security';
  if (!firewallMark.hidden && !firewallMark.hasAttribute('src')) firewallMark.src = 'assets/logos/windows-defender-firewall.webp';
  if (sectionPortrait) {
    sectionPortrait.loading = portraitHost === '.section-return' ? 'lazy' : 'eager';
    drawer.querySelector(portraitHost).append(sectionPortrait);
  }
  showSectionPortrait(getSpotifyPlayer(document).snapshot.theme?.effect);
  tabs.forEach(b => {
    const selected = b.dataset.tab === key;
    b.classList.toggle('active', selected);
    b.setAttribute('aria-expanded', String(selected));
  });
  title.textContent = sectionLabels[key];
  document.title = `${sectionLabels[key]} · Matthew Ngoy`;
  document.getElementById('drinkBadge').textContent = `${DRINKS[dispensed || key].name} / ${sectionLabels[key]}`;
  document.getElementById('sectionIntro').textContent = SECTION_GUIDES[key].intro;
  document.getElementById('readSection').textContent = `Read ${sectionLabels[key]} ↓`;

  if (key === 'activity') void renderActivity(body);
  else if (data.resume) renderResume(data.resume);
  else if (data.isTimeline) renderTimeline(body, reading?.filters, navigation.saveReading);
  else renderCards(data.cards);

  drawer.hidden = false;
  if (key === 'security') portraitLayout?.observe(body.querySelector('.card-grid'));
  hero.dataset.view = 'section';
  hero.dataset.section = key;
  syncHomeViewport();
  if (wasOpen && body.animate && !prefersReducedMotion(window)) {
    body.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  }
  updateGuide();
  window.__mascot?.setView?.(key);
  sectionStack.refresh();
  if (reading) {
    if (card) resetConversation(key, card);
    restoreReading(reading, card);
    return;
  }
  sectionStack.focusWithoutScroll(title);
  if (card) revealCard(key, card);
  else scrollToSectionTop();
}

// Phones stack the companion above the page, so there the page itself is the top.
function scrollToSectionTop() {
  scrollToStackTarget(matchMedia('(max-width: 760px)').matches ? drawer : hero, motion());
}

function revealCard(key, card) {
  let target = card && document.getElementById(`card-${key}-${card}`);
  // A timeline hash must also work after the visitor filtered that entry out.
  if (!target && key === 'timeline' && TIMELINE.some(item => item.id === card)) {
    renderTimeline(body, undefined, navigation.saveReading);
    target = document.getElementById(`card-${key}-${card}`);
  }
  if (!target) {
    sectionStack.focusWithoutScroll(title);
    scrollToStackTarget(drawer, motion());
    return;
  }
  if (key === 'timeline') {
    const story = target.querySelector('details');
    if (story) story.open = true;
  }
  resetConversation(key, card);
  sectionStack.focusWithoutScroll(target);
  // scroll-margin includes the toolbar's actual wrapped height on small phones.
  const toolbar = drawer.querySelector('.section-toolbar');
  const sticky = window.getComputedStyle(toolbar).position === 'sticky';
  const offset = sticky ? toolbar.offsetHeight + 28 : 20;
  target.style.scrollMarginTop = `${offset}px`;
  // A URL identifies a destination, so arrive immediately. A long smooth
  // scroll can outlive the highlight or a visitor's next Back/Forward action.
  window.scrollTo({ top: Math.max(0, window.scrollY + target.getBoundingClientRect().top - offset), behavior: 'instant' });
  window.clearTimeout(highlightTimer);
  highlightedCard?.removeAttribute('data-route-highlight');
  highlightedCard = target;
  target.setAttribute('data-route-highlight', '');
  highlightTimer = window.setTimeout(() => target.removeAttribute('data-route-highlight'), 1600);
}

function restoreVendingFocus(key) {
  const target = document.getElementById(`tab-${key}`);
  if (!target) return;
  const closedMenu = target.closest('details.home-selections:not([open])');
  if (closedMenu) closedMenu.open = true;
  sectionStack.focusWithoutScroll(target);
  if (document.activeElement === target) return;

  // A fast Back can land during the last part of the vending animation.
  // Give keyboard users an available home control until the key is enabled.
  const fallback = document.getElementById('heroMusicToggle');
  sectionStack.focusWithoutScroll(fallback);
  if (!target.disabled) return;
  const observer = new window.MutationObserver(() => {
    if (target.disabled) return;
    const stillWaiting = !active && document.activeElement === fallback;
    cancel();
    if (stillWaiting) sectionStack.focusWithoutScroll(target);
  });
  function cancel() {
    observer.disconnect();
    document.removeEventListener('keydown', cancel, true);
    document.removeEventListener('pointerdown', cancel, true);
    fallback.removeEventListener('blur', cancel);
    cancelReturnFocus = undefined;
  }
  cancelReturnFocus = cancel;
  observer.observe(target, { attributes: true, attributeFilter: ['disabled'] });
  document.addEventListener('keydown', cancel, true);
  document.addEventListener('pointerdown', cancel, true);
  fallback.addEventListener('blur', cancel);
}

function closeDrawer(record = true) {
  cancelReturnFocus?.();
  portraitLayout?.disconnect();
  if (record) navigation.record(null, null);
  heroMusic.close();
  const previous = active || dispensed;
  active = null;
  dispensed = null;
  drawer.hidden = true;
  body.replaceChildren();
  document.title = homeTitle;
  hero.dataset.view = 'home';
  delete hero.dataset.section;
  clearHomeViewport();
  tabs.forEach(b => {
    b.classList.remove('active');
    b.setAttribute('aria-expanded', 'false');
  });
  updateGuide();
  window.__mascot?.setView?.('home');
  sectionStack.refresh();
  restoreVendingFocus(previous);
}

// History restores the held drink directly without replaying the walk.
async function restoreHistory() {
  if (selecting || !pendingHistory) return;
  const view = pendingHistory;
  pendingHistory = null;
  selecting = true;
  try {
    if (view.section) {
      if (dispensed !== view.drink) {
        clearAnswer();
        try { await window.__mascot?.vend?.(view.drink, { immediate: true }); } catch {}
        dispensed = view.drink;
      }
      if (!pendingHistory) {
        if (active === view.section && !view.reading) revealCard(view.section, view.card);
        else openTab(view.section, view.card, view.reading);
      }
    } else {
      closeDrawer(false);
    }
    if (!pendingHistory && view.scroll) window.scrollTo({ left: view.scroll.x, top: view.scroll.y, behavior: 'instant' });
  } finally {
    selecting = false;
    if (pendingHistory) void restoreHistory();
  }
}

function askSuggestedQuestion(scope) {
  const themed = document.documentElement.dataset.musicTheme;
  const questions = scope === 'portfolio' && themed ? [...portfolioQuestions, 'What is the frog wearing?']
    : scope === 'portfolio' ? portfolioQuestions : sectionQuestions[scope];
  if (!questions) return;
  const history = questionHistory.get(scope) || { seen: new Set(), last: null };
  if (questions.every(q => history.seen.has(q))) history.seen.clear();
  const choices = questions.filter(q => !history.seen.has(q) && (questions.length === 1 || q !== history.last));
  const question = choices[Math.floor(Math.random() * choices.length)];
  if (!ask(question, { fresh: true })) return;
  history.seen.add(question);
  history.last = question;
  questionHistory.set(scope, history);
  sectionStack.focusWithoutScroll(document.getElementById('answerTitle'));
}
focusedQuestion.addEventListener('click', () => askSuggestedQuestion(active));
// WebKit may focus a scrollable ancestor of the control being tapped. Moving
// it between mousedown and mouseup sends the click to a different element.
let pressedDrawerTarget = null;
drawer.addEventListener('mousedown', event => {
  pressedDrawerTarget = event.button === 0 ? event.target : null;
}, true);
document.addEventListener('mouseup', () => { pressedDrawerTarget = null; }, true);
drawer.addEventListener('focusin', event => {
  if (pressedDrawerTarget && event.target.contains(pressedDrawerTarget)) return;
  const toolbar = drawer.querySelector('.section-toolbar');
  if (toolbar.contains(event.target)) return;
  const rect = event.target.getBoundingClientRect();
  const edge = toolbar.getBoundingClientRect().bottom;
  if (rect.bottom > 0 && rect.top < edge + 12) event.target.scrollIntoView({ behavior: 'instant', block: 'center' });
});
document.getElementById('readSection').addEventListener('click', () => {
  sectionStack.focusWithoutScroll(title);
  scrollToStackTarget(drawer, motion());
});
// The end of a long section leads back to where it opened.
document.getElementById('sectionTop').addEventListener('click', () => {
  sectionStack.focusWithoutScroll(title);
  scrollToSectionTop();
});

// Restore the initial route as soon as the native controls exist.
hero.querySelector('.experience-shell')?.removeAttribute('inert');
document.documentElement.dataset.portfolioBoot = 'ready';
createInteractionHints({
  doc: document,
  win: window,
  root: hero,
  isBusy: () => selecting || window.__mascot?.vending?.busy || window.__mascot?.discard?.active,
});
const loadingMenu = hero.querySelector('.home-selections');
window.setTimeout(() => {
  if (loadingMenu.querySelector('nav')) loadingMenu.classList.add('slow-scene');
}, 4000);
queueMicrotask(() => navigation.start());
