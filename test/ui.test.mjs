import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { TABS } from '../src/content.js';
import { SECTION_GUIDES } from '../src/section-guide.js';
import { linkedinPostsFor } from '../src/linkedin-posts.js';
import { createSectionStack } from '../src/stack-sections.js';

const settle = () => new Promise(resolve => setImmediate(resolve));

test('Vending selections open inline pages; the companion answers only explicit, contextual questions', async t => {
  const dom = new JSDOM(await readFile(new URL('../index.html', import.meta.url), 'utf8'), { url: 'https://vaunty.github.io' });
  const previous = Object.fromEntries(['window', 'document', 'matchMedia', 'fetch'].map(key => [key, globalThis[key]]));
  t.after(() => {
    dom.window.close();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.matchMedia = () => ({ matches: true });
  globalThis.fetch = async () => ({ ok: false });
  let scrolls = 0, unsolicitedBubbles = 0, finishVend;
  const views = [], vends = [];
  let lastScrollTarget;
  dom.window.HTMLElement.prototype.scrollIntoView = function () { scrolls++; lastScrollTarget=this; };
  window.__mascot = {
    setView: view => views.push(view),
    vend: key => { vends.push(key); return new Promise(resolve => { finishVend = resolve; }); },
    showAnswer: () => { unsolicitedBubbles++; },
    showTabTopic: () => { unsolicitedBubbles++; },
  };
  await import('../src/site-ui.js');

  const hero = document.getElementById('hero');
  const stage = document.querySelector('.mascot-stage');
  const panel = document.getElementById('tabDrawer');
  const answer = document.getElementById('guideAnswer');
  const input = document.getElementById('mascotAskInput');
  const form = document.getElementById('mascotAskForm');
  const submit = form.querySelector('.ask-submit');
  let answerHeight = 188;
  answer.getBoundingClientRect = () => ({ height: answerHeight });
  const answerLayouts = [];
  stage.addEventListener('mascot-answer-layout', event => answerLayouts.push(event.detail.height));
  const ask = question => {
    input.value = question;
    form.dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  };
  assert.deepEqual([...document.querySelectorAll('dialog')].map(node => node.id), ['photoAlbum']);
  assert.equal(document.querySelector('dialog[open]'), null);
  assert.equal(document.querySelectorAll('nav.tabs .tab-btn').length, 8);
  assert.equal(hero.dataset.view, 'home');
  assert.equal(panel.hidden, true);
  assert.equal(answer.hidden, true);
  assert.equal(answer.parentElement, stage, 'The answer occupies the existing speech slot inside the scene');
  assert(answer.classList.contains('mascot-speech'));
  assert(stage.closest('.mascot-companion'), 'The bubble stays inside the model white zone');
  assert.equal(stage.dataset.answerHeight, '0', 'A hidden answer reserves no extra scene space');
  window.__mascot.discard = { active: true };
  ask('What are your projects?');
  assert.equal(input.value,'What are your projects?','A question submitted during disposal is not erased');
  document.getElementById('questionIdea').click();
  assert.equal(answer.hidden, true, 'Back disposal cannot be interrupted by a new speech bubble');
  window.__mascot.discard.active = false;
  window.__mascot.vending = { busy: true };
  ask('What are your projects?');
  assert.equal(answer.hidden, true, 'The whole selection animation keeps the answer hidden');
  assert.equal(input.value,'What are your projects?','A question submitted during selection is not erased');
  window.__mascot.vending.busy = false;

  document.querySelector('[data-tab="research"]').click();
  assert.deepEqual(vends, ['research']);
  assert.equal(hero.dataset.view, 'home', 'Wait for the drink handoff before opening the page');
  assert.equal(form.getAttribute('aria-busy'), 'true');
  assert.equal(input.disabled, true, 'The composer cannot accept a question that the handoff would erase');
  assert.equal(submit.disabled, true);
  assert.equal(document.getElementById('questionIdea').disabled, true);
  assert.match(document.getElementById('guideStatus').textContent, /Opening Research.*Questions unlock/);
  finishVend();
  await settle();
  assert.equal(hero.dataset.view, 'section');
  assert.equal(document.querySelector('dialog[open]'), null, 'A vending selection opens its section inline');
  assert.equal(hero.dataset.section, 'research');
  assert.equal(document.getElementById('drawerTitle').textContent,'Research','The reading destination matches its selection label');
  assert.equal(lastScrollTarget,panel,'Phone navigation reveals the reading destination, not the companion above it');
  assert.equal(document.activeElement,document.getElementById('drawerTitle'));
  assert.equal(panel.hidden, false);
  assert.equal(form.hasAttribute('aria-busy'), false);
  assert.equal(input.disabled, false);
  assert.equal(submit.disabled, false);
  assert.equal(document.getElementById('questionIdea').disabled, false);
  assert.equal(input.value, 'What are your projects?', 'A draft written before dispensing survives the handoff');
  assert(hero.contains(panel), 'Reading happens inside the existing hero window');
  assert.equal(document.querySelector('.mascot-stage'), stage, 'Retain the actual WebGL stage');
  assert.equal(answer.hidden, true, 'Opening a section must not create an answer');
  assert.equal(unsolicitedBubbles, 0);
  assert.match(document.getElementById('drinkBadge').textContent, /Brew.*Research/);
  assert.equal(document.querySelectorAll('.ask-chip').length, 1);
  assert.match(document.querySelector('.ask-chips').textContent, /Random Question/);
  window.__mascot.vending.busy = true;
  document.getElementById('askGuide').click();
  assert.equal(answer.hidden, false, 'The visible section guide remains usable during the final presentation turn');
  document.getElementById('closeAnswer').click();
  window.__mascot.vending.busy = false;
  assert.equal(document.querySelector('.mascot-sound').parentElement, document.querySelector('.ask-chips'), 'Sound remains beside the single question control');
  assert.equal(document.getElementById('questionIdea').getAttribute('aria-controls'), 'guideAnswer');
  const beforeAsk = scrolls;
  input.value = 'What is this?';
  submit.focus();
  submit.click();
  assert.equal(answer.hidden, false);
  assert.equal(document.activeElement.id, 'answerTitle', 'The Ask button moves focus to the new answer');
  assert(hero.classList.contains('is-answering'), 'WebGL can hide its default bubble while this answer is visible');
  assert.equal(stage.dataset.answerHeight, '188');
  assert.equal(answerLayouts.at(-1), 188, 'Framing receives the measured full answer body height');
  assert.equal(document.getElementById('questionIdea').getAttribute('aria-expanded'), 'true');
  assert.match(document.getElementById('answerText').textContent, /Research across AI and data/);
  assert.equal(scrolls, beforeAsk, 'An answer must not scroll the document');
  answerHeight = 420;
  ask('What did you contribute to Debate Coach?');
  assert.equal(stage.dataset.answerHeight, '420', 'A longer answer updates the existing anchored slot');
  assert.equal(document.querySelectorAll('#answerText h2').length, 1, 'Keep only the latest full answer');
  assert.match(document.getElementById('answerText').textContent, /My part in Debate Coach/);
  assert.equal(answer.bubbleCard.title,'My part in Debate Coach','The same answer is supplied to the 3D texture renderer');
  const researchFollowups = answer.querySelector('details.answer-followups');
  assert.equal(researchFollowups.querySelector('summary').textContent, 'Follow-ups');
  assert.equal(researchFollowups.open, false, 'Each answer starts with its follow-ups collapsed');
  assert(researchFollowups.querySelector('[data-question]'));
  assert(answer.querySelector('.speech-body a[href]'), 'Inline sources remain in the visible reply');
  assert.equal(scrolls, beforeAsk);
  document.getElementById('closeAnswer').click();
  assert.equal(answer.hidden, true);
  assert.equal(hero.classList.contains('is-answering'), false);
  assert.equal(stage.dataset.answerHeight, '0');
  assert.equal(answerLayouts.at(-1), 0, 'Closing removes the old answer height before restoring framing');
  assert.equal(document.getElementById('questionIdea').getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, input);
  const focusedButton = document.getElementById('askGuide');
  assert.equal(focusedButton.textContent.trim(), 'Focused Question');
  assert.equal(focusedButton.getAttribute('aria-controls'), 'guideAnswer');
  input.value = 'My draft question';
  focusedButton.click();
  assert.equal(document.activeElement.id, 'answerTitle');
  assert.equal(answer.hidden, false);
  assert.equal(focusedButton.getAttribute('aria-expanded'), 'true');
  assert.equal(input.value, 'My draft question', 'A suggestion preserves the visitor’s unfinished question');
  assert(SECTION_GUIDES.research.questions.some(([, q]) => q === document.querySelector('.asked-question').textContent));

  window.matchMedia = query => ({ matches: query === '(pointer: coarse)' });
  input.focus();
  ask('Tell me about PocketWatch');
  assert.equal(document.activeElement.id, 'answerTitle', 'A phone submission releases the composer and focuses the reply');
  const answerText = document.getElementById('answerText');
  answerText.scrollTop = 180;
  const followups = answerText.querySelector('details.answer-followups');
  followups.querySelector('summary').click();
  assert.equal(followups.open, true);
  followups.querySelector('[data-question]').click();
  assert.equal(answerText.scrollTop, 0, 'A follow-up opens at the beginning even after scrolling the previous reply');
  assert.equal(document.activeElement.id, 'answerTitle');
  assert.equal(answerText.querySelector('details.answer-followups').open, false);
  ask('Show me LinkedIn posts about Sonder');
  assert.equal(answerText.querySelectorAll('.speech-body a[href*="linkedin.com"]').length, 1);
  assert.equal(answerText.querySelectorAll('details:not([open]) .guide-actions a').length, linkedinPostsFor('projects', 'sonder').length - 1);
  ask('Show me LinkedIn posts about PocketWatch');
  const continuingFollowups = answerText.querySelector('details.answer-followups');
  assert(continuingFollowups, 'Every answer keeps a next-question path available');
  assert(continuingFollowups.querySelector('[data-question]'), 'The continuing path is another guide question, not only a navigation action');
  assert(answerText.querySelector('.speech-body a[href="#/projects/pocketwatch"]'));
  delete window.matchMedia;
  input.focus();
  input.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert.equal(answer.hidden,true,'Escape closes a typed answer while focus remains in the chat field');
  document.getElementById('questionIdea').click();
  document.getElementById('questionIdea').focus();
  document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert.equal(answer.hidden,true,'Escape closes a suggested answer from the same control that opened it');
  assert.equal(document.activeElement,input,'Dismissing returns keyboard focus to the question field');

  ask('Show me your industry resume');
  const resumeControl = document.querySelector('#answerText a[href="#/industry"], #answerText [data-open-tab="industry"]');
  resumeControl.click();
  await settle();
  assert.equal(hero.dataset.section, 'industry');
  assert.deepEqual(vends, ['research'], 'In-page assistant navigation must not dispense another drink');
  assert.match(document.getElementById('drinkBadge').textContent, /Witches Brew.*Industry/, 'The badge keeps the drink actually held while following an answer link');
  assert.equal(answer.hidden, true, 'Navigation clears the previous answer and conversation');
  assert(document.querySelector('.resume-viewer'));
  assert(document.querySelector('.resume-text').compareDocumentPosition(document.querySelector('.resume-scroll'))&dom.window.Node.DOCUMENT_POSITION_FOLLOWING,'Text alternative comes before image pages');
  focusedButton.click();
  assert.equal(answer.hidden, false, 'Both question buttons use the same speech bubble as typed answers');
  assert.equal(answer.parentElement, stage);
  const asked = () => document.querySelector('.asked-question').textContent;
  const industryQuestions = SECTION_GUIDES.industry.questions.map(([, q]) => q);
  const suggestions = [asked()];
  while (suggestions.length < industryQuestions.length) {
    focusedButton.click();
    suggestions.push(asked());
  }
  assert.deepEqual(new Set(suggestions), new Set(industryQuestions), 'Each section question appears before the next cycle');
  focusedButton.click();
  assert.notEqual(asked(), suggestions.at(-1), 'The first question of a new cycle also changes');
  // One more distinct question than the industry résumé section holds must
  // come from elsewhere in the portfolio-wide pool, whatever the shuffle order.
  const random = new Set();
  for (let i = 0; i <= industryQuestions.length; i++) {
    document.getElementById('questionIdea').click();
    random.add(asked());
  }
  assert.equal(random.size, industryQuestions.length + 1);
  assert([...random].some(q => !suggestions.includes(q)));

  input.value = 'Go home';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  const guideBack = answer.querySelector('[data-vending-back]');
  assert.equal(guideBack?.textContent, 'Back to vending machine');
  guideBack.click();
  assert.equal(hero.dataset.view, 'home');
  assert.equal(hero.dataset.section, undefined);
  assert.equal(panel.hidden, true);
  assert.equal(answer.hidden, true);
  assert.equal(document.activeElement.id, 'tab-industry');
  assert.equal(views.at(-1), 'home');

  // Without WebGL or an animation hook, all eight choices still work.
  delete window.__mascot;
  for (const key of ['timeline', 'projects', 'research', 'security', 'experience', 'industry', 'research_resume', 'activity']) {
    document.querySelector(`[data-tab="${key}"]`).click();
    await settle();
    assert.equal(hero.dataset.section, key);
    assert(document.getElementById('drawerBody').children.length > 0);
    assert.equal(answer.hidden, true);
    focusedButton.click();
    assert(SECTION_GUIDES[key].questions.some(([, q]) => q === asked()), `Focused Question follows ${key}`);
    assert(!['missing', 'clarify', 'fallback'].includes(answer.bubbleCard.behavior));
    document.getElementById('closeAnswer').click();
    assert.equal(document.querySelectorAll('.ask-chip').length, 1);
    for (const card of panel.querySelectorAll('[data-card-id]')) {
      const destinations = [...card.querySelectorAll('a[href]')].map(a => a.href.replace(/\/$/, ''));
      assert.equal(new Set(destinations).size, destinations.length, `Repeated link in ${key}/${card.dataset.cardId}`);
      const posts = linkedinPostsFor(key, card.dataset.cardId);
      const disclosure = card.querySelector('.linkedin-posts');
      assert.equal(Boolean(disclosure), posts.length > 1, card.dataset.cardId);
      if (disclosure) {
        const summary = disclosure.querySelector('summary');
        assert.equal(summary.textContent, `LinkedIn posts (${posts.length})`);
        assert.equal(disclosure.open, false);
        summary.click();
        assert.equal(disclosure.open, true);
      }
      for (const post of posts) {
        const links = [...card.querySelectorAll('a')].filter(link => link.href === post.href);
        assert.equal(links.length, 1, post.label);
        assert.ok(links[0].textContent.includes(post.label));
        assert.equal(links[0].target, '_blank');
        assert.ok(links[0].relList.contains('noopener'));
        assert.ok(!disclosure || disclosure.contains(links[0]));
      }
      if (disclosure) disclosure.querySelector('summary').click();
    }
    if (key === 'projects') {
      const card = panel.querySelector('#card-projects-breakbricks-roblox');
      const gameplay = card.querySelector('.breakbricks-gameplay--project');
      const gameplayLink = gameplay.querySelector('a[data-gallery-photo]');
      const gameplayImage = gameplayLink.querySelector('img');
      assert.equal(gameplayLink.getAttribute('href'), 'assets/gallery/breakbricks-scoring-playtest.webp');
      assert.equal(card.querySelectorAll('a[href="assets/gallery/breakbricks-scoring-playtest.webp"]').length, 1);
      assert.match(gameplayImage.getAttribute('srcset'), /breakbricks-scoring-playtest\.webp 960w/);
      assert.match(gameplayImage.getAttribute('srcset'), /breakbricks-scoring-playtest\.jpg 1483w/);
      assert.match(gameplay.querySelector('figcaption').textContent, /resets the gold ball to center/);
      const links = card.querySelector('.entry-links');
      const tags = card.querySelector('.card-tags');
      assert.equal(links.open, false);
      assert.equal(links.querySelector('summary').textContent, 'Links (2)');
      links.querySelector('summary').click();
      assert.equal(links.open, true);
      assert.equal(tags.open, false);
      const [rules, update] = links.querySelectorAll('a');
      assert.ok(rules.textContent.includes('Read our game rules and playtest notes'));
      assert.equal(rules.target, '_blank');
      assert.equal(update.getAttribute('href'), '#/timeline/breakbricks-roblox');
      assert.equal(update.target, '');
      links.querySelector('summary').click();
    }
    const taggedCards = TABS[key]?.cards?.filter(card => card.tags?.length) || [];
    const tagGroups = [...panel.querySelectorAll('details.card-tags')];
    assert.equal(tagGroups.length, taggedCards.length);
    for (const [index, group] of tagGroups.entries()) {
      assert.equal(group.closest('article').dataset.cardId, taggedCards[index].id);
      assert.equal(group.open, false);
      const summary = group.querySelector('summary');
      assert.equal(summary.textContent, `Tags (${taggedCards[index].tags.length})`);
      summary.click();
      assert.equal(group.open, true);
      assert.equal(panel.querySelectorAll('.card-tags[open]').length, 1);
      const labels = group.querySelector('p');
      assert.equal(labels.textContent, taggedCards[index].tags.join(', '));
      assert.equal(labels.childElementCount, 0, 'Tags read as plain text');
      summary.click();
      assert.equal(group.open, false);
    }
    if (key === 'activity') {
      const cards = [...panel.querySelectorAll('.activity-card')];
      assert.deepEqual(cards.map(card => card.querySelector('h3').textContent), ['Spotify', 'THE FINALS · Highlights', 'Making and preserving games', 'Roblox playtesting']);
      assert.deepEqual([...cards[2].querySelectorAll('a')].map(link => link.getAttribute('href')), ['#/timeline/breakbricks-roblox', '#/timeline/game-preservation']);
    }
    if (key === 'security') {
      assert.ok(document.querySelector('.source-links a[href="https://youtu.be/LNMHbW2NS_8"]'), 'Security cards render multi-link rows including the YouTube recording');
      assert.ok(document.querySelector('.source-links a[href$="/center-cybersecurity-5"]'), 'Security cards link the Kean C.Y.B.E.R. Talk Show page');
      assert.ok(document.querySelector('.source-links a[href$="/center-cybersecurity-1"]'), 'Security cards link the Kean NPCIR program page');
    }
    if (key === 'timeline') {
      const search=document.getElementById('timelineSearch');
      search.value='PocketWatch';search.focus();search.dispatchEvent(new dom.window.Event('input'));
      assert.equal(document.querySelectorAll('.tl-item').length,1);
      assert.equal(document.activeElement,search,'Searching never replaces the focused input');
      assert.match(document.querySelector('.timeline-summary').textContent,/1 of/);
      search.value='no_matching_milestone';search.dispatchEvent(new dom.window.Event('input'));
      assert(document.querySelector('.timeline-empty'));
      document.getElementById('clearTimelineSearch').click();
      assert.equal(search.value,'');assert.equal(document.activeElement,search);
      const filter=document.querySelector('[data-filter="global"]');filter.focus();filter.click();
      assert.equal(document.activeElement,filter,'Filtering keeps the same focused button');
      assert.equal(filter.getAttribute('aria-pressed'),'true');
    }
    const toTop=document.getElementById('sectionTop');
    assert(panel.querySelector('.section-return').contains(toTop),'Every section ends with a way back to its top');
    toTop.focus();lastScrollTarget=undefined;toTop.click();
    assert.equal(document.activeElement,document.getElementById('drawerTitle'),'Back to top lands on the section title');
    assert.equal(lastScrollTarget,panel,'Back to top scrolls to where the section opened');
    const returns=[...document.querySelectorAll('[data-vending-back]')];
    assert.equal(returns.length,2,'Return controls are available before and after every section');
    returns[key==='projects'||key==='activity'?1:0].click();
    assert.equal(hero.dataset.view, 'home');
    assert.equal(document.activeElement.id, `tab-${key}`);
  }
  // The real scene can open its reading section while the source key is
  // still disabled. Someone might return before that animation is finished.
  const sourceKey = document.getElementById('tab-projects');
  const musicToggle = document.getElementById('heroMusicToggle');
  const quickBack = async () => {
    sourceKey.click();
    await settle();
    sourceKey.disabled = true;
    const back = document.getElementById('drawerClose');
    back.focus();
    back.click();
    assert.equal(document.activeElement, musicToggle, 'Back gives focus to a usable control immediately');
  };
  await quickBack();
  sourceKey.disabled = false;
  await settle();
  assert.equal(document.activeElement, sourceKey, 'The original key regains focus when the machine unlocks');
  await quickBack();
  input.focus();
  sourceKey.disabled = false;
  await settle();
  assert.equal(document.activeElement, input, 'Finishing the animation preserves the visitor’s next interaction');
  assert.equal(unsolicitedBubbles, 0);
  assert.deepEqual([...document.querySelectorAll('dialog')].map(node => node.id), ['photoAlbum']);
  assert.equal(document.querySelector('dialog[open]'), null);
});

test('An expanded answer unpins its card while preserving the speech slot and restores the stack on close', () => {
  const dom = new JSDOM('<main data-stack-root><section id="hero" data-stack-section style="z-index:7"><div class="stage"></div></section><footer data-stack-section></footer></main>');
  const win = dom.window, root = win.document.querySelector('main'), hero = win.document.querySelector('#hero'), stage = win.document.querySelector('.stage');
  win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  let height = 1000, scroll = 600, scrollCalls = 0;
  Object.defineProperty(win, 'innerHeight', { value: 844 });
  Object.defineProperty(win, 'scrollY', { get: () => scroll });
  win.scrollBy = ({ top }) => { scroll += top; scrollCalls++; };
  Object.defineProperty(hero, 'offsetHeight', { get: () => height });
  Object.defineProperty(root.lastElementChild, 'offsetHeight', { value: 120 });
  stage.getBoundingClientRect = () => ({ top: (hero.classList.contains('stack-card') ? Math.max(200 - scroll, 844 - height) : 200 - scroll) + 40 });
  stage.getClientRects = () => [stage.getBoundingClientRect()];
  const stack = createSectionStack(root);
  const before = stage.getBoundingClientRect().top;
  stack.setExpanded(hero, true, () => { height = 2000; }, stage);
  assert.equal(stage.getBoundingClientRect().top, before, 'Opening grows downward from the current visible speech slot');
  assert.equal(hero.classList.contains('stack-card'), false, 'A long answer must scroll in normal flow');
  assert.equal(hero.style.zIndex, '7', 'Suspension preserves the card original styles');
  assert(root.classList.contains('stack-expanded'));
  assert.equal(scrollCalls, 1, 'Compensate only the pinned-to-flow offset, not the answer height');
  const during = stage.getBoundingClientRect().top;
  stack.setExpanded(hero, true, () => { height = 3000; }, stage);
  assert.equal(stage.getBoundingClientRect().top, during);
  assert.equal(scrollCalls, 1, 'A replacement answer never scrolls to its top');
  stack.setExpanded(hero, false, () => { height = 1000; }, stage);
  assert.equal(stage.getBoundingClientRect().top, before);
  assert(hero.classList.contains('stack-card'));
  assert.equal(root.classList.contains('stack-expanded'), false);
  stack.destroy(); dom.window.close();
});
