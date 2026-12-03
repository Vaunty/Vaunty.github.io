import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { SipSound } from '../src/sound.js';

const keys = ['roblox_nom', 'minecraft_drink', 'roblox_drink', 'fortnite_shield'];
const flush = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture(t) {
  const requests = [], decodes = [], played = [], contexts = [];
  class AudioContext {
    state = 'running';
    constructor() { contexts.push(this); }
    decodeAudioData(bytes) { const job = deferred(); decodes.push({ ...job, bytes }); return job.promise; }
  }
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { AudioContext } });
  t.after(() => oldWindow ? Object.defineProperty(globalThis, 'window', oldWindow) : delete globalThis.window);
  t.mock.method(globalThis, 'fetch', (url, options) => {
    const job = deferred(); requests.push({ ...job, url, options }); return job.promise;
  });
  const sound = new SipSound();
  sound._startBuffer = (_, key) => played.push(key);
  async function respond(index = requests.length - 1) {
    requests[index].resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
    await flush();
  }
  async function decode(index = decodes.length - 1) { decodes[index].resolve({ duration: .75 }); await flush(); }
  return { sound, requests, decodes, played, contexts, respond, decode };
}

test('Sound performs no audio/network/decode work before explicit opt-in', async t => {
  const h = fixture(t);
  h.sound.unlock(); h.sound.sipStart({}); h.sound.pop(); h.sound.pickNextChoice();
  assert.equal(h.sound.playDrinkClip(), null);
  assert.equal(h.contexts.length, 0); assert.equal(h.requests.length, 0);
  assert.equal(h.sound.toggle(), true);
  assert.equal(h.contexts.length, 1); assert.equal(h.requests.length, 0, 'Enabling does not download every clip');
  assert.equal(h.sound.playDrinkClip('minecraft_drink'), 'minecraft_drink');
  assert.deepEqual(h.requests.map(r => r.url), ['assets/audio/minecraft_drink.mp3']);
  await h.respond(); await h.decode();
  assert.deepEqual(h.played, ['minecraft_drink']);
});

test('Interrupting a sip cancels late playback while its decoded buffer can be reused', async t => {
  const h = fixture(t); h.sound.toggle();
  h.sound.playDrinkClip('roblox_drink'); h.sound.stopActive();
  await h.respond(); await h.decode();
  assert.deepEqual(h.played, []);
  h.sound.playDrinkClip('roblox_drink');
  assert.deepEqual(h.played, ['roblox_drink']);
  assert.equal(h.requests.length, 1);
});

test('A new selection supersedes a pending earlier sound without polling', async t => {
  const h = fixture(t); h.sound.toggle();
  h.sound.playDrinkClip('roblox_drink'); h.sound.playDrinkClip('minecraft_drink');
  await h.respond(1); await h.decode();
  await h.respond(0); await h.decode();
  assert.deepEqual(h.played, ['minecraft_drink']);
  assert.equal(h.sound.loads.size, 0);
});

test('Repeated requests for a pending clip share one fetch and decode, with one current playback', async t => {
  const h = fixture(t); h.sound.toggle();
  h.sound.playDrinkClip('roblox_nom'); h.sound.playDrinkClip('roblox_nom');
  assert.equal(h.requests.length, 1);
  await h.respond(); await h.decode();
  assert.equal(h.decodes.length, 1); assert.deepEqual(h.played, ['roblox_nom']);
});

test('Muting aborts pending fetches and never decodes or plays their response', async t => {
  const h = fixture(t); h.sound.toggle(); h.sound.playDrinkClip('roblox_nom');
  assert.equal(h.sound.toggle(), false);
  assert.equal(h.requests[0].options.signal.aborted, true);
  await h.respond();
  assert.equal(h.decodes.length, 0); assert.deepEqual(h.played, []);
  assert.equal(h.sound.loads.size, 0);
});

test('A decode completing after mute/unmute cannot replace or play the new request', async t => {
  const h = fixture(t); h.sound.toggle(); h.sound.playDrinkClip('roblox_nom'); await h.respond();
  h.sound.toggle(); h.sound.toggle(); h.sound.playDrinkClip('roblox_nom');
  await h.decode(0);
  assert.deepEqual(h.played, []); assert.equal(h.sound.buffers.roblox_nom, undefined);
  assert.equal(h.sound.loads.size, 1, 'Old completion must not delete the new request');
  await h.respond(1); await h.decode(1);
  assert.deepEqual(h.played, ['roblox_nom']);
});

test('A slow load warms the cache without playing an expired sip', async t => {
  const h = fixture(t); let now = 0;
  t.mock.method(performance, 'now', () => now);
  h.sound.toggle(); h.sound.playDrinkClip('roblox_nom');
  await h.respond(); now = 2000; await h.decode();
  assert.deepEqual(h.played, []);
  h.sound.playDrinkClip('roblox_nom');
  assert.deepEqual(h.played, ['roblox_nom']);
});

test('HTTP/decode failure is recoverable on the next sip and never plays stale audio', async t => {
  const h = fixture(t), warnings = [];
  t.mock.method(console, 'warn', (...args) => warnings.push(args));
  h.sound.toggle(); h.sound.playDrinkClip('roblox_nom');
  h.requests[0].resolve({ ok: false, status: 503 }); await flush();
  assert.equal(h.sound.loads.size, 0);
  h.sound.playDrinkClip('roblox_nom'); await h.respond();
  h.decodes[0].reject(new Error('Invalid audio')); await flush();
  assert.equal(h.sound.loads.size, 0);
  h.sound.playDrinkClip('roblox_nom'); await h.respond(); await h.decode();
  assert.equal(h.requests.length, 3); assert.equal(warnings.length, 2);
  assert.deepEqual(h.played, ['roblox_nom']);
});

