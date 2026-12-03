export function parseSectionRoute(hash, sections) {
  if (!hash || hash === '#/') return { section: null, card: null };
  const parts = hash.match(/^#\/([^/]+)(?:\/([^/]+))?\/?$/);
  if (!parts) return null;
  try {
    const section = decodeURIComponent(parts[1]);
    return sections.includes(section) ? { section, card: parts[2] ? decodeURIComponent(parts[2]) : null } : null;
  } catch { return null; }
}

// One owner for vending visits and ordinary hash anchors. Native hash visits
// fire popstate and hashchange; their state prevents a second restoration.
export function createSectionHistory(win, sections, restore, captureReading) {
  const scrollRestoration = win.history.scrollRestoration;
  if (scrollRestoration !== undefined) win.history.scrollRestoration = 'manual';
  const valid = value => value && (value.section === null ||
    (sections.includes(value.section) && sections.includes(value.drink)));
  const routeURL = (section, card) => section ? `#/${encodeURIComponent(section)}${card ? `/${encodeURIComponent(card)}` : ''}` : '#/';
  let latestView;
  const write = (method, view, url) => {
    latestView = view;
    win.history[method]({ ...win.history.state, portfolioView: view }, '', url);
  };
  const sameRoute = (view, route) => view?.section === route?.section && (view?.card || null) === (route?.card || null);
  const initialRoute = parseSectionRoute(win.location.hash, sections);
  const initial = initialRoute || { section: null, card: null };
  const saved = win.history.state?.portfolioView;
  write('replaceState', valid(saved) && sameRoute(saved, initial) ? saved : { ...initial, drink: initial.section });

  let scrollTimer = null, lastScrollSave = -Infinity;
  function cancelScheduledSave() {
    win.clearTimeout(scrollTimer);
    scrollTimer = null;
  }
  const saveScroll = anchor => {
    cancelScheduledSave();
    const view = win.history.state?.portfolioView;
    if (!valid(view)) return;
    lastScrollSave = win.performance.now();
    const reading = captureReading?.(view.section, anchor);
    write('replaceState', { ...view, ...(reading && { reading }), scroll: { x: win.scrollX, y: win.scrollY } });
  };
  const scheduleSave = () => {
    if (scrollTimer === null) scrollTimer = win.setTimeout(saveScroll, 500);
  };
  const onScroll = () => {
    // Record the first movement immediately; coalesce subsequent scroll frames.
    if (win.performance.now() - lastScrollSave >= 500) saveScroll();
    else scheduleSave();
  };
  const onScrollEnd = () => {
    if (scrollTimer !== null) saveScroll();
  };
  const follow = view => {
    cancelScheduledSave();
    lastScrollSave = -Infinity;
    write('replaceState', view);
    restore(view);
  };
  const onPop = event => {
    const route = parseSectionRoute(win.location.hash, sections);
    const view = event.state?.portfolioView;
    if (!route) {
      if (valid(view)) follow(view);
      return;
    }
    follow(valid(view) && sameRoute(view, route) ? view : {
      ...route, drink: route.section ? (latestView?.drink || route.section) : null,
    });
  };
  const onHash = () => {
    const route = parseSectionRoute(win.location.hash, sections);
    if (route && !sameRoute(win.history.state?.portfolioView, route)) follow({ ...route, drink: route.section ? (latestView?.drink || route.section) : null });
  };
  const onClick = event => {
    const anchor = event.target.closest?.('a[href]');
    if (!anchor || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
    const url = new URL(anchor.href, win.location.href);
    if (url.origin !== win.location.origin || url.pathname !== win.location.pathname || url.search !== win.location.search) return;
    const route = parseSectionRoute(url.hash, sections);
    if (!route) return;
    // Save the leaving scroll position and actual held drink before the visit.
    event.preventDefault();
    const current = win.history.state?.portfolioView;
    const view = { ...route, drink: route.section ? (current?.drink || route.section) : null };
    saveScroll(anchor);
    if (win.location.hash !== url.hash) write('pushState', view, url.hash);
    follow(view);
  };
  win.addEventListener('popstate', onPop);
  win.addEventListener('hashchange', onHash);
  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('scrollend', onScrollEnd);
  win.document.addEventListener('click', onClick);
  return {
    scheduleSave,
    saveReading: () => saveScroll(),
    start() {
      const view = win.history.state?.portfolioView;
      if (initialRoute && view?.section) restore(view);
    },
    record(section, drink, card = null) {
      const view = { section, drink: section ? drink : null, card: section ? card : null };
      if (!valid(view)) return;
      const current = win.history.state?.portfolioView;
      if (sameRoute(current, view) && current?.drink === view.drink) return;
      saveScroll();
      write('pushState', view, routeURL(section, card));
      lastScrollSave = -Infinity;
    },
    destroy() {
      win.removeEventListener('popstate', onPop);
      win.removeEventListener('hashchange', onHash);
      win.removeEventListener('scroll', onScroll);
      win.removeEventListener('scrollend', onScrollEnd);
      cancelScheduledSave();
      win.document.removeEventListener('click', onClick);
      if (scrollRestoration !== undefined) win.history.scrollRestoration = scrollRestoration;
    },
  };
}
