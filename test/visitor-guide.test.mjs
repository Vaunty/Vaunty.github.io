import test from 'node:test';
import assert from 'node:assert/strict';
import { createPortfolioGuide } from '../src/chat-engine.js';
import { createVisitorGuide } from '../src/visitor-guide.js';
import { TABS } from '../src/content.js';

test('a visitor who has not learned the project names gets one relevant, linked example', () => {
  const visitors = [
    ['I’m reviewing candidates for a security internship. Give me one project to start with.', 'cougarctf', /reference solvers/],
    ['Which project ties AI and security together?', 'llm_harness', /28 probes on two local models/],
    ['What can you show me that uses AI?', 'debate_coach', /check its citations/],
    ['Pick something he built with other people.', 'debate_coach', /helped fine-tune/],
    ['What’s one thing Matthew can actually demo?', 'portfolio', /pick.*drink/i],
    ['I’m a CS freshman. Where would you start me on this site?', 'samurai_paid', /debugging/],
    ['I only have 30 seconds. What should I remember about Matthew?', 'hackathon', /human review/],
    ['I’m new here. What should I look at first?', 'hackathon', /human review/],
    ['What should a first-time visitor look at?', 'hackathon', /human review/],
    ['I want to see something interactive, what can I click?', 'portfolio', /picking a drink/],
    ['How do I get better at coding honestly?', 'samurai_paid', /choose the next thing to check/],
    ['What’s his strongest project?', 'hackathon', /haven’t ranked.*PocketWatch/],
    ['Which is his single strongest technical project?', 'hackathon', /haven’t ranked.*PocketWatch/],
  ];
  for (const [question, id, evidence] of visitors) {
    const guide = createPortfolioGuide();
    const reply = guide.answerQuestion(question);
    assert.equal(reply.topicId, id, question);
    assert.match(reply.body, evidence);
    const { tab, card } = reply.actions[0];
    assert.ok(TABS[tab].cards.some(entry => entry.id === card), card);
    assert.ok(reply.body.includes(`](#/${tab}/${card})`));
    assert.equal(guide.answerQuestion(reply.suggestions[0]).topicId, id);
  }
});

test('a visitor can go deeper, choose another example, finish, or change subjects', () => {
  const guide = createPortfolioGuide();
  let reply = guide.answerQuestion('Give me one project to start with in AI security');
  assert.equal(reply.topicId, 'llm_harness');
  assert.equal(guide.answerQuestion(reply.suggestions[0]).noteId, 'method');
  reply = guide.answerQuestion('Show me another example');
  assert.equal(reply.topicId, 'debate_coach');
  assert.equal(guide.answerQuestion('Who else worked on it?').noteId, 'team');
  assert.equal(guide.answerQuestion('a different one please').topicId, 'cougarctf');
  assert.equal(guide.answerQuestion('another example').topicId, 'projects');
  guide.answerQuestion('Give me one project to start with in AI security');
  guide.answerQuestion('Tell me about PocketWatch');
  assert.notEqual(guide.answerQuestion('Show me another example').topicId, 'debate_coach');
  guide.resetConversation();
  assert.notEqual(guide.answerQuestion('Show me another example').topicId, 'debate_coach');
});

test('visitor recommendations leave unrelated questions to the regular guide', () => {
  const visitor = createVisitorGuide();
  const topic = () => ({ card: 'exists', tab: 'projects' });
  for (const q of ['where should i start learning python', 'where should i start on my resume',
    'recommend a playlist', 'did the project win', 'tell me about pocketwatch', 'show me another example',
    'i am interested in how you evaluated debate coach', 'i do not like security', 'i am interested in buying ai stocks']) {
    assert.equal(visitor.recommend(q, null, topic), null, q);
  }
});

test('visitors can state an interest, change their mind and carry on without knowing a project name', () => {
  const { answerQuestion } = createPortfolioGuide();
  const route = [
    ['I don’t know where to start on this site.', 'hackathon'],
    ['I’m interested in cybersecurity.', 'cougarctf'],
    ['Show me another example.', 'llm_harness'],
    ['Something different.', 'steam_camp'],
    ['OK just pick one for me.', 'hackathon'],
    ['I’m more into AI actually.', 'debate_coach'],
    ['No, show me the security one.', 'cougarctf'],
    ['What else is there?', 'llm_harness'],
    ['I care about teamwork.', 'debate_coach'],
    ['What about community work instead?', 'samurai_paid'],
  ];
  for (const [question, id] of route) {
    const reply = answerQuestion(question);
    assert.equal(reply.topicId, id, question);
    assert.ok(reply.actions[0].card, question);
  }
});

test('an alternative in a field skips a project the visitor already explored', () => {
  const { answerQuestion } = createPortfolioGuide();
  answerQuestion('Tell me about CougarCTF');
  answerQuestion('Who did you work with on that?');
  answerQuestion('What is your GitHub?');
  assert.equal(answerQuestion('Anything else security-related?').topicId, 'llm_harness');
});

test('accepting an example follows the active recommendation to its real card', () => {
  const { answerQuestion } = createPortfolioGuide();
  assert.equal(answerQuestion('What’s the most interactive feature on this site?').topicId, 'portfolio');
  const demo = answerQuestion('Okay, take me there.');
  assert.match(demo.body, /Mountain Dew.*#\/projects\/interactive-3d-portfolio/);
  assert.equal(demo.actions[0].card, 'interactive-3d-portfolio');
  const next = answerQuestion('Show me another example');
  assert.equal(next.topicId, 'hackathon');
  assert.equal(answerQuestion('Sure, show me').actions[0].card, next.actions[0].card);
  answerQuestion('What is your email?');
  assert.notEqual(answerQuestion('ok show me').topicId, 'hackathon');
});
