import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { TABS, TIMELINE } from '../src/content.js';
import { cardVisual, timelineVisual } from '../src/section-visuals.js';

const cards = Object.values(TABS).flatMap(section => section.cards || []);

test('the research card names CRA and distinguishes the program course from the host showcase', () => {
  const research = cardVisual(cards.find(card => card.id === 'debate-coach'));
  assert.match(research, /aria-label="Computing Research Association · UR2PhD \(opens in a new tab\)"/);
  assert.match(research, /href="https:\/\/cra\.org\/ur2phd\/"/);
  assert.match(research, /src="assets\/logos\/cra\.svg"/);
  assert.match(timelineVisual('ur2phd-showcase'), /src="assets\/logos\/cra\.svg"/);
  assert.match(timelineVisual('debate-coach'), /src="assets\/logos\/ur2phd\.webp"/);
  assert.equal(cardVisual(cards.find(card => card.id === 'verifiable-llm-inference-survey')), '');
});

test('timeline issuers stay decorative except explicit partner links, and their files resolve', () => {
  const marks = TIMELINE.map(event => [event.id, timelineVisual(event.id)]).filter(([, markup]) => Boolean(markup));
  for (const [id, markup] of marks) {
    assert.match(markup, /aria-hidden="true"/);
    assert.match(markup, /alt=""/);
    if (id === 'gmis-2025' || id === 'gmis-2026') {
      assert.match(markup, /<a\b[^>]*href="https:\/\/cahsi\.org\/"/);
    } else {
      assert.doesNotMatch(markup, /<a\b/);
    }
  }
  for (const markup of [...marks.map(([, value]) => value), ...cards.map(cardVisual)]) {
    for (const [file] of markup.matchAll(/assets\/logos\/[\w./-]+/g)) {
      assert.ok(existsSync(new URL('../' + file, import.meta.url)), file);
    }
  }
  assert.match(timelineVisual('upe-induction'), /hires\/upe-key.webp 1680w/);
  assert.match(timelineVisual('lsamp-scholar-selection'), /hires\/gs-lsamp.webp 284w/);
  assert.match(timelineVisual('deloitte-cyber-simulation'), /deloitte\.svg/);
  assert.match(timelineVisual('deans-list-fall-2023'), /kean-university\.svg/);
  assert.match(timelineVisual('github-introduction-2026'), /microsoft-learn-github\.svg/);
  assert.match(timelineVisual('pycon-2024'), /pycon-2024\.svg/);
});

test('GMiS research and timeline entries keep the conference mark beside linked CAHSI context', () => {
  const genZ = cards.find(card => card.id === 'where-is-gen-z-living');
  const adaptive = cards.find(card => card.id === 'adaptive-learning-with-llms');
  for (const card of [genZ, adaptive]) {
    const markup = cardVisual(card);
    assert.match(markup, /class="work-mark-set"/);
    assert.equal((markup.match(/<a\b/g) || []).length, 2, 'both organizations retain their own link');
    assert.match(markup, /src="assets\/logos\/gmis\.webp"/);
    assert.match(markup, /src="assets\/logos\/cahsi-current-dark\.webp"/);
    assert.match(markup, /href="https:\/\/cahsi\.org\/"/);
    assert.match(markup, /Computing Alliance of Hispanic-Serving Institutions \(CAHSI\)/);
  }

  for (const id of ['gmis-2025', 'gmis-2026']) {
    const markup = timelineVisual(id);
    assert.match(markup, /class="work-mark-set milestone-mark-set"/);
    assert.equal((markup.match(/class="work-mark milestone-mark/g) || []).length, 2);
    assert.match(markup, /href="https:\/\/cahsi\.org\/"/);
  }

  assert(genZ.tags.includes('CAHSI Travel Scholar'));
  assert(adaptive.tags.includes('GMiS 2025 · CAHSI academic host'));
  assert.doesNotMatch(adaptive.tags.join(' '), /scholar/i);
  const gmis2025 = TIMELINE.find(event => event.id === 'gmis-2025');
  assert.match(gmis2025.org, /CAHSI academic host/);
  assert.doesNotMatch(`${gmis2025.title} ${gmis2025.org} ${gmis2025.desc}`, /travel scholar/i);
});

test('co-mark CSS keeps both identities side by side and lets narrow cards use the full width', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /\.portfolio-page \.work-mark-set\s*\{[^}]*display:\s*flex[^}]*width:\s*min\(46%, 21rem\)/s);
  assert.match(html, /\.work-mark-set \.work-mark\s*\{[^}]*flex:\s*var\(--mark-ratio, 1\) 1 0/s);
  assert.match(html, /@container work-card \(max-width: 24rem\)[\s\S]*?\.work-heading \.work-mark-set\s*\{[^}]*width:\s*min\(100%, 21rem\)/);
  assert.match(html, /\.milestone-mark-set\s*\{[^}]*display:\s*flex[^}]*width:\s*min\(100%, 20rem\)/s);
});
