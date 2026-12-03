const TTL = 600;
const MAX_BYTES = 2_000_000;
const number = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
const text = (v, max = 160) => typeof v === 'string' ? v.slice(0, max) : '';

async function jsonFetch(url, options = {}) {
  // Workers supports manual redirects; the status check below rejects 3xx responses.
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(8000), redirect: 'manual' });
  if (!response.ok) throw new Error(`upstream_${response.status}`);
  const reader = response.body.getReader();
  let size = 0; const chunks = [];
  while (true) {
    const { value, done } = await reader.read(); if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error('upstream_too_large'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function sanitizeSteam(owned, recent, steamId) {
  const games = (Array.isArray(owned.response?.games) ? owned.response.games : []);
  const recentGames = Array.isArray(recent.response?.games) ? recent.response.games : [];
  const card = g => ({ appId: number(g.appid), name: text(g.name), minutes: number(g.playtime_forever), recentMinutes: number(g.playtime_2weeks) });
  return {
    profileUrl: `https://steamcommunity.com/profiles/${steamId}`,
    gameCount: number(owned.response?.game_count),
    totalMinutes: games.length ? games.reduce((n, g) => n + (number(g.playtime_forever) ?? 0), 0) : null,
    mostPlayed: [...games].sort((a, b) => (b.playtime_forever || 0) - (a.playtime_forever || 0)).slice(0, 4).map(card),
    recent: recentGames.slice(0, 4).map(card),
    visible: Array.isArray(owned.response?.games),
  };
}

export function sanitizeFinals(career, weapons, username) {
  // Publish only these career metrics. Never return the raw personal-key payload.
  const metrics = ['kills', 'deaths', 'revivesDone', 'roundsWon', 'roundsPlayed'];
  return {
    profileUrl: `https://finals.id/player/${encodeURIComponent(username)}`,
    season: text(career.season || 'lifetime'),
    modes: (Array.isArray(career.modes) ? career.modes : []).slice(0, 4).map(m => ({
      mode: text(m.mode, 30), capturedAt: text(m.capturedAt, 40),
      stats: Object.fromEntries(metrics.filter(k => number(m.stats?.[k]) !== null).map(k => [k, m.stats[k]])),
    })),
    weapons: (Array.isArray(weapons.modes) ? weapons.modes : []).slice(0, 4).map(m => ({
      mode: text(m.mode, 30),
      items: (Array.isArray(m.weapons) ? m.weapons : []).map(w => ({name: text(w.name), kills: number(w.kills), damage: number(w.damage)}))
        .sort((a,b) => (b.kills || 0) - (a.kills || 0)).slice(0, 4),
    })),
  };
}

const SPOTIFY_ID = /^[a-zA-Z0-9]{22}$/;
const SPOTIFY_IMAGE_HOSTS = new Set(['i.scdn.co', 'mosaic.scdn.co', 'image-cdn-ak.spotifycdn.com', 'image-cdn-fa.spotifycdn.com']);
function spotifySelection(env = {}) {
  const owner = typeof env.SPOTIFY_OWNER_ID === 'string' ? env.SPOTIFY_OWNER_ID.trim() : '';
  const ids = typeof env.SPOTIFY_PLAYLIST_IDS === 'string'
    ? [...new Set(env.SPOTIFY_PLAYLIST_IDS.split(',').map(id => id.trim()).filter(id => SPOTIFY_ID.test(id)))].slice(0, 12)
    : [];
  return { owner, ids };
}
function spotifyImage(images) {
  const dimension = value => Number.isInteger(value) && value > 0 && value <= 8192 ? value : null;
  for (const image of Array.isArray(images) ? images : []) {
    if (typeof image?.url !== 'string' || image.url.length > 2048 || /[\u0000-\u0020\u007f]/.test(image.url)) continue;
    try {
      const url = new URL(image.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port || !SPOTIFY_IMAGE_HOSTS.has(url.hostname)) continue;
      return { url: url.href, width: dimension(image.width), height: dimension(image.height) };
    } catch { /* A malformed cover must not hide an otherwise approved playlist. */ }
  }
  return null;
}
export function sanitizeSpotify(pages, env = {}) {
  const { owner, ids } = spotifySelection(env);
  if (!owner || !ids.length) return { playlists: [] };
  const approved = new Set(ids), found = new Map();
  for (const page of Array.isArray(pages) ? pages : []) {
    for (const playlist of Array.isArray(page?.items) ? page.items : []) {
      if (!playlist || playlist.public !== true || playlist.owner?.id !== owner || !approved.has(playlist.id) || found.has(playlist.id)) continue;
      found.set(playlist.id, {
        id: playlist.id, name: text(playlist.name), url: `https://open.spotify.com/playlist/${playlist.id}`,
        image: spotifyImage(playlist.images),
      });
    }
  }
  return { playlists: ids.filter(id => found.has(id)).map(id => found.get(id)) };
}
async function spotifyCachePath(env) {
  // Curation changes must not reuse another owner's list or a previous selection/order.
  const bytes = new TextEncoder().encode(JSON.stringify(spotifySelection(env)));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const identity = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return `/cache/v3/spotify/${identity}`;
}

async function steam(env) {
  if (!env.STEAM_API_KEY || !/^\d{17}$/.test(env.STEAM_ID)) return { status: 'not_connected' };
  const base = 'https://api.steampowered.com/IPlayerService/';
  const params = new URLSearchParams({ key: env.STEAM_API_KEY, steamid: env.STEAM_ID, format: 'json' });
  const [owned, recent] = await Promise.all([
    jsonFetch(`${base}GetOwnedGames/v1/?${params}&include_appinfo=true&include_played_free_games=true`),
    jsonFetch(`${base}GetRecentlyPlayedGames/v1/?${params}&count=4`),
  ]);
  return { status: 'ok', ...sanitizeSteam(owned, recent, env.STEAM_ID) };
}
async function finals(env) {
  if (!env.FINALS_API_KEY || !env.FINALS_USERNAME) return { status: 'not_connected' };
  const base = `https://api.finals.id/v1/profiles/${encodeURIComponent(env.FINALS_USERNAME)}`;
  const options = { headers: { Authorization: `Bearer ${env.FINALS_API_KEY}` } };
  const [career, weapons] = await Promise.all([jsonFetch(`${base}/career?season=lifetime`, options), jsonFetch(`${base}/weapons?season=lifetime`, options)]);
  return { status: 'ok', ...sanitizeFinals(career, weapons, env.FINALS_USERNAME) };
}
async function spotify(env) {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET || !env.SPOTIFY_REFRESH_TOKEN) return { status: 'not_connected' };
  const selection = spotifySelection(env);
  if (!selection.owner || !selection.ids.length) return { status: 'ok', playlists: [] };
  const token = await jsonFetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env.SPOTIFY_REFRESH_TOKEN }),
  });
  const playlists = [];
  const fields = new URLSearchParams({ fields: 'id,name,public,owner(id,display_name),images,external_urls' });
  // This app's /me/playlists request needs a broader scope. Explicit public IDs do not.
  // Fetch only the approved metadata, with at most four requests in flight. Any upstream
  // failure rejects this provider rather than presenting a silently incomplete music shelf.
  for (let offset = 0; offset < selection.ids.length; offset += 4) {
    const batch = await Promise.all(selection.ids.slice(offset, offset + 4).map(async id => {
      const playlist = await jsonFetch(`https://api.spotify.com/v1/playlists/${id}?${fields}`, { headers: { Authorization: `Bearer ${token.access_token}` } });
      if (playlist?.id !== id) throw new Error('playlist_identity_mismatch');
      return playlist;
    }));
    playlists.push(...batch);
  }
  return { status: 'ok', ...sanitizeSpotify([{ items: playlists }], env) };
}
const providers = { steam, finals, spotify };

