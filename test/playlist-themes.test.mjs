import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { PLAYLIST_THEMES, getPlaylistTheme } from '../src/playlist-themes.js';
import { getSpotifyPlayer } from '../src/spotify-player.js';
import { createHeroMusicPicker } from '../src/hero-music-picker.js';

const settle = () => new Promise(resolve => setImmediate(resolve));

function relativeLuminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const chan = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}
function contrastRatio(a, b) {
  const l1 = relativeLuminance(a), l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('All 8 curated playlist worlds have distinct motifs, vibe tags, lighting, and WCAG AA contrast', () => {
  const entries = Object.values(PLAYLIST_THEMES);
  assert.equal(entries.length, 8);
  assert.equal(new Set(entries.map(e => e.effect)).size, 8, 'Every curated playlist owns a unique world effect');
  assert.equal(new Set(entries.map(e => e.tag)).size, 8, 'Every curated playlist owns a unique vibe tag');
  assert.equal(getPlaylistTheme('A'.repeat(22)), null, 'Unknown IDs fall back to pixel sampling');
  for (const theme of entries) {
    assert.ok(contrastRatio('#ffffff', theme.page) >= 15, `${theme.slug} white on page`);
    assert.ok(contrastRatio('#8b949e', theme.page) >= 5.5, `${theme.slug} muted text on page`);
    assert.ok(contrastRatio('#1d1c22', theme.zone) >= 13, `${theme.slug} dark ink on hero zone`);
    assert.ok(contrastRatio('#57606a', theme.zone) >= 5.0, `${theme.slug} hero hint on zone`);
    assert.ok(contrastRatio(theme.accent, '#18221e') >= 6.0, `${theme.slug} accent on dark card`);
    for (const key of ['rim', 'rimL', 'fill', 'fresnel']) {
      assert.match(theme[key], /^#[0-9a-f]{6}$/i, `${theme.slug}.${key} is a valid hex color`);
    }
  }
});

test('Curated playlists apply world tokens synchronously, transition cleanly, and reset without stopping playback', async t => {
  const dom = new JSDOM('<main><article class="spotify-playlist"><button data-playlist="4uWz0EbBaX2JYr0WZuSZIO"><span class="spotify-selection-hint">Select playlist</span></button></article></main>', { url: 'http://localhost:4173' });
  const doc = dom.window.document;
  const player = getSpotifyPlayer(doc);
  const events = [];
  dom.window.addEventListener('portfolio-music-theme', e => events.push(e.detail));
  let activeController;
  const connect = () => dom.window.onSpotifyIframeApiReady({
    createController(el, opts, cb) {
      const frame = doc.createElement('iframe');
      frame.src = `https://open.spotify.com/embed/playlist/${opts.uri.split(':').at(-1)}`;
      el.replaceWith(frame);
      const listeners = new Map();
      activeController = {
        frame, loads: [], pauses: 0, destroys: 0,
        addListener(name, fn) { listeners.set(name, fn); },
        emit(name, data) { listeners.get(name)?.({ data }); },
        pause() { this.pauses++; },
        destroy() { this.destroys++; frame.remove(); },
        loadEntity(uri) { this.loads.push(uri); frame.src = `https://open.spotify.com/embed/playlist/${uri.split(':').at(-1)}`; },
      };
      cb(activeController);
      activeController.emit('ready', {});
    },
  });
  t.after(() => { player.close(); dom.window.close(); });

  const moodJunkie = { id: '4uWz0EbBaX2JYr0WZuSZIO', name: 'Mood Junkie', url: 'https://open.spotify.com/playlist/4uWz0EbBaX2JYr0WZuSZIO' };
  const truth = { id: '66Dxmsf5mrsMl40Ti46Bdq', name: 'Truth', url: 'https://open.spotify.com/playlist/66Dxmsf5mrsMl40Ti46Bdq' };

  const p1 = player.select(moodJunkie);
  assert.equal(doc.documentElement.dataset.musicTheme, moodJunkie.id);
  assert.equal(doc.documentElement.dataset.musicWorld, 'ooo-dusk');
  assert.equal(doc.documentElement.style.getPropertyValue('--music-page'), '#07111d');
  assert.equal(doc.documentElement.style.getPropertyValue('--music-zone'), '#e8f1f9');
  assert.equal(events.at(-1).theme.effect, 'ooo-dusk');
  connect();
  await p1;

  activeController.emit('playback_started', { playingURI: 'spotify:track:ooo1' });
  assert.equal(doc.querySelector('.spotify-selection-hint').textContent, 'Playing');
  assert.equal(doc.querySelector('[data-player-vibe]').textContent, 'Hurt enough to be loved for real');

  await player.select(truth);
  assert.equal(doc.documentElement.dataset.musicTheme, truth.id);
  assert.equal(doc.documentElement.dataset.musicWorld, 'transmutation');
  assert.equal(doc.documentElement.style.getPropertyValue('--music-page'), '#0a0a0a');
  assert.equal(doc.querySelectorAll('iframe').length, 1, 'Switching playlists reuses one Spotify iframe');

  activeController.emit('playback_started', { playingURI: 'spotify:track:truth1' });
  player.resetColors();
  assert.equal(doc.documentElement.dataset.musicTheme, undefined);
  assert.equal(doc.documentElement.dataset.musicWorld, undefined);
  assert.equal(doc.documentElement.style.getPropertyValue('--music-page'), '');
  assert.equal(player.state, 'playing', 'Resetting colors keeps Spotify playback running');
  assert.equal(events.at(-1).theme, null);
});

test('Hero music picker opens lazily, syncs selection/playing state, and handles Escape and Retry cleanly', async t => {
  const dom = new JSDOM(`
    <div id="hero">
      <div class="hero-music-wrap">
        <button type="button" id="heroMusicToggle" aria-expanded="false" aria-controls="heroMusicPanel">Music</button>
        <section id="heroMusicPanel" hidden>
          <p data-hero-music-sub></p>
          <button type="button" data-hero-music-reset hidden>Reset colors</button>
          <button type="button" data-hero-music-close>×</button>
          <div data-hero-music-body></div>
        </section>
      </div>
    </div>`, { url: 'http://localhost:4173' });
  const doc = dom.window.document;
  const player = getSpotifyPlayer(doc);
  let loads = 0, failOnce = true;
  const picker = createHeroMusicPicker({
    toggle: doc.getElementById('heroMusicToggle'),
    panel: doc.getElementById('heroMusicPanel'),
    wrap: doc.querySelector('.hero-music-wrap'),
    async loadPlaylists(retry) {
      loads++;
      if (failOnce && !retry) return { status: 'unavailable', playlists: [] };
      failOnce = false;
      return {
        status: 'ok',
        playlists: [
          { id: '4uWz0EbBaX2JYr0WZuSZIO', name: 'Mood Junkie', url: 'https://open.spotify.com/playlist/4uWz0EbBaX2JYr0WZuSZIO', image: 'https://image-cdn-ak.spotifycdn.com/image/test-mood' },
          { id: '6KBdW7kmx06LRLIoZqwTsf', name: 'Tune In', url: 'https://open.spotify.com/playlist/6KBdW7kmx06LRLIoZqwTsf', image: null },
        ],
      };
    },
  });
  t.after(() => { picker.destroy(); player.close(); dom.window.close(); });

  assert.equal(loads, 0, 'Picker does not fetch playlists until opened');
  const toggle = doc.getElementById('heroMusicToggle');
  toggle.click();
  await settle();
  assert.equal(loads, 1);
  assert.equal(picker.isOpen(), true);
  assert.ok(doc.querySelector('[data-hero-music-retry]'), 'Unavailable state exposes a Retry button');

  doc.querySelector('[data-hero-music-retry]').click();
  await settle();
  assert.equal(loads, 2);
  const cards = [...doc.querySelectorAll('.hero-music-card')];
  assert.equal(cards.length, 2);
  assert.match(cards[0].textContent, /Mood Junkie.*Hurt enough to be loved for real/);
  assert.match(cards[1].textContent, /Tune In.*Baile funk and phonk for a friend/);
  assert.equal(doc.querySelectorAll('iframe,script').length, 0, 'Opening picker does not load Spotify iframe');

  cards[0].click();
  const disclosure = doc.querySelector('[data-player-collapse]');
  assert.equal(picker.isOpen(), false, 'Selecting a cover leaves the playable dock on its own');
  assert.equal(disclosure.getAttribute('aria-expanded'), 'true');
  assert.equal(doc.activeElement, disclosure);
  assert.equal(doc.documentElement.dataset.musicWorld, 'ooo-dusk');
  assert.equal(toggle.classList.contains('is-themed'), true);
  assert.equal(doc.querySelector('[data-hero-music-reset]').hidden, false);

  toggle.click();
  assert.equal(disclosure.getAttribute('aria-expanded'), 'false', 'Browsing leaves the existing player in its small dock');
  const pickerClose = doc.querySelector('[data-hero-music-close]');
  assert.equal(doc.activeElement, pickerClose, 'Opening anchors focus to a stable popover control');
  disclosure.focus();
  assert.equal(picker.isOpen(), true, 'A stale dock focus transfer cannot close a just-opened picker');
  await Promise.resolve();
  assert.equal(doc.activeElement, pickerClose, 'The picker reclaims focus from that stale transfer');
  doc.querySelector('[data-hero-music-next]').click();
  assert.equal(disclosure.getAttribute('aria-expanded'), 'false', 'Previewing another world keeps the dock collapsed');
  let heroEscapeSawEvent = false;
  doc.getElementById('hero').addEventListener('keydown', () => { heroEscapeSawEvent = true; });
  doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(picker.isOpen(), false, 'Escape closes the music picker');
  assert.equal(heroEscapeSawEvent, false, 'Picker Escape does not leak to hero answer close handler');
  assert.equal(doc.activeElement, toggle, 'Escape returns focus to the music toggle button');
});

test('Hero music picker defaults to 1-at-a-time carousel, live-previews themes on slide without loading Spotify, and toggles All grid view', async t => {
  const dom = new JSDOM(`
    <div id="hero">
      <div class="hero-music-wrap">
        <button type="button" id="heroMusicToggle" aria-expanded="false" aria-controls="heroMusicPanel">Music</button>
        <section id="heroMusicPanel" hidden>
          <p data-hero-music-sub></p>
          <button type="button" data-hero-music-view aria-pressed="false" hidden>All</button>
          <button type="button" data-hero-music-reset hidden>Reset</button>
          <button type="button" data-hero-music-close>×</button>
          <div data-hero-music-body></div>
          <span data-hero-music-live></span>
        </section>
      </div>
    </div>`, { url: 'http://localhost:4173' });
  const doc = dom.window.document;
  const player = getSpotifyPlayer(doc);
  const picker = createHeroMusicPicker({
    toggle: doc.getElementById('heroMusicToggle'),
    panel: doc.getElementById('heroMusicPanel'),
    wrap: doc.querySelector('.hero-music-wrap'),
    async loadPlaylists() {
      return {
        status: 'ok',
        playlists: [
          { id: '4uWz0EbBaX2JYr0WZuSZIO', name: 'Mood Junkie', url: 'https://open.spotify.com/playlist/4uWz0EbBaX2JYr0WZuSZIO', image: null },
          { id: '66Dxmsf5mrsMl40Ti46Bdq', name: 'Truth', url: 'https://open.spotify.com/playlist/66Dxmsf5mrsMl40Ti46Bdq', image: null },
          { id: '6KBdW7kmx06LRLIoZqwTsf', name: 'Tune In', url: 'https://open.spotify.com/playlist/6KBdW7kmx06LRLIoZqwTsf', image: null },
        ],
      };
    },
  });
  t.after(() => { picker.destroy(); player.close(); dom.window.close(); });

  const panel = doc.getElementById('heroMusicPanel');
  doc.getElementById('heroMusicToggle').click();
  await settle();

  assert.equal(panel.dataset.pickerView, 'carousel', 'Starts in single-slide carousel mode');
  assert.equal(doc.querySelector('[data-hero-music-counter]').textContent, '1 / 3');
  const items = [...doc.querySelectorAll('.hero-music-item')];
  assert.equal(items[0].getAttribute('aria-hidden'), 'false');
  assert.equal(items[1].getAttribute('aria-hidden'), 'true');
  assert.equal(doc.querySelectorAll('iframe,script').length, 0, 'Carousel renders without loading Spotify iframe');

  // Slide right -> theme switches live to Truth ('transmutation'), still no Spotify iframe loaded until clicked!
  doc.querySelector('[data-hero-music-next]').click();
  assert.equal(doc.querySelector('[data-hero-music-counter]').textContent, '2 / 3');
  assert.equal(doc.documentElement.dataset.musicWorld, 'transmutation', 'Sliding carousel switches page theme live');
  assert.equal(doc.querySelectorAll('iframe,script').length, 0, 'Sliding carousel does not eagerly load Spotify iframe');

  items[1].querySelector('.hero-music-card').focus();
  doc.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  assert.equal(doc.activeElement, items[0].querySelector('.hero-music-card'), 'Enter will activate the visible cover after arrow navigation');
  items[0].querySelector('a').focus();
  doc.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(doc.activeElement, items[1].querySelector('a'), 'The external Spotify link follows the visible playlist too');

  // Slide via dot -> switches to Tune In ('castle-baile')
  doc.querySelector('[data-hero-music-dot="2"]').click();
  assert.equal(doc.documentElement.dataset.musicWorld, 'castle-baile');
  assert.equal(doc.querySelector('[data-hero-music-counter]').textContent, '3 / 3');

  // Toggle QOL All grid view -> reveals all 3 slides at once
  const viewBtn = doc.querySelector('[data-hero-music-view]');
  viewBtn.click();
  assert.equal(panel.dataset.pickerView, 'grid');
  assert.equal(viewBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(items.every(item => item.getAttribute('aria-hidden') === 'false'), true, 'Grid mode reveals every playlist at once');

  // Toggle back to carousel
  viewBtn.click();
  assert.equal(panel.dataset.pickerView, 'carousel');
});
