import { PLAYLIST_THEMES, getPlaylistTheme, applyPlaylistThemeTokens, clearPlaylistThemeTokens, getMusicAtmosphere } from './playlist-themes.js';
import { curatedCover, playlistCover } from './playlist-covers.js';
import { prefersReducedMotion, scrollBehavior } from './util.js';
import { createViewportReveal } from './viewport-reveal.js';

const players = new WeakMap(), apiLoads = new WeakMap(), paletteCache = new Map();
const API_URL = 'https://open.spotify.com/embed/iframe-api/v1';
const ID = /^[A-Za-z0-9]{22}$/;
const FALLBACK = [[87, 139, 120], [138, 107, 154], [160, 113, 86], [83, 125, 162]];

export function spotifyImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (url.hostname.endsWith('.scdn.co') || url.hostname.endsWith('.spotifycdn.com')) ? url.href : null;
  } catch { return null; }
}

export function normalizePlaylists(data) {
  const seen = new Set();
  return (Array.isArray(data?.playlists) ? data.playlists : []).slice(0, 24).flatMap(item => {
    if (!item || typeof item.id !== 'string' || !ID.test(item.id) || seen.has(item.id)) return [];
    seen.add(item.id);
    const artwork = typeof item.image === 'string' ? item.image : item.image?.url;
    return [{
      id: item.id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 160) : 'Playlist',
      url: `https://open.spotify.com/playlist/${item.id}`,
      ownerName: typeof item.ownerName === 'string' ? item.ownerName.slice(0, 120) : '',
      image: artwork && artwork === playlistCover(item.id) ? artwork : spotifyImage(artwork),
    }];
  });
}

// The eight public links belong to the portfolio. A live response can enrich
// those entries, including a partial response in a different order.
export function curatedPlaylists(data) {
  const live = new Map(normalizePlaylists(data?.status === 'ok' ? data : null).map(p => [p.id, p]));
  return Object.values(PLAYLIST_THEMES).map(({ id, name }) => {
    const fresh = live.get(id);
    return {
      id, name: fresh && fresh.name !== 'Playlist' ? fresh.name : name,
      url: `https://open.spotify.com/playlist/${id}`, ownerName: fresh?.ownerName || '',
      image: curatedCover(id, fresh?.image),
    };
  });
}

const toPlaylist = item => normalizePlaylists({ playlists: [item] })[0];

export function paletteFromPixels(pixels) {
  const sum = [0, 0, 0];
  let total = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 200) continue;
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const hi = Math.max(...rgb), lo = Math.min(...rgb);
    if (hi < 24 || lo > 235) continue;
    const weight = 0.2 + (hi - lo) / 255;
    rgb.forEach((channel, j) => { sum[j] += channel * weight; });
    total += weight;
  }
  return total ? sum.map(channel => Math.round(channel / total)) : null;
}

function sampleCover(doc, url) {
  if (!url) return Promise.resolve(null);
  if (paletteCache.has(url)) return paletteCache.get(url);
  const promise = new Promise(resolve => {
    const image = new doc.defaultView.Image();
    let finished = false;
    const finish = value => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      image.onload = image.onerror = null;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 5000);
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        const canvas = doc.createElement('canvas');
        canvas.width = canvas.height = 24;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return finish(null);
        context.drawImage(image, 0, 0, 24, 24);
        finish(paletteFromPixels(context.getImageData(0, 0, 24, 24).data));
      } catch { finish(null); }
    };
    image.onerror = () => finish(null);
    image.src = url;
  });
  if (paletteCache.size >= 32) paletteCache.delete(paletteCache.keys().next().value);
  paletteCache.set(url, promise);
  return promise;
}

