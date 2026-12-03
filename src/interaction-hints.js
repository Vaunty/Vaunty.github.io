const STORAGE_KEY = 'portfolio-interaction-hints-used-v1';
const FIRST_DELAY = [16_000, 20_000];
const REPEAT_DELAY = [70_000, 110_000];
const DESKTOP_CUE = { size: 40, gap: 8, margin: 8 };
const MOBILE_TOOLBAR_CUE = { size: 24, gap: 2, margin: 6 };

const arrowSvg = `
  <svg class="interaction-hint-arrow" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <path class="interaction-hint-outline" d="M5 20h25M22 12l8 8-8 8" />
    <path class="interaction-hint-core" d="M5 20h25M22 12l8 8-8 8" />
  </svg>`;

function safeStorage(win, supplied) {
  if (supplied === false) return null;
  if (supplied) return supplied;
  try { return win.sessionStorage; } catch { return null; }
}

function storedIds(storage) {
  if (!storage) return [];
  try {
    const value = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}

function saveIds(storage, ids) {
  if (!storage) return;
  try { storage.setItem(STORAGE_KEY, JSON.stringify([...ids])); } catch {}
}

function targetRect(win, element) {
  if (!element?.isConnected || element.hidden || element.closest('[hidden], [inert]')) return null;
  const style = win.getComputedStyle?.(element);
  if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) return null;
  const box = element.getBoundingClientRect();
  const width = box.width ?? box.right - box.left;
  const height = box.height ?? box.bottom - box.top;
  const viewportWidth = win.innerWidth || element.ownerDocument.documentElement.clientWidth;
  const viewportHeight = win.innerHeight || element.ownerDocument.documentElement.clientHeight;
  if (width < 4 || height < 4 || box.right <= 0 || box.bottom <= 0 || box.left >= viewportWidth || box.top >= viewportHeight) return null;
  return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width, height };
}

function vendingAnchor(doc) {
  const bank = doc.querySelector('.vending-controls.vending-projected');
  if (bank) {
    const bankBox = bank.getBoundingClientRect();
    const bankWidth = bankBox.width ?? bankBox.right - bankBox.left;
    const bankHeight = bankBox.height ?? bankBox.bottom - bankBox.top;
    if (bankWidth >= 4 && bankHeight >= 4) return { element: bank, mode: 'projected-bank' };

    const projected = [...bank.querySelectorAll('.tab-btn:not(:disabled)')];
    const rightKey = projected.sort((first, second) =>
      second.getBoundingClientRect().right - first.getBoundingClientRect().right)[0];
    if (rightKey) return { element: rightKey, mode: 'projected-right-key' };
  }

  const menu = doc.querySelector('details.home-selections');
  if (!menu) return null;
  if (menu.open) {
    const fallbackKey = menu.querySelector('.tab-btn:not(:disabled)');
    if (fallbackKey) return { element: fallbackKey, mode: 'fallback-key' };
  }
  const summary = menu.querySelector('summary');
  return summary ? { element: summary, mode: 'fallback-summary' } : null;
}

function defaultTargets(doc) {
  const profile = title => doc.querySelector(`.home-profile-actions a[title="${title}"]`);
  return [
    { id: 'photos', weight: 1.35, preferred: 'below', resolve: () => doc.getElementById('photoGalleryTrigger') },
    { id: 'linkedin', weight: 1, preferred: 'below', resolve: () => profile('LinkedIn') },
    { id: 'github', weight: 1, preferred: 'below', resolve: () => profile('GitHub') },
    { id: 'music', weight: 1, preferred: 'below', resolve: () => doc.getElementById('heroMusicToggle') },
    { id: 'vending', weight: 1, preferred: 'right', resolve: () => vendingAnchor(doc) },
  ];
}

function targetUsedBy(node) {
  if (!node?.closest) return null;
  if (node.closest('#photoGalleryTrigger')) return 'photos';
  if (node.closest('.home-profile-actions a[title="LinkedIn"]')) return 'linkedin';
  if (node.closest('.home-profile-actions a[title="GitHub"]')) return 'github';
  if (node.closest('#heroMusicToggle, #heroMusicPanel')) return 'music';
  if (node.closest('.vending-controls .tab-btn, .home-selections .tab-btn')) return 'vending';
  return null;
}

