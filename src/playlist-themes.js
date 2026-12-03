// Per-playlist visual worlds, color tokens, stage background crossfades, and
// subtle ambient page backdrops.

import { clamp01, prefersReducedMotion } from './util.js';

export const DEFAULT_FROG_LIGHTING = Object.freeze({
  rim: '#ffffff',
  rimL: '#f0fff0',
  fill: '#dde8ff',
  fresnel: '#eaffd8',
});

const defineThemes = entries => Object.freeze(
  Object.fromEntries(entries.map(([id, cfg]) => [id, Object.freeze({ id, ...cfg })])),
);

// Each tag is lifted from the playlist itself: lyrics and track titles traced through its running
// order, since these are sequenced to play start to finish. Tune In is a mix made for a friend.
export const PLAYLIST_THEMES = defineThemes([
  ['1jnMkCPD1snqvxCpGg1LmK', {
    slug: 'matthew',
    name: 'Matthew',
    collectible: 'a metal MF DOOM mask alongside a vinyl sleeve',
    effect: 'slap-vinyl',
    tag: 'Summertime easy, still waters deep',
    page: '#0e130b', zone: '#eef1e4', accent: '#a3cc6e', glow: '#c9ced4', border: '#3b4c2f', spark: '#d7263d',
    rim: '#e6eadf', rimL: '#b9dd8c', fill: '#dde6df', fresnel: '#d9f0c0',
  }],
  ['4uWz0EbBaX2JYr0WZuSZIO', {
    slug: 'mood-junkie',
    name: 'Mood Junkie',
    collectible: 'the Enchiridion, Finn’s handbook, and his scarlet sword resting on a cloud',
    effect: 'ooo-dusk',
    tag: 'Hurt enough to be loved for real',
    page: '#07111d', zone: '#e8f1f9', accent: '#72c6ff', glow: '#f2b632', border: '#21496b', spark: '#e56c3b',
    rim: '#9fd8ff', rimL: '#ffaa76', fill: '#d6e6ff', fresnel: '#cfeeff',
  }],
  ['1Q61vcCiQXKx8ISI06V2tU', {
    slug: 'meticulous-discordance',
    name: 'Meticulous Discordance',
    collectible: 'Mung Daal’s stew pot and wooden spoon, with Kimchi floating beside them',
    effect: 'chowder-swirl',
    tag: 'Upside-down cross to finding God',
    page: '#120a19', zone: '#f4eefa', accent: '#c993dd', glow: '#c4458c', border: '#3e2052', spark: '#8ee0c9',
    rim: '#d2a6ec', rimL: '#de86b4', fill: '#dccfee', fresnel: '#e2c4f4',
  }],
  ['7pXG6CGuoCmuZJzPFSjakI', {
    slug: 'good-impressions',
    name: 'People Who Make Good Impressions Usually Suck',
    collectible: 'Gintoki’s wooden Lake Toya sword beside a beer mug',
    effect: 'last-call',
    tag: 'I always let the good ones go',
    page: '#160b0c', zone: '#f7efe8', accent: '#eaa63c', glow: '#c9ced8', border: '#5b2b2d', spark: '#e05a4f',
    rim: '#ffd28a', rimL: '#dfe3ec', fill: '#efe0d4', fresnel: '#ffe2b0',
  }],
  ['66Dxmsf5mrsMl40Ti46Bdq', {
    slug: 'truth',
    name: 'Truth',
    collectible: 'Alphonse Elric’s armored helmet above a transmutation circle',
    effect: 'transmutation',
    tag: 'Falling apart, falling into place',
    page: '#0a0a0a', zone: '#f2f1ec', accent: '#e4e2dc', glow: '#c8343a', border: '#3b3b3b', spark: '#8a8a8a',
    rim: '#f2f2f2', rimL: '#c4cddc', fill: '#e6e8ee', fresnel: '#ffffff',
  }],
  ['79X9r55BVhpq6hMDFHEgdu', {
    slug: 'shinshu',
    name: 'Shinshu',
    collectible: 'the Chicken Love Club mascot and Khun’s Lighthouse from Tower of God',
    effect: 'flat-sunshine',
    tag: 'Outta my mind, into the sunshine',
    page: '#0a1219', zone: '#f3f7fa', accent: '#ffc93c', glow: '#62b8ff', border: '#254863', spark: '#e63e32',
    rim: '#a6dcff', rimL: '#ffe08a', fill: '#e6f2fa', fresnel: '#d4f0ff',
  }],
  ['2PzK0gNvZSTBCIQA2YCAM7', {
    slug: 'music-to-rot-to',
    name: 'Music To Rot To',
    collectible: 'two Rainbow Monkey plush toys from Codename: Kids Next Door',
    effect: 'tv-left-on',
    tag: 'Lose it, lose my breath, ordinary pain',
    page: '#140c14', zone: '#fff1f5', accent: '#ff8fb8', glow: '#63b8ff', border: '#5a2d4c', spark: '#ffd84a',
    rim: '#ffb8d4', rimL: '#9ad0ff', fill: '#f2e4ec', fresnel: '#ffe0ec',
  }],
  ['6KBdW7kmx06LRLIoZqwTsf', {
    slug: 'tune-in',
    name: 'Tune In',
    collectible: 'a golden Power Star beside Princess Peach’s crown',
    effect: 'castle-baile',
    tag: 'Baile funk and phonk for a friend',
    page: '#110e04', zone: '#fff6da', accent: '#ffd447', glow: '#ff92bb', border: '#5b4b12', spark: '#5b86ff',
    rim: '#ffe07a', rimL: '#ffb3cf', fill: '#f4ebd4', fresnel: '#fff0b8',
  }],
]);

