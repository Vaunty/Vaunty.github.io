import { ACTIVITY } from './activity-config.js';
import { linkGroup } from './entry-links.js';
import { curatedPlaylists, getSpotifyPlayer } from './spotify-player.js';
import { getPlaylistTheme } from './playlist-themes.js';
import { playlistCover, playlistCoverSources } from './playlist-covers.js';
import { esc, safeExternalUrl } from './util.js';
import { richText } from './rich-text.js';
import { PLAYTESTING } from './content.js';

const num = (v, digits = 1) => Number.isFinite(v) ? v.toLocaleString(undefined, { maximumFractionDigits: digits }) : '—';
const stamp = v => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown'; };
const link = (url, label, className = 'source-link') => `<a class="${className}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗<span class="sr-only"> (opens in a new tab)</span></a>`;
const metrics = list => `<dl class="activity-metrics">${list.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const unavailable = data => `<p class="activity-note">${data?.status === 'not_connected' ? 'Not connected yet.' : 'Live stats are temporarily unavailable.'}</p>`;

const MODE_LABELS = { ranked: 'Ranked', casual: 'Casual', worldTour: 'World Tour', total: 'All modes' };
const SERVICES = ['finals', 'spotify'];
const cache = new Map();
let pending = null;

const cached = name => {
  const entry = cache.get(name);
  return entry && Date.now() < entry.expires ? entry.data : null;
};
const snapshot = () => Object.fromEntries(SERVICES.map(name => [name, cached(name)]));

function loadActivity(retry = false) {
  // Re-entry and repeated retry clicks share one request; fresh services stay cached.
  if (pending) return pending;
  if (!ACTIVITY.endpoint) return Promise.resolve(Object.fromEntries(SERVICES.map(name => [name, { status: 'not_connected' }])));
  const refresh = SERVICES.filter(name => !cached(name) || (retry && cached(name).status === 'unavailable'));
  if (!refresh.length) return Promise.resolve(snapshot());
  pending = Promise.resolve()
    .then(() => fetch(ACTIVITY.endpoint, { signal: AbortSignal.timeout(12000) }))
    .then(response => { if (!response.ok) throw new Error('unavailable'); return response.json(); })
    .catch(() => null)
    .then(data => {
      const now = Date.now();
      for (const name of refresh) {
        const value = ['ok', 'not_connected'].includes(data?.[name]?.status) ? data[name] : { status: 'unavailable' };
        cache.set(name, { data: value, expires: now + (value.status === 'unavailable' ? 30000 : 600000) });
      }
      return snapshot();
    })
    .finally(() => { pending = null; });
  return pending;
}

function consolidateFinals(data) {
  const modes = Array.isArray(data?.modes) ? data.modes : [];
  const withStats = modes.filter(m => m?.stats && Object.values(m.stats).some(Number.isFinite));
  const totalMode = withStats.find(m => m.mode === 'total');
  const sourceModes = totalMode ? [totalMode] : withStats;
  const sum = field => {
    const vals = sourceModes.map(m => m.stats?.[field]).filter(Number.isFinite);
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const kills = sum('kills'), deaths = sum('deaths'), roundsWon = sum('roundsWon'), roundsPlayed = sum('roundsPlayed'), revives = sum('revivesDone');
  const kd = kills !== null && deaths !== null && deaths > 0 ? kills / deaths : null;
  const winRate = roundsWon !== null && roundsPlayed !== null && roundsPlayed > 0 ? (roundsWon / roundsPlayed) * 100 : null;

  const weaponGroups = Array.isArray(data?.weapons) ? data.weapons : [];
  const totalWeapons = weaponGroups.find(w => w?.mode === 'total' && w.items?.length);
  const wSources = totalWeapons ? [totalWeapons] : weaponGroups.filter(w => w?.mode !== 'total');
  const byWeapon = new Map();
  for (const group of wSources) {
    for (const item of group?.items || []) {
      if (!item?.name) continue;
      const prev = byWeapon.get(item.name) || { name: item.name, kills: 0, damage: 0 };
      prev.kills += Number.isFinite(item.kills) ? item.kills : 0;
      prev.damage += Number.isFinite(item.damage) ? item.damage : 0;
      byWeapon.set(item.name, prev);
    }
  }
  const topWeapons = [...byWeapon.values()]
    .filter(w => w.kills > 0 || w.damage > 0)
    .sort((a, b) => b.kills - a.kills || b.damage - a.damage)
    .slice(0, 3);

  const modeNames = [...new Set(withStats.filter(m => m.mode !== 'total').map(m => MODE_LABELS[m.mode] || m.mode))];
  const capturedTimes = withStats.map(m => m.capturedAt).filter(Boolean).sort();
  return { kills, kd, roundsWon, winRate, revives, topWeapons, modeNames, capturedAt: capturedTimes.at(-1) || null };
}

function finalsCard(data) {
  const credit = `<p class="activity-credit">Data from ${link('https://finals.id', 'Finals.ID')} · ${link('https://creativecommons.org/licenses/by-nc-sa/4.0/', 'CC BY-NC-SA 4.0', '')}</p>`;
  if (data?.status !== 'ok') return unavailable(data) + link(ACTIVITY.finalsProfile, 'THE FINALS profile');
  const h = consolidateFinals(data);
  const pairs = [];
  if (h.kills !== null) pairs.push(['Eliminations', num(h.kills, 0)]);
  if (h.kd !== null) pairs.push(['K/D ratio', num(h.kd, 2)]);
  if (h.roundsWon !== null) pairs.push(['Rounds won', h.winRate !== null ? `${num(h.roundsWon, 0)} (${num(h.winRate, 0)}%)` : num(h.roundsWon, 0)]);
  if (h.revives !== null) pairs.push(['Revives', num(h.revives, 0)]);
  const summary = pairs.length ? metrics(pairs) : '<p class="activity-note">No career highlights are available yet.</p>';
  const weaponsHtml = h.topWeapons.length
    ? `<h4>Top weapons</h4><ul class="activity-list">${h.topWeapons.map(w => `<li><strong>${esc(w.name)}</strong><span>${num(w.kills, 0)} eliminations · ${num(w.damage, 0)} damage</span></li>`).join('')}</ul>`
    : '';
  const scopeNote = h.modeNames.length ? `Career highlights across ${h.modeNames.join(', ')}` : 'Career highlights';
  const metaNote = `<p class="activity-note">${esc(scopeNote)}${h.capturedAt ? ` · Updated ${esc(stamp(h.capturedAt))}` : ''}</p>`;
  const profileHref = safeExternalUrl(data.profileUrl, ['finals.id'], ACTIVITY.finalsProfile);
  return `${summary}${weaponsHtml}${metaNote}${link(profileHref, 'THE FINALS profile')}${credit}`;
}

export async function loadSpotifyPlaylists(retry = false) {
  const data = await loadActivity(retry);
  const spotify = data?.spotify || { status: 'unavailable' };
  return { status: spotify.status, playlists: curatedPlaylists(spotify) };
}

export const currentSpotifyPlaylists = () => curatedPlaylists(cached('spotify'));

// Update card content in place. A visitor can be touching, tabbing through or
// playing a slide while live metadata arrives, or while another service retries.
export function syncPlaylistDetails(root, playlists) {
  playlists.forEach((p, index) => {
    const button = root.querySelector(`[data-playlist="${p.id}"]`);
    if (!button) return;
    const small = button.classList.contains('hero-music-card');
    const card = button.parentElement;
    const name = button.querySelector('.hero-music-name, .spotify-playlist-name');
    if (name.textContent !== p.name) {
      name.textContent = p.name;
      button.setAttribute('aria-label', `Select ${p.name} and load its Spotify player`);
      if (small) card.querySelector('.hero-music-ext').setAttribute('aria-label', `Open ${p.name} in Spotify (opens in a new tab)`);
      root.querySelector(`[data-gallery-dot="${index}"], [data-hero-music-dot="${index}"]`)?.setAttribute('aria-label', `Show ${p.name}`);
    }
    if (!small) {
      const owner = card.querySelector('.spotify-owner');
      if (p.ownerName) {
        const credit = owner || root.ownerDocument.createElement('p');
        if (!owner) { credit.className = 'spotify-owner'; button.after(credit); }
        if (credit.textContent !== 'By ' + p.ownerName) credit.textContent = 'By ' + p.ownerName;
      } else owner?.remove();
    }
    const art = button.querySelector('.hero-music-art, .spotify-artwork');
    const source = p.image || '';
    const current = art.querySelector('img');
    const alt = `${p.name} playlist cover`;
    if (current) current.alt = alt;
    if (art.dataset.source === source) return;
    art.dataset.source = source;

    const newImage = () => {
      const img = root.ownerDocument.createElement('img');
      img.width = img.height = small ? 160 : 640;
      img.decoding = 'async'; img.draggable = false; img.alt = alt;
      return img;
    };
    const missing = () => {
      const label = root.ownerDocument.createElement('span');
      label.className = small ? 'hero-music-art-missing' : 'spotify-artwork-missing';
      label.textContent = small ? 'No art' : 'Artwork unavailable';
      art.replaceChildren(label);
    };
    if (!source) { missing(); return; }
    const local = playlistCover(p.id);
    const first = local || source;
    if (current?.getAttribute('src') !== first) {
      const img = newImage();
      if (!small) img.loading = 'lazy';
      if (local) {
        img.sizes = small ? '64px' : 'auto, (max-width: 480px) calc(100vw - 6.5rem), 354px';
        img.srcset = playlistCoverSources(p.id);
      }
      img.addEventListener('error', () => { if (img.parentNode === art) missing(); }, { once: true });
      img.src = first;
      art.replaceChildren(img);
    }
    if (local && source !== local) {
      // Keep the bundled art visible until its replacement actually loads. A
      // failed or superseded update never leaves the card blank.
      const replacement = newImage();
      replacement.addEventListener('load', () => {
        if (art.dataset.source !== source) return;
        replacement.alt = `${name.textContent} playlist cover`;
        art.replaceChildren(replacement);
      }, { once: true });
      replacement.src = source;
    }
  });
}

function spotifyCard(playlists) {
  return `<div class="spotify-gallery-intro"><p class="activity-note">I order each mix from the first track to the last. Choose a cover to load the Spotify player and change the scenery.</p><button type="button" class="spotify-reset" data-colors-reset>Reset colors</button></div><div class="spotify-carousel" role="region" aria-roledescription="carousel" aria-label="Spotify playlists"><div class="spotify-playlist-grid" tabindex="0" aria-label="Swipe or use arrow keys to browse playlists">${playlists.map((p, index) => {
    const theme = getPlaylistTheme(p.id);
    return `<article class="spotify-playlist" role="group" aria-roledescription="slide" aria-label="${index + 1} of ${playlists.length}"><button type="button" class="spotify-cover-button" data-playlist="${esc(p.id)}" aria-pressed="false" aria-label="Select ${esc(p.name)} and load its Spotify player"><span class="spotify-artwork"></span><span class="spotify-playlist-name">${esc(p.name)}</span>${theme ? `<span class="spotify-vibe-tag">${esc(theme.tag)}</span>` : ''}<span class="spotify-selection-hint">Select playlist</span></button>${p.ownerName ? `<p class="spotify-owner">By ${esc(p.ownerName)}</p>` : ''}<span class="spotify-attribution"><img class="spotify-logo" src="assets/spotify-logo-white.svg" alt="Spotify" width="88" height="24" /></span>${link(p.url, 'Open in Spotify')}</article>`;
  }).join('')}</div><div class="spotify-carousel-controls"><button type="button" data-gallery-prev aria-label="Previous playlist">&#8249;</button><div class="spotify-gallery-dots" aria-label="Choose a playlist">${playlists.map((p, i) => `<button type="button" data-gallery-dot="${i}" aria-label="Show ${esc(p.name)}"${i === 0 ? ' aria-current="true"' : ''}></button>`).join('')}</div><button type="button" data-gallery-next aria-label="Next playlist">&#8250;</button><span data-gallery-counter aria-live="polite">1 / ${playlists.length}</span></div></div>`;
}