function loadAPI(doc) {
  const win = doc.defaultView;
  if (apiLoads.has(win)) return apiLoads.get(win);
  const promise = new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    const previous = win.onSpotifyIframeApiReady;
    let done = false;
    const finish = (api, error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      script.onerror = null;
      if (win.onSpotifyIframeApiReady === ready) win.onSpotifyIframeApiReady = previous;
      if (error) { script.remove(); apiLoads.delete(win); reject(error); }
      else resolve(api);
    };
    const ready = api => {
      try { previous?.(api); } catch {}
      finish(api?.createController ? api : null, api?.createController ? null : new Error('Spotify API unavailable'));
    };
    const timer = setTimeout(() => finish(null, new Error('Spotify took too long to load')), 15000);
    win.onSpotifyIframeApiReady = ready;
    script.src = API_URL;
    script.async = true;
    script.onerror = () => finish(null, new Error('Spotify could not load'));
    doc.head.appendChild(script);
  });
  apiLoads.set(win, promise);
  return promise;
}

const mixRgb = (rgb, base, amount) =>
  `rgb(${rgb.map((v, i) => Math.round(base[i] * (1 - amount) + v * amount)).join(' ')})`;

export function getSpotifyPlayer(doc) {
  if (players.has(doc)) return players.get(doc);
  let selected = null, controller = null, dock = null, creating = null, loadedId = null;
  let phase = 'idle', generation = 0, selectionVersion = 0, loadedVersion = 0, themeEnabled = false;
  let controllerReady = false, awaitingPlayback = true, lastPlayingURI = null, blockedPlaybackURI = null;
  let activeColor = FALLBACK[0];
  let controlReveal = null;
  let activeTheme = null;
  const listeners = new Set();
  const root = doc.documentElement;
  const atmosphere = getMusicAtmosphere(doc);

  const snapshotState = () => ({
    selectedId: selected?.id || null,
    selectedName: selected?.name || null,
    phase,
    themeEnabled,
    theme: themeEnabled ? activeTheme : null,
  });

  function emitThemeEvent() {
    const win = doc.defaultView;
    if (win?.CustomEvent) win.dispatchEvent(new win.CustomEvent('portfolio-music-theme', { detail: snapshotState() }));
  }

  function notify() {
    const snap = snapshotState();
    for (const fn of listeners) {
      try { fn(snap); } catch {}
    }
    emitThemeEvent();
  }

  function applyFallbackPalette(rgb) {
    root.style.setProperty('--music-page', mixRgb(rgb, [5, 8, 12], 0.18));
    root.style.setProperty('--music-zone', mixRgb(rgb, [250, 251, 246], 0.16));
    root.style.setProperty('--music-accent', mixRgb(rgb, [235, 244, 239], 0.40));
  }

  function paintThemeFor(playlistId) {
    const curated = getPlaylistTheme(playlistId);
    if (curated) {
      activeTheme = curated;
      applyPlaylistThemeTokens(root, curated);
      atmosphere.setTheme(curated);
      return true;
    }
    activeTheme = null;
    clearPlaylistThemeTokens(root);
    root.dataset.musicTheme = playlistId;
    applyFallbackPalette(activeColor);
    atmosphere.setTheme(null);
    return false;
  }

  function paintTheme() {
    if (!themeEnabled || !selected) return;
    paintThemeFor(selected.id);
    emitThemeEvent();
  }

  function syncArtCredit() {
    const credit = dock?.querySelector('[data-art-credit]');
    if (credit) credit.hidden = !(themeEnabled && getPlaylistTheme(selected?.id)?.effect === 'ooo-dusk');
  }

  function setCollapsed(collapsed) {
    if (!dock) return;
    if (collapsed) controlReveal?.cancel();
    dock.classList.toggle('is-collapsed', collapsed);
    const btn = dock.querySelector('[data-player-collapse]');
    if (!btn) return;
    btn.setAttribute('aria-expanded', String(!collapsed));
    btn.setAttribute('aria-label', `${collapsed ? 'Expand' : 'Collapse'} Spotify player${selected ? ' for ' + selected.name : ''}`);
    btn.title = btn.getAttribute('aria-label');
    dock.querySelector('.spotify-player-footer').hidden = collapsed;
    dock.querySelector('.spotify-player-content').inert = collapsed;
  }

  function focusControls() {
    if (!dock) return;
    const disclosure = dock.querySelector('[data-player-collapse]');
    disclosure.focus({ preventScroll: true });
    const win = doc.defaultView;
    controlReveal ??= createViewportReveal(win, () => {
      if (!dock || doc.activeElement !== disclosure) return null;
      const bounds = dock.getBoundingClientRect();
      const top = win.visualViewport?.offsetTop || 0;
      const bottom = top + (win.visualViewport?.height || win.innerHeight);
      return bounds.bottom > bottom || bounds.top < top ? bounds : null;
    }, () => prefersReducedMotion(win));
    controlReveal.request(dock.parentElement);
  }

  function resetColors() {
    themeEnabled = false;
    activeTheme = null;
    clearPlaylistThemeTokens(root);
    atmosphere.setTheme(null);
    syncArtCredit();
    notify();
  }

  function syncCards() {
    for (const button of doc.querySelectorAll('[data-playlist]')) {
      const active = button.dataset.playlist === selected?.id;
      button.setAttribute('aria-pressed', String(active));
      const card = button.closest('.spotify-playlist, .hero-music-item');
      card?.classList.toggle('is-selected', active);
      card?.classList.toggle('is-playing', active && phase === 'playing');
      const hint = button.querySelector('.spotify-selection-hint, .hero-music-status');
      if (hint) {
        hint.textContent = !active ? 'Select playlist'
          : phase === 'playing' ? 'Playing'
          : phase === 'paused' ? 'Paused'
          : phase === 'buffering' ? 'Buffering…'
          : 'Selected';
      }
    }
  }

  function update(next = phase) {
    phase = next;
    if (selected) root.dataset.musicPlayback = phase;
    else delete root.dataset.musicPlayback;
    if (dock) {
      dock.querySelector('[data-player-name]').textContent = selected?.name || 'Spotify';
      const tag = dock.querySelector('[data-player-vibe]');
      if (tag) {
        const vibe = getPlaylistTheme(selected?.id)?.tag || '';
        tag.textContent = vibe;
        tag.hidden = !vibe;
      }
      syncArtCredit();
      dock.querySelector('iframe')?.setAttribute('title', `Spotify playlist player: ${selected?.name || 'Spotify'}`);
      dock.querySelector('[data-player-link]').href = selected?.url || 'https://open.spotify.com/';
      dock.querySelector('[data-player-state]').textContent = {
        loading: 'Loading Spotify…',
        ready: 'Press play in Spotify.',
        selected: 'Playlist selected. Press play in Spotify.',
        playing: 'Playing on Spotify',
        paused: 'Paused',
        buffering: 'Buffering…',
        error: 'Player unavailable. Open this playlist in Spotify or select it to retry.',
      }[phase] || '';
    }
    syncCards();
    notify();
  }

  function close() {
    controlReveal?.destroy();
    controlReveal = null;
    const visibleOrigin = dock?.contains(doc.activeElement)
      ? (doc.querySelector(`.spotify-playlist [data-playlist="${selected?.id}"]`) || doc.getElementById('heroMusicToggle'))
      : null;
    generation++;
    selectionVersion++;
    const old = controller;
    controller = null; creating = null; loadedId = null; loadedVersion = 0;
    controllerReady = false; awaitingPlayback = true; lastPlayingURI = blockedPlaybackURI = null;
    try { Promise.resolve(old?.pause?.()).catch(() => {}); } catch {}
    try { old?.destroy(); } catch {}
    dock?.remove(); dock = null; selected = null;
    root.classList.remove('has-music-dock');
    themeEnabled = false; activeTheme = null;
    clearPlaylistThemeTokens(root);
    atmosphere.clear();
    update('idle');
    visibleOrigin?.focus({ preventScroll: true });
  }

  function createDock() {
    if (dock) return;
    dock = doc.createElement('aside');
    dock.className = 'spotify-player-dock';
    dock.setAttribute('aria-label', 'Spotify player');
    dock.innerHTML = `
      <div class="spotify-player-heading">
        <button type="button" data-player-collapse aria-expanded="true" aria-controls="spotify-player-content spotify-player-links" aria-label="Collapse Spotify player">
          <img class="spotify-logo" src="assets/spotify-logo-white.svg" alt="" width="58" height="16" />
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <div class="spotify-player-footer" id="spotify-player-links">
          <a data-player-link target="_blank" rel="noopener noreferrer">Open ↗<span class="sr-only"> in Spotify (opens in a new tab)</span></a>
          <button type="button" class="spotify-browse">Playlists</button>
          <button type="button" data-colors-reset aria-label="Reset page colors">Reset</button>
        </div>
        <button type="button" data-player-close aria-label="Close Spotify player and stop playback">×</button>
      </div>
      <div class="spotify-player-content" id="spotify-player-content">
        <div class="spotify-player-meta"><strong data-player-name></strong><span class="spotify-player-vibe" data-player-vibe hidden></span></div>
        <p data-player-state role="status" aria-live="polite"></p>
        <div data-player-mount></div>
        <p class="spotify-art-credit" data-art-credit hidden>Art: Pangborn, after Moebius &amp; Ward</p>
      </div>`;
    dock.querySelector('[data-player-close]').addEventListener('click', close);
    dock.querySelector('.spotify-browse').addEventListener('click', () => {
      const behavior = scrollBehavior(doc.defaultView);
      const card = doc.querySelector(`.spotify-playlist [data-playlist="${selected?.id}"]`);
      if (card) {
        card.focus({ preventScroll: true });
        card.scrollIntoView?.({ block: 'center', behavior });
        return;
      }
      const heroToggle = doc.getElementById('heroMusicToggle');
      if (heroToggle) {
        heroToggle.scrollIntoView?.({ block: 'nearest', behavior });
        if (heroToggle.getAttribute('aria-expanded') !== 'true') heroToggle.click();
        heroToggle.focus({ preventScroll: true });
        return;
      }
      doc.querySelector('.tab-btn[data-tab="activity"]')?.click();
    });
    dock.querySelector('[data-colors-reset]').addEventListener('click', resetColors);
    dock.querySelector('[data-player-collapse]').addEventListener('click', () => setCollapsed(!dock.classList.contains('is-collapsed')));
    const heroEl = doc.getElementById('hero');
    if (heroEl?.parentNode) heroEl.after(dock);
    else doc.body.appendChild(dock);
    root.classList.add('has-music-dock');
  }

  function loadSelection() {
    if (!controller || !controllerReady || !selected || loadedId === selected.id) return;
    blockedPlaybackURI = lastPlayingURI;
    awaitingPlayback = true;
    loadedVersion = selectionVersion;
    try { Promise.resolve(controller.pause?.()).catch(() => {}); } catch {}
    controller.loadEntity(`spotify:playlist:${selected.id}`);
    loadedId = selected.id;
    update('selected');
  }

  function playerFailure() {
    try { controller?.destroy(); } catch {}
    controller = null; loadedId = null; controllerReady = false;
    if (!dock || !selected) return;
    dock.querySelectorAll('iframe').forEach(frame => frame.remove());
    if (!dock.querySelector('[data-player-mount]')) {
      const mount = doc.createElement('div');
      mount.dataset.playerMount = '';
      dock.querySelector('[data-player-state]').after(mount);
    }
    update('error');
  }

  async function ensureController() {
    if (controller) {
      try { loadSelection(); return; }
      catch { playerFailure(); return; }
    }
    if (creating) return creating;
    const epoch = generation;
    creating = (async () => {
      const api = await loadAPI(doc);
      if (epoch !== generation || !selected || !dock?.isConnected) return;
      const initialId = selected.id;
      const initialVersion = selectionVersion;
      await new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error('Spotify player did not initialize')); } }, 15000);
        try {
          api.createController(dock.querySelector('[data-player-mount]'), { uri: `spotify:playlist:${initialId}`, width: '100%', height: 80 }, value => {
            clearTimeout(timer);
            if (settled || epoch !== generation || !selected || !dock?.isConnected) {
              try { value.destroy(); } catch {}
              resolve();
              return;
            }
            settled = true;
            controller = value;
            loadedId = initialId;
            loadedVersion = initialVersion;
            try {
              const current = () => controller === value && generation === epoch && !!selected && loadedVersion === selectionVersion;
              value.addListener('ready', () => {
                if (controller !== value || generation !== epoch || !selected) return;
                try {
                  controllerReady = true;
                  loadSelection();
                  if (phase === 'loading') update('ready');
                } catch { playerFailure(); }
              });
              value.addListener('playback_started', event => {
                const uri = event?.data?.playingURI;
                if (!current() || typeof uri !== 'string' || (awaitingPlayback && uri === blockedPlaybackURI)) return;
                awaitingPlayback = false;
                lastPlayingURI = uri;
                blockedPlaybackURI = null;
                update('playing');
              });
              value.addListener('playback_update', event => {
                if (!current() || typeof event?.data?.isPaused !== 'boolean') return;
                const uri = event.data.playingURI;
                if (awaitingPlayback && (typeof uri !== 'string' || uri === blockedPlaybackURI)) return;
                if (typeof uri === 'string') lastPlayingURI = uri;
                const next = event.data.isBuffering ? 'buffering' : event.data.isPaused ? 'paused' : 'playing';
                if (next === 'playing') { awaitingPlayback = false; blockedPlaybackURI = null; }
                if (phase !== next) update(next);
              });
              loadSelection();
              resolve();
            } catch (error) { reject(error); }
          });
        } catch (error) { clearTimeout(timer); settled = true; reject(error); }
      });
    })().catch(() => {
      if (epoch === generation && selected) playerFailure();
    }).finally(() => { if (epoch === generation) creating = null; });
    return creating;
  }

  function previewTheme(item) {
    const playlist = toPlaylist(item);
    if (!playlist) return;
    if (dock?.isConnected) { void select(playlist, { expand: false }); return; }
    themeEnabled = true;
    const version = ++selectionVersion;
    activeColor = FALLBACK[playlist.id.charCodeAt(0) % FALLBACK.length];
    const isCurated = paintThemeFor(playlist.id);
    notify();
    if (!isCurated) {
      void sampleCover(doc, playlist.image).then(rgb => {
        if (rgb && version === selectionVersion && themeEnabled && !selected) {
          activeColor = rgb;
          applyFallbackPalette(rgb);
        }
      });
    }
  }

  async function select(item, { expand = true } = {}) {
    const playlist = toPlaylist(item);
    if (!playlist) return;
    selected = playlist;
    const version = ++selectionVersion;
    themeEnabled = true;
    activeColor = FALLBACK[playlist.id.charCodeAt(0) % FALLBACK.length];
    paintTheme();
    createDock();
    setCollapsed(!expand && dock.classList.contains('is-collapsed'));
    if (controller && loadedId === selected.id) loadedVersion = version;
    update(controller && loadedId === selected.id ? phase : 'loading');
    if (!getPlaylistTheme(playlist.id)) {
      void sampleCover(doc, playlist.image).then(rgb => {
        if (rgb && version === selectionVersion && selected) {
          activeColor = rgb;
          paintTheme();
        }
      });
    }
    await ensureController();
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    listener(snapshotState());
    return () => listeners.delete(listener);
  }

  const player = {
    select, previewTheme, close, collapse: () => setCollapsed(true), focusControls, resetColors, syncCards, subscribe,
    get selectedId() { return selected?.id || null; },
    get state() { return phase; },
    get themeEnabled() { return themeEnabled; },
    get snapshot() { return snapshotState(); },
  };
  players.set(doc, player);
  doc.defaultView.addEventListener('pagehide', close);
  return player;
}