export function getPlaylistTheme(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PLAYLIST_THEMES, id)
    ? PLAYLIST_THEMES[id]
    : null;
}

const THEME_PROPS = ['--music-page', '--music-zone', '--music-accent', '--music-border'];
// The un-themed stage background from index.html, so leaving "no world" fades from what was on screen.
const DEFAULT_STAGE_BG = 'radial-gradient(circle at 68% 52%, #ffffff 0%, #f4f6f2 58%, #e8eee5 100%)';
const PREVIOUS_SCENE_PROPS = ['--world-bg-prev-stage', '--world-bg-prev-img', '--world-bg-prev-pos', '--world-bg-prev-size', '--world-bg-prev-section-pos'];
const SCENE_FADE_MS = 520; // a little longer than the .44s CSS fade

const sceneFadeTimers = new WeakMap();

// Keep the outgoing crop on the ::before layer until its fade ends. Both
// scenes are painted by world-framing.css so their asset URLs share one base.
function fadeOutPreviousScene(root, prevEffect, nextEffect) {
  if (!root || prevEffect === nextEffect) return;
  const win = root.ownerDocument?.defaultView;
  if (!win?.getComputedStyle || prefersReducedMotion(win)) return;
  const style = win.getComputedStyle(root);
  const read = prop => style.getPropertyValue(prop).trim();
  const image = prevEffect ? read('--world-bg-image') : '';
  const hasScene = image && image !== 'none';
  root.style.setProperty('--world-bg-prev-stage', hasScene ? `var(--stage-scrim), ${image}` : DEFAULT_STAGE_BG);
  root.style.setProperty('--world-bg-prev-img', hasScene ? image : 'none');
  root.style.setProperty('--world-bg-prev-pos', (hasScene && read('--world-bg-pos')) || 'center');
  root.style.setProperty('--world-bg-prev-size', (hasScene && read('--world-bg-size')) || 'cover');
  root.style.setProperty('--world-bg-prev-section-pos', (hasScene && read('--world-bg-section-pos')) || 'center bottom');

  // Two identical animations: switching class names restarts the fade if a new world arrives mid-fade.
  const nextClass = root.classList.contains('is-world-bg-fading-a') ? 'is-world-bg-fading-b' : 'is-world-bg-fading-a';
  root.classList.remove('is-world-bg-fading-a', 'is-world-bg-fading-b');
  root.classList.add(nextClass);
  win.clearTimeout(sceneFadeTimers.get(root));
  sceneFadeTimers.set(root, win.setTimeout(() => {
    root.classList.remove('is-world-bg-fading-a', 'is-world-bg-fading-b');
    for (const prop of PREVIOUS_SCENE_PROPS) root.style.removeProperty(prop);
    sceneFadeTimers.delete(root);
  }, SCENE_FADE_MS));
}