export async function getProvider(name, request, env, ctx, cache) {
  const path = name === 'spotify' ? await spotifyCachePath(env) : `/cache/v2/${name}`;
  const key = new Request(`${new URL(request.url).origin}${path}`);
  const cached = await cache.match(key);
  if (cached) return cached.json();
  try {
    const result = { ...await providers[name](env), fetchedAt: new Date().toISOString() };
    if (result.status === 'ok') ctx.waitUntil(cache.put(key, Response.json(result, { headers: { 'Cache-Control': `public, max-age=${TTL}` } })));
    return result;
  } catch (error) {
    // Do not log upstream URLs (Steam puts its key in the query string) or payloads.
    console.warn('Provider request failed', name, /^upstream_\d+$/.test(error?.message) ? error.message : 'request_error');
    const result = { status: 'unavailable' };
    ctx.waitUntil(cache.put(key, Response.json(result, { headers: { 'Cache-Control': 'public, max-age=60' } })));
    return result;
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowedOrigins = [env.ALLOWED_ORIGIN, env.PREVIEW_ORIGIN].filter(Boolean);
    const headers = { 'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : env.ALLOWED_ORIGIN, 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff' };
    if (origin && !allowedOrigins.includes(origin)) return new Response('Forbidden', { status: 403 });
    if (url.pathname !== '/v1/activity') return new Response('Not found', { status: 404 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, OPTIONS' } });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { ...headers, Allow: 'GET, OPTIONS' } });
    const allowed = await env.RATE_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
    if (!allowed.success) return Response.json({ error: 'Try again shortly' }, { status: 429, headers: { ...headers, 'Retry-After': '60' } });
    const values = await Promise.all(Object.keys(providers).map(name => getProvider(name, request, env, ctx, caches.default)));
    return Response.json(Object.fromEntries(Object.keys(providers).map((name, i) => [name, values[i]])), { headers: { ...headers, 'Cache-Control': 'public, max-age=60' } });
  },
};
