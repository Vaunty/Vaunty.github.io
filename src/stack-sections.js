// Native scrolling: tall sections pin only after their bottom is readable.
export function createSectionStack(root = document.querySelector('[data-stack-root]')) {
  const noop = { refresh() {}, destroy() {}, setExpanded(_card, _expanded, mutate) { mutate(); }, focusWithoutScroll(target) { target.focus({ preventScroll: true }); } };
  if (!root) return noop;
  const win = root.ownerDocument.defaultView;
  if (!win.ResizeObserver) return noop;

  let cards = [];
  let frame = null;
  let destroyed = false;
  let preservingFocus = false;
  const originals = new Map();
  const observed = new Set();
  const expanded = new Set();
  const restore = card => {
    card.classList.remove('stack-card', 'stack-card-first', 'stack-card-last');
    for (const [property, value, priority] of originals.get(card) || []) {
      if (value) card.style.setProperty(property, value, priority);
      else card.style.removeProperty(property);
    }
    originals.delete(card);
  };
  const schedule = () => {
    if (!destroyed && frame === null) frame = win.requestAnimationFrame(() => {
      frame = null;
      refresh();
    });
  };
  const resize = new win.ResizeObserver(schedule);

  function refresh() {
    if (destroyed) return;
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    const candidates = [...root.children].filter(el => el.matches('[data-stack-section]'));
    // Observe hidden sections too: opening a drawer or a responsive breakpoint
    // must enroll it in the stack, even if the root's children never change.
    for (const card of observed) {
      if (!candidates.includes(card)) { resize.unobserve(card); observed.delete(card); }
    }
    for (const card of candidates) {
      if (!observed.has(card)) { resize.observe(card); observed.add(card); }
    }
    let next = root.dataset.stack === 'off' ? [] : candidates.filter(card => {
      const style = win.getComputedStyle(card);
      return !expanded.has(card) && !card.hasAttribute('data-stack-skip') && !card.hidden && card.offsetHeight > 0 &&
        style.display !== 'none' && style.position !== 'fixed' && style.position !== 'absolute';
    });
    if (next.length < 2) next = [];
    for (const card of cards) if (!next.includes(card)) restore(card);
    cards = next;
    root.classList.toggle('stack-root', cards.length > 1);
    cards.forEach((card, index) => {
      if (!originals.has(card)) originals.set(card, ['--stack-card-h', 'z-index'].map(property =>
        [property, card.style.getPropertyValue(property), card.style.getPropertyPriority(property)]));
      card.classList.add('stack-card');
      card.classList.toggle('stack-card-first', index === 0);
      card.classList.toggle('stack-card-last', index === cards.length - 1);
      const zIndex = String(index + 1);
      if (card.style.zIndex !== zIndex || card.style.getPropertyPriority('z-index')) card.style.zIndex = zIndex;
    });
    const heights = cards.map(card => Math.ceil(card.offsetHeight));
    cards.forEach((card, index) => {
      const height = `${heights[index]}px`;
      if (card.style.getPropertyValue('--stack-card-h') !== height || card.style.getPropertyPriority('--stack-card-h')) {
        card.style.setProperty('--stack-card-h', height);
      }
    });
  }

  const mutations = new win.MutationObserver(records => {
    if (records.some(record => record.target === root ||
      (record.type === 'attributes' && record.target.parentElement === root))) schedule();
  });
  mutations.observe(root, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['hidden', 'data-stack', 'data-stack-skip', 'data-stack-section'] });
  win.addEventListener('resize', schedule);

  // A focused control may be geometrically on screen but covered by a later card.
  const revealFocus = event => {
    if (preservingFocus) return;
    const target = event.target;
    if (!target.closest('.stack-card')) return;
    const rect = target.getBoundingClientRect();
    const x = Math.max(0, Math.min(win.innerWidth - 1, rect.left + rect.width / 2));
    const y = Math.max(0, Math.min(win.innerHeight - 1, rect.top + rect.height / 2));
    const hit = root.ownerDocument.elementFromPoint(x, y);
    if (rect.top < 0 || rect.bottom > win.innerHeight || !target.contains(hit)) {
      scrollToStackTarget(target, 'instant');
    }
  };
  root.addEventListener('focusin', revealFocus);
  const revealHash = () => {
    let id;
    try { id = decodeURIComponent(win.location.hash.slice(1)); } catch { return; }
    const target = id && root.ownerDocument.getElementById(id);
    if (target && root.contains(target)) scrollToStackTarget(target, 'instant');
  };
  win.addEventListener('hashchange', revealHash);
  refresh();
  revealHash();

  return {
    refresh,
    focusWithoutScroll(target) {
      preservingFocus = true;
      try { target.focus({ preventScroll: true }); }
      finally { preservingFocus = false; }
    },
    setExpanded(card, show, mutate, anchor = card) {
      // Skip stack pinning work when no multi-card stack is active.
      if (cards.length < 2 && expanded.size === 0) {
        mutate();
        return;
      }
      const top = anchor.getBoundingClientRect().top;
      const laidOut = anchor.getClientRects().length > 0;
      show ? expanded.add(card) : expanded.delete(card);
      root.classList.toggle('stack-expanded', expanded.size > 0);
      refresh();
      mutate();
      refresh();
      const shift = anchor.getBoundingClientRect().top - top;
      if (laidOut && Math.abs(shift) > .5) win.scrollBy({ top: shift, behavior: 'instant' });
    },
    destroy() {
      destroyed = true;
      if (frame !== null) win.cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      win.removeEventListener('resize', schedule);
      win.removeEventListener('hashchange', revealHash);
      root.removeEventListener('focusin', revealFocus);
      cards.forEach(restore);
      root.classList.remove('stack-root');
      root.classList.remove('stack-expanded');
      expanded.clear();
    },
  };
}

export function scrollToStackTarget(target, behavior = 'smooth') {
  const card = target.closest('.stack-card');
  if (!card) { target.scrollIntoView({ behavior, block: 'start' }); return; }
  const win = target.ownerDocument.defaultView;
  const position = card.style.getPropertyValue('position');
  const priority = card.style.getPropertyPriority('position');
  // A pinned rectangle no longer describes its original place in the document.
  // Measure in normal flow so repeated tab clicks and hash links reveal the top.
  card.style.setProperty('position', 'static');
  const top = win.scrollY + target.getBoundingClientRect().top;
  const margin = parseFloat(win.getComputedStyle(card).scrollMarginTop) || 0;
  if (position) card.style.setProperty('position', position, priority);
  else card.style.removeProperty('position');
  win.scrollTo({ top: Math.max(0, top - margin), behavior });
}