test('Delayed decoding joins the current sip; a completed short sip is only cached', async t => {
  const h = fixture(t), offsets = []; let now = 0;
  t.mock.method(performance, 'now', () => now);
  h.sound._startBuffer = (_buffer, key, offset = 0) => offsets.push({ key, offset });
  h.sound.toggle(); h.sound.playDrinkClip('minecraft_drink');
  await h.respond(); now = 420; await h.decode();
  assert.deepEqual(offsets, [{ key: 'minecraft_drink', offset: .42 }]);
  h.sound.playDrinkClip('roblox_nom'); await h.respond();
  now += 800; await h.decode();
  assert.equal(offsets.length, 1, 'A .75 second clip cannot restart after .8 seconds');
  h.sound.playDrinkClip('roblox_nom');
  assert.deepEqual(offsets.at(-1), { key: 'roblox_nom', offset: 0 });
});

test('Scheduled audio uses its elapsed offset and only the remaining duration', () => {
  const sound = new SipSound(), starts = [], stops = [], envelope = [];
  const source = { connect: value => value, start: (...args) => starts.push(args), stop: at => stops.push(at) };
  sound.ctx = { currentTime: 10, destination: {}, createBufferSource: () => source,
    createGain: () => ({ connect() {}, gain: {
      setValueAtTime: (_value, at) => envelope.push(at),
      linearRampToValueAtTime: (_value, at) => envelope.push(at),
    } }),
  };
  sound._startBuffer({ duration: 1 }, 'minecraft_drink', .99);
  assert.deepEqual(starts, [[10.01, .99]]);
  assert(Math.abs(stops[0] - 10.06) < 1e-8);
  assert(envelope.every((time, i) => !i || time >= envelope[i - 1]), 'Short tails have an ordered fade');
});

test('A current long clip joins after 1.5 seconds; superseded long clips stay silent', async t => {
  const h = fixture(t), offsets = []; let now = 0;
  t.mock.method(performance, 'now', () => now);
  h.sound._startBuffer = (_buffer, key, offset = 0) => offsets.push({ key, offset });
  h.sound.toggle(); h.sound.playDrinkClip('fortnite_shield'); await h.respond();
  now = 1600; h.decodes[0].resolve({ duration: 6.02 }); await flush();
  assert.deepEqual(offsets, [{ key: 'fortnite_shield', offset: 1.6 }]);
  h.sound.playDrinkClip('minecraft_drink'); await h.respond();
  h.sound.stopActive(); now += 1600;
  h.decodes[1].resolve({ duration: 1.73 }); await flush();
  assert.equal(offsets.length, 1, 'Generation guards still reject interrupted audio with time remaining');
});

test('Shuffled bags play each clip once per cycle and avoid repeating at their boundary', t => {
  const h = fixture(t); h.sound.toggle();
  for (const key of keys) h.sound.buffers[key] = {};
  t.mock.method(Math, 'random', () => .3);
  const choices = Array.from({ length: 24 }, () => h.sound.playDrinkClip());
  for (let start = 0; start < choices.length; start += 4) {
    assert.deepEqual([...choices.slice(start, start + 4)].sort(), [...keys].sort());
    if (start) assert.notEqual(choices[start], choices[start - 1]);
  }
  assert.equal(h.requests.length, 0);
});

test('Legacy non-key preview arguments resolve to a real shuffled sound', t => {
  const h = fixture(t); h.sound.toggle();
  const choice = h.sound.playDrinkClip(1.1);
  assert.ok(keys.includes(choice));
  assert.equal(h.requests[0].url, `assets/audio/${choice}.mp3`);
});

test('Mute stops both sampled clips and the short pop oscillator, then disconnects ended nodes', () => {
  const sound = new SipSound(), nodes = [], gains = [];
  const node = () => {
    const value = { stopped: 0, disconnected: 0, connect: other => other, start() {}, stop() { this.stopped++; }, disconnect() { this.disconnected++; } };
    nodes.push(value); return value;
  };
  const automation = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  sound.on = true;
  sound.ctx = { currentTime: 0, destination: {}, createBufferSource: node,
    createOscillator: () => Object.assign(node(), { frequency: automation }),
    createGain: () => { const gain = { gain: automation, connect() {}, disconnected: 0, disconnect() { this.disconnected++; } }; gains.push(gain); return gain; },
  };
  sound._startBuffer({ duration: 1 }, 'roblox_nom'); sound.pop();
  assert.equal(sound.activeSources.length, 2);
  sound.toggle();
  assert.equal(sound.activeSources.length, 0);
  for (const source of nodes) { assert.equal(source.stopped, 2); source.onended(); assert.equal(source.disconnected, 1); }
  assert.ok(gains.every(gain => gain.disconnected === 1));
});

test('External audio preserves all four original embedded MP3 payloads byte-for-byte', async () => {
  const originals = [
    ['roblox_nom', 19731, '04711393826bb370717c6f88e24808e6b2e8d5353c1d738611ea326909bf898e'],
    ['minecraft_drink', 48656, '3f4b669a21991864acba7a11a236e4b818e977d7898500e0b919b001d212b17a'],
    ['roblox_drink', 53129, 'bd6e829ac85c318989b235b13e7ee3b6445436364687aaccf5146dc7861e96be'],
    ['fortnite_shield', 145977, 'ce503cabb3f7a41a4a42fbf57ea63e08227a37d729285da4a0e7ec35866a2c5b'],
  ];
  for (const [key, length, hash] of originals) {
    const bytes = await readFile(new URL(`../assets/audio/${key}.mp3`, import.meta.url));
    assert.equal(bytes.length, length);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  }
});