export function primePlaylistArtwork(track, value) {
  for (const candidate of [value - 1, value, value + 1]) {
    const image = track.children[candidate]?.querySelector('.spotify-artwork img[loading="lazy"]');
    if (image) image.loading = 'eager';
  }
}

function setupSpotifyCarousel(cell) {
  const carousel = cell.querySelector('.spotify-carousel');
  if (!carousel) return;
  const track = carousel.querySelector('.spotify-playlist-grid');
  const dots = [...carousel.querySelectorAll('[data-gallery-dot]')];
  const previous = carousel.querySelector('[data-gallery-prev]');
  const next = carousel.querySelector('[data-gallery-next]');
  const counter = carousel.querySelector('[data-gallery-counter]');
  const win = cell.ownerDocument.defaultView;
  let index = 0, frame = 0, drag = null, suppressClick = false;
  const sync = value => {
    index = Math.max(0, Math.min(dots.length - 1, value));
    primePlaylistArtwork(track, index);
    dots.forEach((dot, i) => i === index ? dot.setAttribute('aria-current', 'true') : dot.removeAttribute('aria-current'));
    previous.disabled = index === 0;
    next.disabled = index === dots.length - 1;
    counter.textContent = `${index + 1} / ${dots.length}`;
  };
  const go = value => {
    sync(value);
    track.scrollTo({ left: index * track.clientWidth, behavior: win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  sync(0);
  // Rotating a phone or resizing the window changes the slide width; keep the current
  // playlist in view instead of leaving the track parked between two slides.
  if (win.ResizeObserver) new win.ResizeObserver(() => track.scrollTo({ left: index * track.clientWidth })).observe(track);
  track.addEventListener('scroll', () => {
    if (frame) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      if (track.clientWidth) sync(Math.round(track.scrollLeft / track.clientWidth));
    });
  }, { passive: true });
  carousel.addEventListener('click', event => {
    if (suppressClick) { suppressClick = false; event.preventDefault(); event.stopPropagation(); return; }
    if (event.target.closest('[data-gallery-prev]')) go(index - 1);
    else if (event.target.closest('[data-gallery-next]')) go(index + 1);
    else {
      const dot = event.target.closest('[data-gallery-dot]');
      if (dot) go(Number(dot.dataset.galleryDot));
    }
  });
  carousel.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      go(index + (event.key === 'ArrowRight' ? 1 : -1));
      if (event.target.closest('.spotify-playlist')) {
        const control = event.target.closest('a') ? 'a' : '.spotify-cover-button';
        track.children[index]?.querySelector(control)?.focus({ preventScroll: true });
      }
    }
  });
  // Touch and trackpads retain native momentum; only mouse dragging needs help.
  track.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = { x: event.clientX, left: track.scrollLeft, moved: false, id: event.pointerId };
  });
  track.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 6) return;
    if (!drag.moved) { drag.moved = true; track.setPointerCapture(event.pointerId); track.classList.add('is-dragging'); }
    track.scrollLeft = drag.left - dx;
  });
  const finish = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    track.classList.remove('is-dragging');
    if (moved) {
      suppressClick = true;
      win.setTimeout(() => { suppressClick = false; }, 0);
      go(Math.round(track.scrollLeft / track.clientWidth));
    }
  };
  track.addEventListener('pointerup', finish);
  track.addEventListener('pointercancel', finish);
}

