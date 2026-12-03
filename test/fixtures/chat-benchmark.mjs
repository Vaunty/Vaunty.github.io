// Reproduce with: node test/fixtures/chat-benchmark.mjs [--write]
// Compilation is timed separately; answer timings include normalization/matching.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createPortfolioGuide } from '../../src/chat-engine.js';
import { CHAT_CORPUS, corpusFailures } from './chat-corpus.mjs';

const baseline = JSON.parse(await readFile(new URL('./chat-baseline.json', import.meta.url), 'utf8'));
const start = performance.now();
const guide = createPortfolioGuide();
const compilationMs = performance.now() - start;

function pass() {
  const times = [];
  for (const entry of CHAT_CORPUS) {
    guide.resetConversation();
    for (const q of entry.before) guide.answerQuestion(q);
    const start = performance.now();
    guide.answerQuestion(entry.input);
    times.push({ id: entry.id, ms: performance.now() - start });
  }
  return times;
}
function stats(times) {
  const sorted = times.map(t => t.ms).sort((a, b) => a - b);
  const percentile = p => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
  return {
    count: sorted.length, meanMs: sorted.reduce((a, b) => a + b, 0) / sorted.length,
    medianMs: percentile(0.5), p95Ms: percentile(0.95), p99Ms: percentile(0.99), maxMs: sorted.at(-1),
    above5Ms: times.filter(t => t.ms >= 5),
  };
}
const firstPass = stats(pass());
const warmed = stats(Array.from({ length: 5 }, pass).flat());
const failures = corpusFailures(guide);
const examples = ['what did the model do in Debate Coach?', 'is hadagnet fixed?', 'are u real?', 'whats ur phone number?', 'pockwth'].map(input => {
  guide.resetConversation();
  const answer = guide.answerQuestion(input);
  return { input, topicId: answer.topicId, behavior: answer.behavior, body: answer.body, actions: answer.actions };
});
const report = {
  node: process.version, generatedAt: new Date().toISOString(),
  corpusSha256: createHash('sha256').update(await readFile(new URL('./chat-corpus.mjs', import.meta.url))).digest('hex'),
  baseline: { commit: baseline.commit, total: baseline.total, passed: baseline.passed, accuracy: baseline.accuracy },
  after: { total: CHAT_CORPUS.length, passed: CHAT_CORPUS.length - failures.length, accuracy: 1 - failures.length / CHAT_CORPUS.length, failures },
  compilationMs, firstPass, warmed, examples,
  limits: ['Corpus accuracy is a finite regression measure, not a claim to understand all language.',
    'Ambiguous or distant misspellings ask for clarification; unsupported details stay unknown.',
    'Two topics can be compared from their notes; longer requests ask the visitor to choose.',
    'Timing depends on host load and garbage collection; no per-call hard realtime guarantee.'],
};
if (process.argv.includes('--write')) await writeFile(new URL('./chat-report.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (failures.length || warmed.meanMs >= 5) process.exitCode = 1;
