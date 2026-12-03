import test from 'node:test';
import assert from 'node:assert/strict';
import { createPortfolioGuide } from '../src/chat-engine.js';
import { playlistAnswer } from '../src/playlist-guide.js';
import { PLAYLIST_THEMES } from '../src/playlist-themes.js';

const worlds = Object.values(PLAYLIST_THEMES);
const finn = worlds.find(theme => theme.slug === 'mood-junkie');
const mario = worlds.find(theme => theme.slug === 'tune-in');

test('the guide names the right sound control without changing a player or promising playback', () => {
  const { answerQuestion } = createPortfolioGuide();
  const stage = { player: { selectedId: finn.id, phase: 'playing' } };
  for (const query of ['Can I mute the frog?', 'Is there sound on this site? How do I control it?', 'Where is the sound toggle?']) {
    assert.match(answerQuestion(query, stage).body, /Sound on.*mute the frog.*Sound off.*Spotify/s, query);
  }
  assert.match(answerQuestion('Does this site have music? Can I turn it off?', stage).body, /Pause.*Close Spotify player/);
  assert.match(answerQuestion('How do I unmute Spotify?', stage).body, /Play.*device volume/);
  assert.equal(stage.player.phase, 'playing');
});

test('each cover, outfit and collectible is identified from the visible stage', () => {
  const { answerQuestion } = createPortfolioGuide();
  for (const theme of worlds) {
    const stage = { worldId: theme.id };
    const card = answerQuestion('What’s he wearing right now?', stage);
    assert.equal(card.title, theme.name);
    assert.equal(card.actions[0].href, `https://open.spotify.com/playlist/${theme.id}`);
    const prop = answerQuestion(card.suggestions[0], stage);
    assert.ok(prop.body.includes(theme.collectible));
  }
  assert.match(answerQuestion('What music goes with this frog in the white hat?', { worldId: finn.id }).body, /Finn/);
  assert.match(answerQuestion('Which world am I in?', { worldId: mario.id }).body, /Mario/);
  assert.equal(answerQuestion('What are your hobbies?', {}).topicId, 'hobbies');
});

test('the guide distinguishes browsing covers from playing, pausing, and resetting colors', () => {
  const { answerQuestion } = createPortfolioGuide();
  const stage = { worldId: finn.id, player: { selectedId: null, phase: 'idle' } };
  assert.match(answerQuestion('Is the music playing?', stage).body, /no playlist open/);
  stage.player = { selectedId: mario.id, phase: 'paused' };
  assert.equal(answerQuestion('Which playlist is this?', stage).title, finn.name);
  const paused = answerQuestion('Which song is playing right now?', stage);
  assert.equal(paused.title, mario.name);
  assert.match(paused.body, /paused.*track title/s);
  stage.worldId = null;
  stage.player.phase = 'playing';
  assert.match(answerQuestion('Is the music playing?', stage).body, /reports that the player is playing/);
  assert.match(answerQuestion('What is the frog wearing?', stage).body, /red visor/);
  stage.player.phase = 'error';
  assert.match(answerQuestion('What’s playing?', stage).body, /couldn’t load/);
});

test('stage descriptions do not invent personal details or trust a supplied playlist URL', () => {
  for (const q of ['what are you wearing to the career fair', 'what is matthew listening to right now', 'which outfit should i wear for a job interview']) {
    assert.equal(playlistAnswer(q, { worldId: finn.id }), null);
  }
  const card = playlistAnswer('which playlist is this', { worldId: 'https://unrelated.example' });
  assert.ok(card.actions.every(action => !action.href));
});

test('questions about Matthew’s music can be answered from the catalog before the player loads', () => {
  const { answerQuestion } = createPortfolioGuide();
  const reply = answerQuestion('What music is he into?');
  assert.equal(reply.topicId, 'hobbies');
  assert.match(reply.body, /Mood Junkie.*Tune In.*for a friend/);
  assert.equal(reply.actions[0].tab, 'activity');
});

test('the held container comes from the selection even after navigating to another section', () => {
  const { answerQuestion } = createPortfolioGuide();
  assert.match(answerQuestion('What is in his hand?', { drinkKey: null }).body, /holding a yellow.*carton/);
  assert.match(answerQuestion('Is it a bottle or a can?', { drinkKey: 'activity', section: 'research' }).body, /Yoo-hoo\*\* glass bottle/);
  assert.match(answerQuestion('Which drink is the frog drinking?', { drinkKey: 'security' }).body, /Sprite\*\* can/);
  assert.match(answerQuestion('What drink is the frog holding right now?').body, /starts with a yellow/);
  assert.equal(playlistAnswer('which bottle should i buy for a trip', { drinkKey: 'activity' }), null);
});

test('visitors can discover the wardrobe, the themed stage, and the sip gesture', () => {
  const { answerQuestion } = createPortfolioGuide();
  assert.match(answerQuestion('Can the mascot wear other costumes?').body, /Mood Junkie.*Finn.*MF DOOM/);
  assert.match(answerQuestion('Why does the whole page change when I pick a playlist?').body, /backdrop.*outfit.*collectible/);
  const reply = answerQuestion('How do I interact with the frog?');
  assert.match(reply.body, /sip/i);
  assert.match(reply.body, /vending machine/i);
});

test('a preview, actual music playback, and a request to pause stay distinct', () => {
  const guide = createPortfolioGuide();
  const stage = { worldId: finn.id, player: { selectedId: null, phase: 'idle' } };
  assert.match(guide.answerQuestion("Who's the frog dressed up as?", stage).body, /Finn/);
  assert.match(guide.answerQuestion('What music is this?', stage).body, /no playlist open.*previewing.*Mood Junkie/);
  stage.player = { selectedId: finn.id, phase: 'playing' };
  assert.match(guide.answerQuestion('What am I listening to?', stage).body, /player is playing.*Mood Junkie/);
  assert.match(guide.answerQuestion('Pause it', stage).body, /Press \*\*Pause\*\* inside/);
  assert.match(guide.answerQuestion('Who made this playlist?', stage).body, /I curated.*Mood Junkie/);
});