function choosePlacement(rect, viewport, preferred, size, gap, margin) {
  const room = {
    above: rect.top - margin,
    below: viewport.height - rect.bottom - margin,
    left: rect.left - margin,
    right: viewport.width - rect.right - margin,
  };
  const needed = size + gap;
  let placement = preferred !== 'auto' && room[preferred] >= needed ? preferred : null;
  if (!placement) placement = Object.entries(room).sort((a, b) => b[1] - a[1])[0][0];

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  let left = centerX - size / 2;
  let top = centerY - size / 2;
  if (placement === 'above') top = rect.top - gap - size;
  if (placement === 'below') top = rect.bottom + gap;
  if (placement === 'left') left = rect.left - gap - size;
  if (placement === 'right') left = rect.right + gap;
  left = Math.max(margin, Math.min(viewport.width - size - margin, left));
  top = Math.max(margin, Math.min(viewport.height - size - margin, top));
  const point = { above: 'down', below: 'up', left: 'right', right: 'left' }[placement];
  return { left, top, placement, point };
}

function cueMetrics(viewportWidth, targetId) {
  return viewportWidth <= 600 && targetId !== 'vending' ? MOBILE_TOOLBAR_CUE : DESKTOP_CUE;
}

export function createInteractionHints({
  doc = globalThis.document,
  win = doc?.defaultView || globalThis.window,
  root = doc?.getElementById?.('hero'),
  isBusy = () => false,
  random = Math.random,
  clock = win,
  initialDelay = FIRST_DELAY,
  repeatDelay = REPEAT_DELAY,
  cueDuration = 3_000,
  storage: suppliedStorage,
} = {}) {
  if (!doc?.body || !win || !root) return { destroy() {}, refresh() {} };
  const storage = safeStorage(win, suppliedStorage);
  const used = new Set(storedIds(storage));
  const shown = new Map();
  const targets = defaultTargets(doc);
  const motion = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const overlay = doc.createElement('div');
  overlay.className = 'interaction-hint';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.hidden = true;
  overlay.innerHTML = arrowSvg;
  doc.body.append(overlay);

  let timer = null;
  let cueTimer = null;
  let active = null;
  let lastId = null;
  let everShown = false;
  let destroyed = false;
  let wasBlocked = true;

  const clearTimer = () => {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
  };
  const clearCueTimer = () => {
    if (cueTimer !== null) clock.clearTimeout(cueTimer);
    cueTimer = null;
  };
  function hide() {
    clearCueTimer();
    active = null;
    overlay.classList.remove('is-visible');
    overlay.hidden = true;
    delete overlay.dataset.target;
    delete overlay.dataset.anchor;
  }

  function blocked() {
    const visibility = doc.visibilityState;
    if (motion?.matches || (visibility && visibility !== 'visible')) return true;
    if (typeof doc.hasFocus === 'function' && !doc.hasFocus()) return true;
    if (!root.matches('.mascot-ready, .mascot-fallback')) return true;
    if (root.dataset.view !== 'home' || root.classList.contains('is-answering')) return true;
    if (!doc.getElementById('guideAnswer')?.hidden) return true;
    if (doc.getElementById('photoAlbum')?.open) return true;
    if (doc.getElementById('heroMusicToggle')?.getAttribute('aria-expanded') === 'true') return true;
    if (doc.getElementById('mascotAskForm')?.getAttribute('aria-busy') === 'true') return true;
    const focused = doc.activeElement;
    if (focused?.matches?.('input, textarea, select, [contenteditable="true"]')) return true;
    try { if (isBusy()) return true; } catch { return true; }
    return false;
  }

  const unusedRemain = () => targets.some(target => !used.has(target.id));
  function rangeDelay(range) {
    const [minimum, maximum] = range;
    const value = Math.max(0, Math.min(.999999, Number(random()) || 0));
    return Math.round(minimum + (maximum - minimum) * value);
  }
  function schedule() {
    clearTimer();
    if (destroyed || blocked() || !unusedRemain()) return;
    const delay = rangeDelay(everShown ? repeatDelay : initialDelay);
    timer = clock.setTimeout(show, delay);
  }

  function availableTargets() {
    return targets.flatMap(definition => {
      if (used.has(definition.id)) return [];
      const found = definition.resolve?.();
      const element = found?.element || found;
      const rect = targetRect(win, element);
      if (!rect) return [];
      return [{ definition, element, rect, mode: found?.mode || 'control' }];
    });
  }

  function chooseTarget(candidates) {
    const pool = candidates.length > 1 ? candidates.filter(candidate => candidate.definition.id !== lastId) : candidates;
    const weighted = (pool.length ? pool : candidates).map(candidate => ({
      ...candidate,
      weight: candidate.definition.weight / (1 + (shown.get(candidate.definition.id) || 0) * .7),
    }));
    const total = weighted.reduce((sum, candidate) => sum + candidate.weight, 0);
    let pick = Math.max(0, Math.min(.999999, Number(random()) || 0)) * total;
    return weighted.find(candidate => (pick -= candidate.weight) <= 0) || weighted.at(-1);
  }

  function show() {
    timer = null;
    if (destroyed || blocked()) return schedule();
    const candidates = availableTargets();
    if (!candidates.length) return schedule();
    const chosen = chooseTarget(candidates);
    const viewport = {
      width: win.innerWidth || doc.documentElement.clientWidth,
      height: win.innerHeight || doc.documentElement.clientHeight,
    };
    const { size, gap, margin } = cueMetrics(viewport.width, chosen.definition.id);
    const position = choosePlacement(chosen.rect, viewport, chosen.definition.preferred, size, gap, margin);
    overlay.style.setProperty('--hint-size', `${size}px`);
    overlay.style.left = `${Math.round(position.left)}px`;
    overlay.style.top = `${Math.round(position.top)}px`;
    overlay.dataset.target = chosen.definition.id;
    overlay.dataset.anchor = chosen.mode;
    overlay.dataset.placement = position.placement;
    overlay.dataset.point = position.point;
    overlay.hidden = false;
    // Reflow restarts the short out-and-back animation when a later cue reuses
    // the same arrow and target.
    overlay.classList.remove('is-visible');
    void overlay.offsetWidth;
    overlay.classList.add('is-visible');
    active = chosen;
    lastId = chosen.definition.id;
    everShown = true;
    shown.set(lastId, (shown.get(lastId) || 0) + 1);
    cueTimer = clock.setTimeout(() => {
      hide();
      schedule();
    }, cueDuration);
  }

  function refresh() {
    if (destroyed) return;
    const nowBlocked = blocked();
    if (nowBlocked) {
      clearTimer();
      hide();
    } else if (wasBlocked || (timer === null && !active)) {
      schedule();
    }
    wasBlocked = nowBlocked;
  }

  function activity() {
    if (destroyed) return;
    clearTimer();
    hide();
    wasBlocked = blocked();
    if (!wasBlocked) schedule();
  }

  function markUsed(id) {
    if (!id || used.has(id)) return;
    used.add(id);
    saveIds(storage, used);
    if (active?.definition.id === id) hide();
  }
  function onClick(event) {
    markUsed(targetUsedBy(event.target));
    activity();
  }

  // Pointer movement also drives the 3D cabinet's parallax. Treat it as
  // activity so a cue cannot remain attached to an old projected position.
  const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'scroll', 'input', 'focusin'];
  for (const event of activityEvents) doc.addEventListener(event, activity, true);
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('visibilitychange', refresh);
  win.addEventListener?.('blur', refresh);
  win.addEventListener?.('focus', refresh);
  win.addEventListener?.('resize', activity);
  win.addEventListener?.('orientationchange', activity);
  motion?.addEventListener?.('change', refresh);

  const observer = win.MutationObserver && new win.MutationObserver(refresh);
  const observed = [
    [root, ['class', 'data-view']],
    [doc.getElementById('guideAnswer'), ['hidden']],
    [doc.getElementById('mascotAskForm'), ['aria-busy']],
    [doc.getElementById('heroMusicToggle'), ['aria-expanded']],
    [doc.getElementById('photoAlbum'), ['open']],
    [doc.getElementById('photoGalleryTrigger'), ['hidden']],
  ];
  for (const [node, attributeFilter] of observed) {
    if (node) observer?.observe(node, { attributes: true, attributeFilter });
  }

  wasBlocked = blocked();
  if (!wasBlocked) schedule();

  return {
    refresh,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimer();
      hide();
      observer?.disconnect();
      for (const event of activityEvents) doc.removeEventListener(event, activity, true);
      doc.removeEventListener('click', onClick, true);
      doc.removeEventListener('visibilitychange', refresh);
      win.removeEventListener?.('blur', refresh);
      win.removeEventListener?.('focus', refresh);
      win.removeEventListener?.('resize', activity);
      win.removeEventListener?.('orientationchange', activity);
      motion?.removeEventListener?.('change', refresh);
      overlay.remove();
    },
  };
}