export function applyPlaylistThemeTokens(root, theme) {
  if (!root || !theme) return;
  fadeOutPreviousScene(root, root.dataset.musicWorld || null, theme.effect);
  root.dataset.musicTheme = theme.id;
  root.dataset.musicWorld = theme.effect;
  root.style.setProperty('--music-page', theme.page);
  root.style.setProperty('--music-zone', theme.zone);
  root.style.setProperty('--music-accent', theme.accent);
  root.style.setProperty('--music-border', theme.border);
}

export function clearPlaylistThemeTokens(root) {
  if (!root) return;
  const prevEffect = root.dataset.musicWorld || null;
  fadeOutPreviousScene(root, prevEffect, null);
  delete root.dataset.musicTheme;
  delete root.dataset.musicWorld;
  for (const prop of THEME_PROPS) root.style.removeProperty(prop);
}

function measureLayoutBounds(doc, w, h) {
  const container = doc.querySelector('.page-container');
  const header = doc.querySelector('header');
  let leftRail = Math.max(0, (w - 1240) / 2);
  let headerBottom = 104;
  if (container?.getBoundingClientRect) {
    const r = container.getBoundingClientRect();
    if (r.width > 0) leftRail = Math.max(0, r.left);
  }
  if (header?.getBoundingClientRect) {
    const hr = header.getBoundingClientRect();
    if (hr.height > 0) headerBottom = Math.max(0, Math.min(h * 0.30, hr.bottom + 10));
  }
  return { leftRail, headerBottom };
}

const PATTERNS = {
  seigaiha(g, tile) {
    tile.width = 72; tile.height = 42;
    g.strokeStyle = 'rgba(234, 178, 92, 0.11)';
    g.lineWidth = 1;
    for (const [cx, cy] of [[0, 42], [72, 42], [36, 21], [0, 0], [72, 0]]) {
      for (const r of [11, 20, 29, 36]) {
        g.beginPath(); g.arc(cx, cy, r, Math.PI, Math.PI * 2); g.stroke();
      }
    }
  },
  'shinsu-hex'(g, tile) {
    const r = 28, dx = r * 1.5, dy = r * Math.sqrt(3);
    tile.width = Math.round(dx * 2); tile.height = Math.round(dy);
    g.strokeStyle = 'rgba(98, 184, 255, 0.11)';
    g.lineWidth = 1;
    const hex = (cx, cy) => {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.stroke();
    };
    hex(0, 0); hex(dx * 2, 0); hex(dx, dy / 2); hex(0, dy); hex(dx * 2, dy);
  },
  'knd-halftone'(g, tile) {
    tile.width = 64; tile.height = 64;
    const palette = ['rgba(255,112,158,0.14)', 'rgba(99,184,255,0.14)', 'rgba(255,216,74,0.13)', 'rgba(116,232,148,0.12)'];
    for (let i = 0; i < 4; i++) {
      g.fillStyle = palette[i];
      g.beginPath();
      g.arc(((i % 2) * 32) + 12 + (i > 1 ? 14 : 0), Math.floor(i / 2) * 32 + 14, 2.2, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 1;
    for (const [r, stroke] of [[16, 'rgba(255, 196, 224, 0.055)'], [11, 'rgba(112, 198, 255, 0.055)']]) {
      g.strokeStyle = stroke;
      g.beginPath(); g.arc(32, 42, r, Math.PI * 1.12, Math.PI * 1.88); g.stroke();
    }
  },
  'castle-diamond'(g, tile) {
    tile.width = 68; tile.height = 68;
    g.fillStyle = 'rgba(255, 212, 71, 0.045)';
    g.beginPath(); g.moveTo(34, 4); g.lineTo(64, 34); g.lineTo(34, 64); g.lineTo(4, 34); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255, 198, 120, 0.11)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(34, 0); g.lineTo(68, 34); g.lineTo(34, 68); g.lineTo(0, 34); g.closePath(); g.stroke();
    g.fillStyle = 'rgba(255, 146, 187, 0.14)';
    g.beginPath(); g.arc(34, 34, 2.0, 0, Math.PI * 2); g.fill();
  },
  'vinyl-grain'(g, tile) {
    tile.width = 48; tile.height = 48;
    g.strokeStyle = 'rgba(201, 206, 212, 0.05)';
    g.lineWidth = 1;
    for (let i = -48; i < 96; i += 12) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 48, 48); g.stroke();
    }
    g.fillStyle = 'rgba(163, 204, 110, 0.08)';
    g.fillRect(10, 14, 1.5, 1.5); g.fillRect(34, 30, 1.5, 1.5);
  },
  'fma-stone'(g, tile) {
    tile.width = 80; tile.height = 80;
    g.strokeStyle = 'rgba(220, 224, 232, 0.05)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 40); g.lineTo(80, 40); g.moveTo(40, 0); g.lineTo(40, 80); g.stroke();
    g.strokeStyle = 'rgba(200, 52, 58, 0.085)';
    g.beginPath(); g.arc(40, 40, 6, 0, Math.PI * 2); g.stroke();
  },
};

