import test from 'node:test';
import assert from 'node:assert/strict';
import { createPortfolioGuide } from '../src/chat-engine.js';
import { SECTION_GUIDES, contextualQuestion } from '../src/section-guide.js';
import { BUBBLE_INDEX, CHIPS, TIMELINE, TOPICS } from '../src/content.js';
import { GUIDE_PROMPTS, GUIDE_RELATED, GUIDE_SUMMARIES } from '../src/guide-notes.js';

// An answer the guide can stand behind: not a refusal, a miss or a "which one?".
const weak = answer => !answer || ['fallback', 'missing', 'clarify', 'privacy', 'refusal'].includes(answer.behavior);
const plain = text => String(text).replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
const canned = [
  ...Object.entries(SECTION_GUIDES).flatMap(([section, guide]) => guide.questions.map(([, q]) => [section, q])),
  ...CHIPS.map(chip => [undefined, chip.q]),
];

function ask(section, ...questions) {
  const guide = createPortfolioGuide();
  guide.resetConversation(section);
  return questions.map(q => guide.answerQuestion(contextualQuestion(q, section)));
}

test('guide copy uses no em-dashes, arrows or straight apostrophes', () => {
  const texts = [];
  // The rotating home and tab notes share the guide's speech bubble, so they follow the same rules.
  for (const card of [...BUBBLE_INDEX.about, ...Object.values(BUBBLE_INDEX.tabs).flat()]) {
    texts.push([`note “${card.title}”`, [card.tag, card.title, card.body, card.footer].filter(Boolean).join(' ')]);
  }
  for (const entry of TIMELINE) for (const link of entry.links || []) texts.push([`${entry.title} link`, link.label]);
  for (const topic of TOPICS) {
    texts.push([`${topic.id} title`, topic.title]);
    for (const n of topic.notes) {
      texts.push([`${topic.id}.${n.id}`, n.body]);
      if (n.title) texts.push([`${topic.id}.${n.id} title`, n.title]);
      if (n.question) texts.push([`${topic.id}.${n.id} question`, n.question]);
    }
  }
  for (const [kind, summary] of Object.entries(GUIDE_SUMMARIES)) texts.push([`summary ${kind}`, summary.title + ' ' + summary.body]);
  for (const [section, q] of canned) {
    const [answer] = ask(section, q);
    texts.push([`answer to ${q}`, `${answer.title} ${answer.body} ${(answer.suggestions || []).join(' ')}`]);
  }
  for (const [where, text] of texts) {
    assert.doesNotMatch(text, /—|→|->/, `${where} reads without an em-dash or arrow`);
    assert.doesNotMatch(plain(text), /[A-Za-z]'[A-Za-z]/, `${where} uses curly apostrophes`);
  }
});

test('every Random and Focused question gets a direct, readable answer', () => {
  for (const [section, q] of canned) {
    const [answer] = ask(section, q);
    assert.ok(!weak(answer), `${section || 'home'}: “${q}” has a real answer (${answer?.behavior})`);
    assert.ok(answer.title && answer.body, q);
    assert.ok(answer.body.length < 540, `“${q}” fits the bubble`);
    assert.ok(answer.suggestions.length >= 1 && answer.suggestions.length <= 2, `“${q}” offers a next question`);
    assert.ok(!answer.suggestions.includes(q), `“${q}” does not suggest itself`);
    // A list keeps one item per line instead of a run-on paragraph.
    for (const line of answer.body.split('\n').filter(line => line.startsWith('•'))) assert.ok(line.length < 220, line);
  }
});

test('suggested follow-ups resolve two levels deep', () => {
  let checked = 0;
  for (const [section, q] of canned) {
    const [first] = ask(section, q);
    for (const next of first.suggestions) {
      const [, second] = ask(section, q, next);
      checked++;
      if (next !== 'Where can I verify that?') assert.ok(!weak(second), `“${q}” › “${next}” resolves (${second?.behavior})`);
      for (const after of second.suggestions || []) {
        const [, , third] = ask(section, q, next, after);
        checked++;
        if (after !== 'Where can I verify that?') assert.ok(!weak(third), `“${q}” › “${next}” › “${after}” resolves (${third?.behavior})`);
      }
    }
  }
  assert.ok(checked > 200, `checked ${checked} follow-ups`);
});

test('each subject’s opening prompt opens that subject, and related subjects have prompts', () => {
  for (const topic of TOPICS) assert.ok(GUIDE_PROMPTS[topic.id], `${topic.id} has an opening prompt`);
  for (const [id, prompt] of Object.entries(GUIDE_PROMPTS)) {
    const [answer] = ask(undefined, prompt);
    assert.equal(answer.topicId, id, `“${prompt}” opens ${id}`);
    assert.ok(!weak(answer), prompt);
  }
  for (const [id, related] of Object.entries(GUIDE_RELATED)) for (const other of related) assert.ok(GUIDE_PROMPTS[other], `${id} › ${other}`);
});

test('common interview questions get structured answers instead of a dead end', () => {
  const expectations = [
    ['Describe a challenge you overcame', 'challenge', /keypad.*\n.*mismatched comparison.*\n.*looked too good/s],
    ['How do you handle failure?', 'challenge', /hardware failure/],
    ['Do you have experience with machine learning?', 'ai', /helped fine-tune.*\n.*fine-tuning jobs/s],
    ['Tell me about your AI work', 'ai', /28 adversarial probes/],
    ['What security experience do you have?', 'security', /CougarCTF.*\n.*incident research.*\n.*Mobile ACDC/s],
    ['Tell me about your cybersecurity work', 'security', /C\.Y\.B\.E\.R\. Talk/],
    ['What makes you different from other candidates?', 'availability', /Three examples I’d bring/],
    ['What are your strengths?', 'availability', /Three examples I’d bring/],
    ['Do you have leadership experience?', 'experience', /NextGen Cyber vice presidents/],
  ];
  for (const [q, behavior, evidence] of expectations) {
    const [answer] = ask(undefined, q);
    assert.equal(answer.behavior, behavior, q);
    assert.match(answer.body, evidence, q);
  }
  const [next] = ask(undefined, 'What’s next for you?');
  assert.deepEqual([next.topicId, next.noteId], ['about', 'plans']);
  assert.match(next.body, /plan, not admission or an offer/);
  const [proud] = ask(undefined, 'What are you proud of?');
  assert.match(proud.body, /haven’t ranked a personal favorite.*\n• Security engineering/s);
});

test('skill questions answer yes only for documented skills', () => {
  const [python] = ask(undefined, 'Do you know Python?');
  assert.match(python.body, /^Yes\. I write \*\*Python/);
  const [docker] = ask(undefined, 'Have you used Docker?');
  assert.deepEqual([docker.noteId, docker.body.slice(0, 4)], ['systems', 'Yes.']);
  const [typescript] = ask(undefined, 'Do you know TypeScript?');
  assert.match(typescript.body, /^In coursework, yes\./);
  const [aws] = ask(undefined, 'Have you used AWS?');
  assert.equal(aws.behavior, 'missing');
  assert.match(aws.body, /won’t claim it/);
  assert.doesNotMatch(aws.body, /\bYes\b/);
});

test('conversation repairs: yes accepts a single suggestion, the frog is the mascot, and done is not a status', () => {
  const [guess, yes] = ask(undefined, 'pockwth', 'yes');
  assert.match(guess.body, /Did you mean \*\*PocketWatch\*\*\? Say “yes”/);
  assert.equal(yes.topicId, 'hackathon');
  const [, no] = ask(undefined, 'pockwth', 'no');
  assert.equal(no.behavior, 'clarify');
  assert.match(no.body, /Which project, role or research topic/);
  assert.deepEqual(ask(undefined, 'Tell me about the frog').map(a => [a.topicId, a.noteId]), [['portfolio', 'mascot']]);
  const [teaching] = ask(undefined, 'Have you done any teaching?');
  assert.equal(teaching.topicId, 'steam_camp');
  assert.notEqual(teaching.noteId, 'dates');
  const [summer] = ask('industry', 'What did you do at your summer internship?');
  assert.deepEqual([summer.topicId, summer.noteId], ['well_internship', 'scope']);
  const [when] = ask(undefined, 'When was your summer internship?');
  assert.equal(when.noteId, 'dates');
});

test('multi-line answers render one block per line without changing their text', async () => {
  const { JSDOM } = await import('jsdom');
  const { richBody, bubblePlainText } = await import('../src/rich-text.js');
  const source = 'Three to start with:\n• [CougarCTF](#/projects/cougarctf-2027): challenges\n• **PocketWatch**: a hackathon build\nEmail me to talk.\n\nRead more: [CougarCTF](#/projects/cougarctf-2027)';
  const body = JSDOM.fragment(`<p class="speech-body">${richBody(source)}</p>`).querySelector('p');
  assert.equal(body.textContent, bubblePlainText(source), 'copying the reply keeps its words and line breaks');
  assert.deepEqual([...body.children].map(line => line.className), [
    'speech-line', 'speech-item', 'speech-item', 'speech-line speech-gap', 'speech-line speech-gap',
  ]);
  assert.equal(body.querySelectorAll('a[href="#/projects/cougarctf-2027"]').length, 1, 'a repeated destination links once');
  assert.equal(richBody('One line with [a link](#/projects/pocketwatch).'), 'One line with <a href="#/projects/pocketwatch">a link</a>.', 'a one-line answer stays plain inline text');
});

test('a request for the short version gets a snapshot, not a fuzzy “summer” match', () => {
  for (const q of ['Give me a quick summary of Matthew', 'Summarize your experience', 'tldr', 'give me a summary']) {
    const [answer] = ask(undefined, q);
    assert.equal(answer.behavior, 'snapshot', q);
    assert.match(answer.body, /May 2027.*\n.*Center for Cybersecurity.*\n.*AI verification/s, q);
  }
  const [named] = ask(undefined, 'Give me a summary of the HadAgent study');
  assert.equal(named.topicId, 'research_verification');
  const [miss] = ask(undefined, 'Do you speak any other languages?');
  assert.equal(miss.behavior, 'missing');
  assert.doesNotMatch(miss.body, /Started at Kean University/);
  const [hello] = ask(undefined, 'hi');
  assert.equal(hello.title, 'Hey! I’m Matthew’s portfolio guide');
});
