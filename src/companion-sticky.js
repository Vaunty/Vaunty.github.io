// Keeps the desktop section companion rail scrolling smoothly when a tall chat
// bubble makes the rail taller than the viewport, without per-scroll layout reads.
export function createCompanionSticky({ root, companion, margin = 24 } = {}) {
  const noop = { refresh() {}, destroy() {} };
  if (!root || !companion) return noop;
  const win = root.ownerDocument?.defaultView;
  if (!win) return noop;

  let stickyTop = margin;
  let lastScrollY = win.scrollY || 0;
  let lastApplied = '';
  let cachedSticky = false;
  let cachedHeight = 0;

  function measure() {
    cachedSticky = root.dataset.view === 'section' && win.getComputedStyle(companion).position === 'sticky';
    if (!cachedSticky) { cachedHeight = 0; return; }
    const rectHeight = companion.getBoundingClientRect().height;
    cachedHeight = Math.ceil(rectHeight > 0 ? rectHeight : (companion.offsetHeight || 0));
  }

  function apply(value) {
    const css = `${Math.round(value)}px`;
    if (css === lastApplied) return;
    lastApplied = css;
    companion.style.setProperty('--companion-top', css);
  }

  function clear() {
    if (!lastApplied) return;
    lastApplied = '';
    companion.style.removeProperty('--companion-top');
  }

  function sync(deltaY = 0, resetToTop = false) {
    if (!cachedSticky) {
      clear();
      stickyTop = margin;
      lastScrollY = win.scrollY || 0;
      return;
    }
    const vh = win.innerHeight || 0;
    const minTop = vh > 0 && cachedHeight > 0 ? Math.min(margin, vh - cachedHeight - margin) : margin;
    if (minTop >= margin || resetToTop) stickyTop = margin;
    else stickyTop = Math.max(minTop, Math.min(margin, stickyTop - deltaY));
    apply(stickyTop);
  }

  const onScroll = () => {
    const y = win.scrollY || 0;
    const dy = y - lastScrollY;
    lastScrollY = y;
    sync(dy, false);
  };

  const onLayoutChange = (resetToTop = false) => {
    lastScrollY = win.scrollY || 0;
    measure();
    sync(0, resetToTop);
  };

  const onResize = () => onLayoutChange(false);
  const resizeObserver = win.ResizeObserver ? new win.ResizeObserver(onResize) : null;
  resizeObserver?.observe(companion);
  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('resize', onResize, { passive: true });
  onLayoutChange(true);

  return {
    refresh(resetToTop = false) { onLayoutChange(resetToTop); },
    destroy() {
      resizeObserver?.disconnect();
      win.removeEventListener('scroll', onScroll);
      win.removeEventListener('resize', onResize);
      clear();
    },
  };
}