// Each game is a tile with its official icon, linking to its Roblox page or community.
function playtestingCard(p) {
  const games = p.people.map(game => {
    const url = safeExternalUrl(game.url, ['roblox.com', 'youtube.com']);
    const initials = game.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('');
    const icon = game.avatar
      ? `<img src="${esc(game.avatar)}" alt="" width="44" height="44" loading="lazy" decoding="async">`
      : `<span class="playtest-initials" aria-hidden="true">${esc(initials)}</span>`;
    const label = `<span class="playtest-label"><span class="playtest-name">${esc(game.name)}</span><span class="playtest-role">${esc(game.role)}</span></span>`;
    return `<li>${url
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon}${label}<span class="sr-only"> (opens in a new tab)</span></a>`
      : `<span class="playtest-game">${icon}${label}</span>`}</li>`;
  });
  const links = [...(p.link ? [{ href: p.link, label: p.linkLabel }] : []), ...(p.links || []),
    ...[].concat(p.galleryPhoto || []).map(photo => ({ href: `assets/gallery/${photo.file}.webp`, label: photo.label, gallery: true }))];
  const otherGames = games.slice(3);
  return `<section class="activity-card activity-playtesting" id="card-activity-${esc(p.id)}" data-card-id="${esc(p.id)}" tabindex="-1">
    <header class="playtest-heading"><h3>${esc(p.title)}</h3><p class="activity-meta">${esc(p.meta)}</p>
      <img src="${esc(p.org.logo)}" srcset="${esc(p.org.logoSrcset)}" sizes="auto, 208px" alt="" width="720" height="181" loading="lazy" decoding="async"></header>
    <div class="playtest-description">${p.desc.split('\n\n').map(paragraph => `<p>${richText(paragraph)}</p>`).join('')}</div>
    <ul class="playtest-games" aria-label="${esc(p.creditLabel)}">${games.slice(0, 3).join('')}</ul>
    ${otherGames.length ? `<details class="entry-disclosure playtest-others"><summary>More playtesting credits <span class="entry-count">(${otherGames.length})</span></summary>
      <ul class="playtest-games" aria-label="More playtesting credits">${otherGames.join('')}</ul></details>` : ''}
    ${linkGroup(links)}
  </section>`;
}

export async function renderActivity(body) {
  let playlists = currentSpotifyPlaylists();
  body.innerHTML = `<div class="activity-grid">
    <section class="activity-card activity-music"><h3>Spotify</h3><div data-service="spotify">${spotifyCard(playlists)}</div></section>
    <section class="activity-card activity-finals"><img class="finals-wordmark" src="assets/logos/the-finals.webp" width="2500" height="1155" loading="lazy" decoding="async" alt=""><h3>THE FINALS · Highlights</h3><div data-service="finals" aria-live="polite"><p class="activity-note">Loading highlights…</p>${link(ACTIVITY.finalsProfile, 'THE FINALS profile')}</div></section>
    <section class="activity-card"><h3>Making and preserving games</h3>
      <p>Playing Minecraft with friends on CosmicPvP made me curious about how servers work. At Kean, I wrote about preserving delisted games and helped redesign a Roblox capture-the-flag prototype as a one-ball arena. I also playtest Roblox games in closed testing.</p>
      ${linkGroup([
        { href: '#/timeline/breakbricks-roblox', label: 'How we redesigned BreakBricks in Roblox Studio' },
        { href: '#/timeline/game-preservation', label: 'My case for preserving delisted games' },
      ])}
    </section>
    ${playtestingCard(PLAYTESTING)}
  </div><div class="activity-recovery" hidden><p class="activity-note" data-activity-status role="status" tabindex="-1"></p><button type="button" class="activity-button" data-activity-retry>Retry unavailable stats</button></div>`;
  const grid = body.querySelector('.activity-grid');
  const music = grid.querySelector('[data-service="spotify"]');
  syncPlaylistDetails(music, playlists);
  setupSpotifyCarousel(music);
  getSpotifyPlayer(body.ownerDocument).syncCards();
  const recovery = body.querySelector('.activity-recovery');
  const retryButton = body.querySelector('[data-activity-retry]');
  const status = body.querySelector('[data-activity-status]');
  const rendered = { spotify: cached('spotify') };
  let busy = false, hasRetried = false;

  function paint(data, loading = false) {
    let failed = false;
    for (const name of SERVICES) {
      const cell = grid.querySelector(`[data-service="${name}"]`);
      const value = data?.[name] || (loading ? rendered[name] : null);
      failed ||= value?.status === 'unavailable';
      cell.setAttribute('aria-busy', String(name === 'finals' && loading && (!data?.[name] || value?.status === 'unavailable')));
      if (value && rendered[name] !== value) {
        rendered[name] = value;
        if (name === 'finals') cell.innerHTML = finalsCard(value);
        else if (value.status === 'ok') {
          playlists = curatedPlaylists(value);
          syncPlaylistDetails(music, playlists);
        }
      }
    }
    recovery.hidden = !failed && !hasRetried;
    retryButton.hidden = !failed;
    retryButton.disabled = loading;
    retryButton.textContent = loading ? 'Retrying…' : 'Retry unavailable stats';
    status.textContent = loading && hasRetried ? 'Checking live details…'
      : failed ? 'Some live details are unavailable. You can still browse the playlists or open my THE FINALS profile.'
      : hasRetried ? 'Activity updated.' : '';
  }

  async function refresh(retry = false) {
    if (busy) return;
    busy = true;
    if (retry) hasRetried = true;
    paint(snapshot(), true);
    const data = await loadActivity(retry);
    if (!grid.isConnected) return;
    const restoreFocus = body.ownerDocument.activeElement === retryButton;
    paint(data);
    busy = false;
    if (restoreFocus && retryButton.hidden) status.focus({ preventScroll: true });
  }

  retryButton.addEventListener('click', () => void refresh(true));
  grid.addEventListener('click', e => {
    if (e.target.closest('[data-colors-reset]')) { getSpotifyPlayer(body.ownerDocument).resetColors(); return; }
    const button = e.target.closest('[data-playlist]');
    if (!button) return;
    const playlist = playlists.find(item => item.id === button.dataset.playlist);
    if (playlist) void getSpotifyPlayer(body.ownerDocument).select(playlist);
  });
  await refresh();
}
