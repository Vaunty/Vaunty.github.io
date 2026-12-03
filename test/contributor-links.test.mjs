import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { TIMELINE, TABS } from '../src/content.js';
import { richText } from '../src/rich-text.js';

test('people mentioned in a guide story have the same profile as their credits', () => {
  const sample = JSDOM.fragment(richText('**Demetrius Hernandez**, AJ Bayate, Marvin Ayala and [John C. Raue](#/experience/well-program). <img src=x>'));
  assert.deepEqual([...sample.querySelectorAll('a')].map(link => link.getAttribute('href')), [
    'https://github.com/demetrius-hernandez', 'https://github.com/abayate', 'https://github.com/itsnotmarvin', '#/experience/well-program',
  ]);
  assert.equal(sample.querySelectorAll('a a, img').length, 0);
  assert.equal(sample.querySelector('strong a').rel, 'noopener noreferrer');
});

test('NextGen leadership, membership and repository work carry distinct credits and date precision', () => {
  const club = TABS.experience.cards.find(card => card.id === 'nextgen-cyber');
  const project = TABS.projects.cards.find(card => card.id === 'cougarctf-2027');
  assert.deepEqual(club.people.filter(person => person.role === 'Vice president').map(person => person.name), ['Matthew Ngoy','Sherwin Prince']);
  assert.equal(club.people.find(person => person.name === 'Marvin Ayala').role, 'Secretary and treasurer');
  assert.equal(club.people.length, 8);
  assert.ok(club.people.every(person => person.github || person.url?.startsWith('https://')));
  assert.equal(project.people.length, 3);
  assert.deepEqual(project.people.map(person => person.github), ['Vaunty','abayate','itsnotmarvin']);
  assert.match(project.desc, /NextGen Cyber’s CougarCTF/);
  const milestone = id => TIMELINE.find(event => event.id === id);
  assert.equal(milestone('nextgen-vice-president').dateTime, '2026-12');
  assert.equal(milestone('nextgen-membership').dateTime, '2025-10-22');
  assert.equal(milestone('nextgen-vice-president').link, club.link);
});
