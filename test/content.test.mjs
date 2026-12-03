import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMELINE, TIMELINE_GROUPS, TABS, PROFILE, BUBBLE_INDEX } from '../src/content.js';

const entry = id => TIMELINE.find(item => item.id === id);

test('timeline metadata preserves actual calendar precision and valid ranges', () => {
  assert.equal(new Set(TIMELINE.map(item => item.id)).size, TIMELINE.length);
  for (const item of TIMELINE) {
    assert.match(item.id, /^[a-z0-9-]+$/);
    assert.ok(TIMELINE_GROUPS[item.group], `${item.id} has a valid filter group`);
    assert.equal(Number(item.dateTime.slice(0, 4)), item.year);
    const pattern = { day: /^\d{4}-\d{2}-\d{2}$/, month: /^\d{4}-\d{2}$/, season: /^\d{4}$/ }[item.datePrecision];
    assert.ok(pattern, `${item.id} declares its precision`);
    assert.match(item.dateTime, pattern);
    if (item.dateEnd) {
      assert.match(item.dateEnd, pattern);
      assert.ok(item.dateEnd >= item.dateTime, `${item.id} range cannot run backward`);
    }
    for (const value of [item.dateTime, item.dateEnd].filter(Boolean)) {
      if (item.datePrecision === 'day') assert.equal(new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10), value);
    }
    assert.doesNotMatch(item.date, /\?/);
  }
  assert.equal(entry('upe-induction').dateTime, '2026');
  assert.equal(entry('upe-induction').date, 'Spring 2026');
  assert.equal(entry('fall-internship').dateTime, '2026-09');
  assert.equal(entry('fall-internship').dateEnd, undefined);
});

test('conference schedules are distinguished from undocumented attendance days', () => {
  const gmis = entry('gmis-2025');
  assert.equal(gmis.dateTime, '2025-10-02');
  assert.equal(gmis.dateEnd, '2025-10-04');
  assert.match(gmis.dateNote, /presentation day not recorded/);
  assert.match(gmis.link, /2025-gmis-conference/);
  const pycon = entry('pycon-2024');
  assert.equal(pycon.dateTime, '2024-05-15');
  assert.equal(pycon.dateEnd, '2024-05-23');
  assert.match(pycon.dateNote, /personal attendance dates are not recorded/);
  const position = id => TIMELINE.findIndex(item => item.id === id);
  assert.ok(position('ifwy-seoul') < position('gmis-2025'));
  assert.ok(position('gmis-2025') < position('ifwy-cornell'));
  assert.ok(position('iuse-2025') < position('spyder-verse'));
  assert.ok(position('summer-internship') < position('steam-camp'));
});

test('public cards keep research roles, uncertain outcomes and program identity accurate', () => {
  assert.equal(PROFILE.name, 'Matthew Ngoy');
  assert.equal(PROFILE.degree, 'B.S. Computer Science (Cybersecurity Option)');
  assert.match(BUBBLE_INDEX.about[0].body, /expect to graduate/);
  const cards = Object.values(TABS).flatMap(tab => tab.cards || []);
  assert.doesNotMatch(JSON.stringify(cards), /Scholars\? Academy| \? |2026\?present/);
  const study = cards.find(card => card.title === 'HadAgent verification study').desc;
  assert.match(study, /I directed AI-run tests on a local copy/);
  assert.match(study, /70 of 78 synthetic submissions.*below the required score/);
  assert.match(study, /separate baseline using a real model.*first author later reported a fix.*Independent verification of that fix remains open/);
  assert.match(cards.find(card => card.title === 'Debate Coach').desc, /I helped fine-tune/);
  assert.match(cards.find(card => card.title === 'Open-source contributions').desc, /closed without merging/);
  assert.match(entry('ifwy-seoul').org, /UNRISD, MBC & Hanyang University/);
  assert.match(entry('spyder-verse').dateNote, /Repository creation date/);
  const radioCard = TABS.security.cards.find(card => card.title.includes('C.Y.B.E.R. Talk'));
  assert.equal(radioCard.link, 'https://youtu.be/LNMHbW2NS_8');
  assert.ok(radioCard.links.some(l => l.href.endsWith('/center-cybersecurity-5')));
  assert.equal(entry('radio-2026').link, 'https://youtu.be/LNMHbW2NS_8');
  assert.ok(entry('radio-2026').links.some(l => l.href.endsWith('/center-cybersecurity-5')));
  assert.equal(entry('summer-internship').link, 'https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-1');
  assert.ok(entry('summer-internship').links.some(l => l.href.includes('nonprofit-organizations')));
});
