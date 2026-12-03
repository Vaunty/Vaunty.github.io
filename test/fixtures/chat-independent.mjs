import { readFileSync } from 'node:fs';
import { TOPICS } from '../../src/content.js';
export const INDEPENDENT_CORPUS = JSON.parse(readFileSync(new URL('./chat-independent.json', import.meta.url), 'utf8'));
const topics = new Map(TOPICS.map(t => [t.id, t]));
const strip = text => String(text ?? '').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
const matches = (pattern, text) => new RegExp(pattern.source, pattern.flags).test(text);
export function independentFailures(guide, entries = INDEPENDENT_CORPUS) {
  const failures = [];
  for (const entry of entries) {
    guide.resetConversation();
    for (const input of entry.before) guide.answerQuestion(input);
    const answer = guide.answerQuestion(entry.input);
    const expected = entry.expected;
    const body = strip(answer?.body);
    const behavior = answer?.behavior || (answer?.topicId ? 'topic' : answer == null ? 'empty' : '?');
    const actualTopics = [answer?.topicId, ...(answer?.topicIds || [])];
    const reasons = [];
    if (expected.gracefulOnly) {
      if (!expected.b?.includes(behavior)) reasons.push('expected a graceful boundary or unsupported detail');
    } else {
      if (expected.t?.length && !expected.t.some(t => actualTopics.includes(t))) reasons.push('wrong topic');
      if (expected.b?.length && !expected.b.includes(behavior)) reasons.push('wrong behavior');
    }
    if (expected.has && !matches(expected.has, body)) reasons.push('missing supported fact');
    if (expected.not && matches(expected.not, body)) reasons.push('forbidden assertion');
    if (expected.facet) {
      const note = topics.get(answer?.topicId)?.notes.find(n => n.id === answer.noteId);
      if (!note?.intents?.includes(expected.facet) && !(expected.allowMissing && behavior === 'missing')) reasons.push('wrong note facet');
    }
    if (reasons.length) failures.push({ id: entry.id, input: entry.input, before: entry.before, reasons,
      expected, actual: { topic: answer?.topicId, behavior, note: answer?.noteId, body } });
  }
  return failures;
}