function getProceduralPattern(doc, ctx, cache, key) {
  if (cache.has(key)) return cache.get(key);
  try {
    const tile = doc.createElement('canvas');
    const g = tile.getContext?.('2d');
    const draw = PATTERNS[key];
    if (!g || !draw) { cache.set(key, null); return null; }
    draw(g, tile);
    const pat = ctx.createPattern(tile, 'repeat');
    cache.set(key, pat);
    return pat;
  } catch {
    cache.set(key, null);
    return null;
  }
}

function drawFourPointStar(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function fillLinear(ctx, w, h, x1, y1, stops) {
  const g = ctx.createLinearGradient(0, 0, x1, y1);
  for (const [stop, color] of stops) g.addColorStop(stop, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function renderWorld(doc, ctx, w, h, world, alpha, progress, mobile, assets, bounds) {
  if (!world || alpha <= 0.004) return;
  const { effect } = world;
  const { leftRail, headerBottom } = bounds;
  const railMidL = Math.max(36, Math.min(leftRail * 0.55, 128));
  const railMidR = w - railMidL;

  ctx.save();
  ctx.globalAlpha = alpha;

  if (effect === 'slap-vinyl') {
    fillLinear(ctx, w, h, w, h, [[0, 'rgba(18, 28, 14, 0.55)'], [0.52, 'rgba(30, 42, 24, 0.34)'], [1, 'rgba(14, 18, 16, 0.58)']]);
    const grain = getProceduralPattern(doc, ctx, assets.patterns, 'vinyl-grain');
    if (grain) { ctx.fillStyle = grain; ctx.fillRect(0, 0, w, h); }
    const cx = w * 0.88, cy = h * 1.12, maxR = Math.hypot(w, h) * 0.96;
    ctx.strokeStyle = 'rgba(204, 214, 200, 0.075)';
    ctx.lineWidth = 1;
    for (let r = 110; r < maxR; r += 20) {
      ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.95, Math.PI * 1.65); ctx.stroke();
    }
    const sheen = ctx.createRadialGradient(w * 0.14, h * 0.72, 10, w * 0.14, h * 0.72, 340);
    sheen.addColorStop(0, 'rgba(163, 204, 110, 0.14)');
    sheen.addColorStop(0.55, 'rgba(201, 206, 212, 0.05)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, w, h);
  } else if (effect === 'ooo-dusk') {
    fillLinear(ctx, w, h, 0, h, [[0, 'rgba(14, 42, 86, 0.55)'], [0.58, 'rgba(28, 62, 92, 0.25)'], [0.84, 'rgba(242, 182, 50, 0.14)'], [1, 'rgba(229, 108, 59, 0.22)']]);
    if (assets.moebiusSky) {
      ctx.save();
      ctx.globalAlpha = alpha * (mobile ? 0.18 : 0.28);
      const drawH = Math.max(h, w * 1.15);
      const drawY = -clamp01(assets.scrollRatio || 0) * Math.max(0, drawH - h);
      ctx.drawImage(assets.moebiusSky, 0, drawY, w, drawH);
      ctx.restore();
    }
    if (!mobile) {
      for (const [fx, fy, r] of [[0.05, 0.22, 2.2], [0.09, 0.34, 1.5], [0.03, 0.48, 1.8], [0.94, 0.20, 2.4], [0.91, 0.36, 1.6], [0.96, 0.50, 1.8]]) {
        drawFourPointStar(ctx, w * fx, h * fy, r * 2.2, 'rgba(186, 228, 255, 0.34)');
      }
    }
  } else if (effect === 'chowder-swirl') {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    bg.addColorStop(0, 'rgba(52, 16, 68, 0.42)');
    bg.addColorStop(0.65, 'rgba(32, 10, 46, 0.28)');
    bg.addColorStop(1, 'rgba(16, 7, 24, 0.48)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    if (assets.chowderPattern) {
      ctx.save();
      ctx.globalAlpha = alpha * (mobile ? 0.085 : 0.145);
      ctx.fillStyle = assets.chowderPattern; ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    for (const [ox, oy, rgb] of [[railMidL, h * 0.78, '196, 69, 140'], [railMidR, h * 0.74, '142, 224, 201']]) {
      const g = ctx.createRadialGradient(ox, oy, 8, ox, oy, 260);
      g.addColorStop(0, `rgba(${rgb}, 0.09)`); g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
  } else if (effect === 'last-call') {
    fillLinear(ctx, w, h, w, h, [[0, 'rgba(38, 16, 20, 0.55)'], [0.55, 'rgba(26, 16, 28, 0.34)'], [1, 'rgba(46, 24, 14, 0.50)']]);
    const waves = getProceduralPattern(doc, ctx, assets.patterns, 'seigaiha');
    if (waves) { ctx.fillStyle = waves; ctx.fillRect(0, 0, w, h); }
    for (const [ox, oy, rad, peak] of [[railMidL, h * 0.66, 280, 0.16], [railMidR, h * 0.72, 260, 0.13]]) {
      const g = ctx.createRadialGradient(ox, oy, 6, ox, oy, rad);
      g.addColorStop(0, `rgba(234, 166, 60, ${peak})`);
      g.addColorStop(0.55, `rgba(224, 90, 79, ${(peak * 0.35).toFixed(3)})`);
      g.addColorStop(1, 'rgba(234, 166, 60, 0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ox, oy, rad, 0, Math.PI * 2); ctx.fill();
    }
  } else if (effect === 'transmutation') {
    const bg = ctx.createRadialGradient(w * 0.5, h * 1.05, 40, w * 0.5, h * 0.85, Math.max(w, h) * 0.85);
    bg.addColorStop(0, 'rgba(176, 30, 38, 0.22)');
    bg.addColorStop(0.42, 'rgba(46, 18, 24, 0.14)');
    bg.addColorStop(1, 'rgba(10, 10, 12, 0.45)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const stone = getProceduralPattern(doc, ctx, assets.patterns, 'fma-stone');
    if (stone) { ctx.fillStyle = stone; ctx.fillRect(0, 0, w, h); }
    if (!mobile) {
      const drawArc = Math.min(1, progress * 1.25);
      const settleAlpha = 0.11 + (1 - progress) * 0.14;
      for (const [cx, cy, dir] of [[-24, h * 0.64, 1], [w + 24, h * 0.38, -1]]) {
        const a0 = dir > 0 ? -Math.PI * 0.48 : Math.PI * 0.52;
        const span = Math.PI * 0.96 * drawArc;
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = `rgba(228, 226, 220, ${settleAlpha.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(cx, cy, 175, a0, a0 + span); ctx.stroke();
        ctx.strokeStyle = `rgba(214, 48, 56, ${(settleAlpha * 1.15).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(cx, cy, 146, a0 + 0.05, a0 + span * 0.92); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 134, a0 + 0.08, a0 + span * 0.88); ctx.stroke();
        ctx.strokeStyle = `rgba(228, 226, 220, ${(settleAlpha * 0.65).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a0 + 0.25) * 146, cy + Math.sin(a0 + 0.25) * 146);
        ctx.lineTo(cx + Math.cos(a0 + span * 0.80) * 146, cy + Math.sin(a0 + span * 0.80) * 146);
        ctx.stroke();
      }
    }
  } else if (effect === 'flat-sunshine') {
    fillLinear(ctx, w, h, w, h, [[0, 'rgba(10, 32, 56, 0.62)'], [0.48, 'rgba(18, 54, 86, 0.38)'], [1, 'rgba(10, 26, 44, 0.56)']]);
    const hexPat = getProceduralPattern(doc, ctx, assets.patterns, 'shinsu-hex');
    if (hexPat) { ctx.fillStyle = hexPat; ctx.fillRect(0, 0, w, h); }
    ctx.strokeStyle = 'rgba(110, 204, 255, 0.11)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 4; k++) {
      const yBase = h * (0.28 + k * 0.20);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 40) {
        const y = yBase + Math.sin(x * 0.0045 + k * 1.4) * 26 + Math.cos(x * 0.0022 - k) * 14;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (const [ox, oy, rad, rgb, peak] of [
      [railMidL, h * 0.62, 290, '255, 201, 60', 0.14],
      [railMidR, h * 0.38, 320, '98, 184, 255', 0.18],
      [w * 0.52, h * 0.96, 360, '82, 186, 255', 0.13],
    ]) {
      const g = ctx.createRadialGradient(ox, oy, 8, ox, oy, rad);
      g.addColorStop(0, `rgba(${rgb}, ${peak})`);
      g.addColorStop(0.55, `rgba(${rgb}, ${(peak * 0.35).toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ox, oy, rad, 0, Math.PI * 2); ctx.fill();
    }
  } else if (effect === 'tv-left-on') {
    fillLinear(ctx, w, h, w, h, [[0, 'rgba(34, 16, 42, 0.56)'], [0.52, 'rgba(26, 22, 46, 0.36)'], [1, 'rgba(38, 18, 28, 0.54)']]);
    const dots = getProceduralPattern(doc, ctx, assets.patterns, 'knd-halftone');
    if (dots) { ctx.fillStyle = dots; ctx.fillRect(0, 0, w, h); }
    if (!mobile) {
      const rbColors = ['255, 72, 92', '255, 152, 54', '255, 224, 72', '74, 214, 108', '74, 168, 255'];
      for (const [cx, cy, baseR] of [[railMidL * 0.55, h * 0.88, 118], [w - railMidL * 0.55, h * 0.84, 108]]) {
        rbColors.forEach((rgb, i) => {
          ctx.strokeStyle = `rgba(${rgb}, 0.15)`;
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(cx, cy, baseR - i * 8, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
        });
      }
      for (const [ox, oy, rgb] of [[railMidL, h * 0.56, '255, 118, 168'], [railMidR, h * 0.52, '88, 178, 255']]) {
        const g = ctx.createRadialGradient(ox, oy, 8, ox, oy, 280);
        g.addColorStop(0, `rgba(${rgb}, 0.14)`); g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
    }
  } else if (effect === 'castle-baile') {
    fillLinear(ctx, w, h, w, h, [[0, 'rgba(42, 30, 10, 0.55)'], [0.55, 'rgba(38, 20, 32, 0.36)'], [1, 'rgba(26, 16, 28, 0.54)']]);
    const diamond = getProceduralPattern(doc, ctx, assets.patterns, 'castle-diamond');
    if (diamond) { ctx.fillStyle = diamond; ctx.fillRect(0, 0, w, h); }
    for (const [ox, oy, rad, rgb, peak] of [[railMidL, h * 0.44, 290, '255, 212, 71', 0.16], [railMidR, h * 0.54, 280, '255, 146, 187', 0.14]]) {
      const g = ctx.createRadialGradient(ox, oy, 6, ox, oy, rad);
      g.addColorStop(0, `rgba(${rgb}, ${peak})`); g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ox, oy, rad, 0, Math.PI * 2); ctx.fill();
    }
    if (!mobile) {
      for (const [fx, fy, r] of [[0.04, 0.30, 5.5], [0.08, 0.72, 4.0], [0.95, 0.28, 5.5], [0.92, 0.68, 4.2]]) {
        drawFourPointStar(ctx, w * fx, h * fy, r, 'rgba(255, 224, 122, 0.36)');
      }
    }
  }

  if (headerBottom > 0) {
    const scrim = ctx.createLinearGradient(0, 0, 0, headerBottom + 32);
    scrim.addColorStop(0, 'rgba(0, 0, 0, 0.26)');
    scrim.addColorStop(0.65, 'rgba(0, 0, 0, 0.12)');
    scrim.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, headerBottom + 32);
  }
  ctx.restore();
}

const atmospheres = new WeakMap();

export function getMusicAtmosphere(doc) {
  if (atmospheres.has(doc)) return atmospheres.get(doc);
  const win = doc.defaultView;
  let canvas = null, ctx = null, raf = 0, plate = null;
  let current = null, outgoing = null, transition = 1, lastNow = 0;
  let cachedBounds = null;
  const assets = {
    chowderPattern: null, chowderLoading: false,
    moebiusSky: null, moebiusLoading: false,
    patterns: new Map(),
    scrollRatio: 0,
  };
  let reduced = prefersReducedMotion(win);

  function teardownCanvas() {
    canvas?.remove();
    canvas = null;
    ctx = null;
    assets.chowderPattern = null;
    assets.chowderLoading = false;
    assets.patterns.clear();
  }

  function ensurePlate(visible) {
    if (!doc.body) return;
    if (!visible) { plate?.remove(); plate = null; return; }
    if (plate) return;
    plate = doc.createElement('aside');
    plate.className = 'moebius-gallery-plate';
    plate.setAttribute('aria-hidden', 'true');
    plate.innerHTML = '<figure><img src="assets/moebius-ooo.webp" alt="" width="641" height="1920" decoding="async" /><figcaption>Pangborn, after Moebius &amp; Ward</figcaption></figure>';
    doc.body.appendChild(plate);
  }

  function loadArtForEffect(effect) {
    if (!win?.Image) return;
    if (effect === 'chowder-swirl' && !assets.chowderPattern && !assets.chowderLoading) {
      assets.chowderLoading = true;
      const img = new win.Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          if (!ctx) return;
          const tile = doc.createElement('canvas');
          tile.width = 176; tile.height = 138;
          const g = tile.getContext?.('2d');
          if (g) {
            g.drawImage(img, 0, 0, tile.width, tile.height);
            assets.chowderPattern = ctx.createPattern(tile, 'repeat');
            if (current?.effect === 'chowder-swirl') schedulePaint();
          }
        } catch {}
      };
      img.onerror = () => { assets.chowderLoading = false; };
      img.src = 'assets/chowder-pattern.webp';
    }
    if (effect === 'ooo-dusk' && !assets.moebiusSky && !assets.moebiusLoading) {
      assets.moebiusLoading = true;
      const img = new win.Image();
      img.decoding = 'async';
      img.onload = () => {
        assets.moebiusSky = img;
        if (current?.effect === 'ooo-dusk') schedulePaint();
      };
      img.onerror = () => { assets.moebiusLoading = false; };
      img.src = 'assets/moebius-ooo-sky.webp';
    }
  }

  function sizeCanvas() {
    if (!canvas || !win) return;
    // Ambient tinting and subtle patterns render cleanly at 1x CSS resolution.
    const w = Math.max(1, Math.round(win.innerWidth || 1024));
    const h = Math.max(1, Math.round(win.innerHeight || 768));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    cachedBounds = measureLayoutBounds(doc, w, h);
  }

  function ensureCanvas() {
    if (canvas || !doc.body) return canvas;
    canvas = doc.createElement('canvas');
    canvas.className = 'music-ambient';
    canvas.setAttribute('aria-hidden', 'true');
    doc.body.prepend(canvas);
    try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
    assets.patterns.clear();
    sizeCanvas();
    return canvas;
  }

  function stopLoop() {
    if (raf && win?.cancelAnimationFrame) win.cancelAnimationFrame(raf);
    raf = 0;
    lastNow = 0;
  }

  function drawFrame(now) {
    raf = 0;
    if (!canvas || !ctx || doc.hidden) return;
    const dt = lastNow ? Math.min(0.05, Math.max(0, (now - lastNow) / 1000)) : 0;
    lastNow = now;
    if (transition < 1) {
      transition = reduced ? 1 : Math.min(1, transition + dt / 0.72);
      if (transition >= 1) outgoing = null;
    }
    const w = canvas.width || Math.max(1, win.innerWidth || 1024);
    const h = canvas.height || Math.max(1, win.innerHeight || 768);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const bounds = cachedBounds || (cachedBounds = measureLayoutBounds(doc, w, h));
    const mobile = w <= 600;
    const eased = 1 - (1 - transition) ** 3;
    if (outgoing) renderWorld(doc, ctx, w, h, outgoing, 1 - eased, 1, mobile, assets, bounds);
    if (current) renderWorld(doc, ctx, w, h, current, eased, eased, mobile, assets, bounds);

    if (!current && !outgoing) { teardownCanvas(); return; }
    if (!reduced && transition < 1 && (current || outgoing) && win?.requestAnimationFrame) {
      raf = win.requestAnimationFrame(drawFrame);
    } else {
      lastNow = 0;
    }
  }

  function schedulePaint() {
    if (!win || doc.hidden || !ensureCanvas() || !ctx) return;
    if (reduced || transition >= 1) {
      drawFrame(win.performance?.now?.() || 0);
    } else if (!raf && win.requestAnimationFrame) {
      lastNow = 0;
      raf = win.requestAnimationFrame(drawFrame);
    }
  }

  function setTheme(theme) {
    const nextEffect = theme?.effect || null;
    ensurePlate(nextEffect === 'ooo-dusk');
    if (current?.effect === nextEffect) {
      if (current) schedulePaint();
      return;
    }
    // Preserve the mostly-visible outgoing world if a switch interrupts mid-fade.
    if (transition < 0.5 && outgoing) {
      transition = reduced ? 1 : 0;
    } else {
      outgoing = current;
      transition = reduced ? 1 : 0;
    }
    current = nextEffect ? { effect: nextEffect, theme } : null;
    if (reduced) outgoing = null;
    if (!current && !outgoing) { stopLoop(); teardownCanvas(); return; }
    if (nextEffect) loadArtForEffect(nextEffect);
    schedulePaint();
  }

  const onVisibility = () => {
    if (doc.hidden) stopLoop();
    else if (current || outgoing) schedulePaint();
  };
  const onResize = () => {
    if (!canvas || (!current && !outgoing)) return;
    sizeCanvas();
    schedulePaint();
  };
  const onScroll = () => {
    if (!canvas || !current || reduced) return;
    const scrollY = win?.scrollY || 0;
    const needsParallax = current.effect === 'ooo-dusk';
    if (!needsParallax) return;
    const maxScroll = Math.max(1, (doc.documentElement.scrollHeight || 1) - (win?.innerHeight || 1));
    const nextRatio = clamp01(scrollY / maxScroll);
    if (Math.abs(nextRatio - assets.scrollRatio) < 0.002) return;
    assets.scrollRatio = nextRatio;
    if (!raf && win?.requestAnimationFrame) raf = win.requestAnimationFrame(drawFrame);
  };
  const mq = win?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const onMotionChange = e => {
    reduced = e.matches;
    if (reduced) {
      transition = 1;
      outgoing = null;
      stopLoop();
      if (current) drawFrame(win.performance?.now?.() || 0);
    } else if (current || outgoing) {
      schedulePaint();
    }
  };

  function clear() {
    stopLoop();
    current = outgoing = null;
    ensurePlate(false);
    teardownCanvas();
  }

  function destroy() {
    clear();
    doc.removeEventListener('visibilitychange', onVisibility);
    win?.removeEventListener('resize', onResize);
    win?.removeEventListener('scroll', onScroll);
    mq?.removeEventListener?.('change', onMotionChange);
    atmospheres.delete(doc);
  }

  doc.addEventListener('visibilitychange', onVisibility);
  win?.addEventListener('resize', onResize, { passive: true });
  win?.addEventListener('scroll', onScroll, { passive: true });
  mq?.addEventListener?.('change', onMotionChange);

  const api = { setTheme, clear, destroy };
  atmospheres.set(doc, api);
  return api;
}
