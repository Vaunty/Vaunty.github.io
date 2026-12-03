import { currentSpotifyPlaylists, loadSpotifyPlaylists, syncPlaylistDetails } from './activity.js';
import { getSpotifyPlayer, normalizePlaylists } from './spotify-player.js';
import { getPlaylistTheme } from './playlist-themes.js';
import { esc } from './util.js';

export function createHeroMusicPicker({
  toggle, panel, wrap, loadPlaylists, initialPlaylists = loadPlaylists ? () => [] : currentSpotifyPlaylists,
}) {
  if (!toggle || !panel || !wrap) return { close() {}, isOpen: () => false, destroy() {} };
  const doc = toggle.ownerDocument;
  const win = doc.defaultView;
  const player = getSpotifyPlayer(doc);
  const loadCatalog = loadPlaylists ?? loadSpotifyPlaylists;
  let open = false, loading = false, loadGeneration = 0;
  let currentPlaylists = [], status = 'idle';
  let activeIndex = 0, viewMode = 'carousel';
  let dragState = null, dragRaf = 0, suppressNextClick = false, suppressTimer = 0, lastWheelAt = 0;
  let openingFocusGuard = false, focusGuardHandle = null, focusGuardUsesFrame = false;

  function stopOpeningFocusGuard() {
    openingFocusGuard = false;
    if (focusGuardHandle === null) return;
    if (focusGuardUsesFrame) win?.cancelAnimationFrame?.(focusGuardHandle);
    else win?.clearTimeout?.(focusGuardHandle);
    focusGuardHandle = null;
  }

  function focusOpenPanel() {
    panel.querySelector('[data-hero-music-close]')?.focus({ preventScroll: true });
  }

  function startOpeningFocusGuard() {
    stopOpeningFocusGuard();
    openingFocusGuard = true;
    const release = () => {
      openingFocusGuard = false;
      focusGuardHandle = null;
    };
    focusGuardUsesFrame = Boolean(win?.requestAnimationFrame);
    focusGuardHandle = focusGuardUsesFrame
      ? win.requestAnimationFrame(release)
      : win?.setTimeout?.(release, 0) ?? null;
  }

  const clampIndex = idx => {
    const n = currentPlaylists.length;
    return n ? ((idx % n) + n) % n : 0;
  };

  function cancelDrag() {
    if (dragRaf && win?.cancelAnimationFrame) win.cancelAnimationFrame(dragRaf);
    dragRaf = 0;
    if (suppressTimer && win?.clearTimeout) win.clearTimeout(suppressTimer);
    suppressTimer = 0;
    suppressNextClick = false;
    if (!dragState) return;
    dragState.track?.classList.remove('is-dragging');
    dragState = null;
  }

  function syncViewChrome() {
    panel.dataset.pickerView = viewMode;
    const viewBtn = panel.querySelector('[data-hero-music-view]');
    if (viewBtn) {
      const isGrid = viewMode === 'grid';
      viewBtn.setAttribute('aria-pressed', String(isGrid));
      viewBtn.setAttribute('aria-label', isGrid ? 'Switch to single playlist carousel' : 'Show all playlists in a grid');
      viewBtn.title = isGrid ? 'Carousel view' : 'View all playlists';
      viewBtn.textContent = isGrid ? 'Card' : 'All';
    }
    const track = panel.querySelector('.hero-music-list');
    if (track) track.style.transform = viewMode === 'carousel' ? `translate3d(-${activeIndex * 100}%, 0, 0)` : '';
    panel.querySelectorAll('.hero-music-item').forEach((item, i) => {
      const hiddenInCarousel = viewMode === 'carousel' && i !== activeIndex;
      item.setAttribute('aria-hidden', hiddenInCarousel ? 'true' : 'false');
      for (const el of item.querySelectorAll('button, a')) el.tabIndex = hiddenInCarousel ? -1 : 0;
    });
    panel.querySelectorAll('[data-hero-music-dot]').forEach((dot, i) => {
      const active = i === activeIndex;
      dot.classList.toggle('is-active', active);
      if (active) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    const counter = panel.querySelector('[data-hero-music-counter]');
    if (counter && currentPlaylists.length) counter.textContent = `${activeIndex + 1} / ${currentPlaylists.length}`;
  }

  function updateSubtitle(snap) {
    const activeSub = panel.querySelector('[data-hero-music-sub]');
    if (!activeSub) return;
    const shown = currentPlaylists[activeIndex];
    const targetId = snap.theme?.id || snap.selectedId || (open && shown ? shown.id : null);
    const targetName = (snap.theme?.id && currentPlaylists.find(p => p.id === snap.theme.id)?.name)
      || snap.selectedName
      || (open && shown ? shown.name : '');
    const vibe = targetId ? getPlaylistTheme(targetId)?.tag : '';
    activeSub.textContent = targetName ? `${targetName}${vibe ? ` · ${vibe}` : ''}` : 'Swipe to browse themes';
  }

  function updateButton(snap) {
    const active = Boolean(snap.selectedId);
    const playing = snap.phase === 'playing';
    const themed = Boolean(snap.themeEnabled);
    toggle.classList.toggle('is-themed', themed);
    toggle.classList.toggle('is-active', active || themed);
    toggle.classList.toggle('is-playing', playing);
    toggle.setAttribute('aria-label', active ? `Music playlists: ${snap.selectedName || 'Selected'}${playing ? ' (Playing)' : ''}` : 'Open music playlists');
    toggle.setAttribute('title', active ? `${snap.selectedName}${playing ? ' · Playing' : ''}` : 'Pick a playlist');
    const resetBtn = panel.querySelector('[data-hero-music-reset]');
    if (resetBtn) resetBtn.hidden = !themed;
    updateSubtitle(snap);
  }

  function goToSlide(nextIndex) {
    if (!currentPlaylists.length) return;
    const target = clampIndex(nextIndex);
    const changed = target !== activeIndex;
    activeIndex = target;
    // A visitor can use the arrows from the cover or its Spotify link, then
    // press Enter. Keep that same control focused on the newly visible slide.
    const focused = doc.activeElement;
    if (changed && focused?.closest('.hero-music-item')) {
      const slide = panel.querySelector(`[data-slide-index="${target}"]`);
      slide.removeAttribute('aria-hidden');
      slide.querySelector(focused.matches('a') ? '.hero-music-ext' : '.hero-music-card').focus({ preventScroll: true });
    } else if (changed && focused?.matches('[data-hero-music-dot]')) {
      panel.querySelector(`[data-hero-music-dot="${target}"]`).focus({ preventScroll: true });
    }
    syncViewChrome();
    const playlist = currentPlaylists[activeIndex];
    if (playlist) {
      player.previewTheme(playlist);
      const live = panel.querySelector('[data-hero-music-live]');
      if (live && changed) {
        const theme = getPlaylistTheme(playlist.id);
        live.textContent = `${playlist.name}${theme ? `, ${theme.tag}` : ''} (${activeIndex + 1} of ${currentPlaylists.length})`;
      }
    }
    updateSubtitle(player.snapshot);
  }

  function renderBody() {
    const body = panel.querySelector('[data-hero-music-body]');
    const foot = panel.querySelector('.hero-music-foot');
    const live = panel.querySelector('[data-hero-music-live]');
    const viewBtn = panel.querySelector('[data-hero-music-view]');
    if (!body) return;
    const hadFocus = body.contains(doc.activeElement);

    const showMessage = (msg, retry = false) => {
      if (live) live.textContent = msg;
      if (foot) foot.hidden = true;
      if (viewBtn) viewBtn.hidden = true;
      body.innerHTML = retry
        ? `<div class="hero-music-state"><p class="hero-music-message">${msg}</p><button type="button" class="hero-music-retry" data-hero-music-retry>Retry</button></div>`
        : `<p class="hero-music-message">${msg}</p>`;
      if (retry && hadFocus) body.querySelector('[data-hero-music-retry]')?.focus({ preventScroll: true });
    };

    if (loading && !currentPlaylists.length) return showMessage('Loading playlists…');
    if (!currentPlaylists.length && (status === 'unavailable' || status === 'not_connected')) {
      return showMessage(status === 'not_connected' ? 'Not connected yet.' : 'Playlists are temporarily unavailable.', true);
    }
    if (!currentPlaylists.length) return showMessage('No curated public playlists to show yet.');

    const activeThemeId = doc.documentElement.dataset.musicTheme || player.selectedId;
    if (activeThemeId) {
      const found = currentPlaylists.findIndex(p => p.id === activeThemeId);
      if (found >= 0) activeIndex = found;
    } else {
      activeIndex = clampIndex(activeIndex);
    }

    if (live) live.textContent = '';
    if (foot) foot.hidden = false;
    if (viewBtn) viewBtn.hidden = currentPlaylists.length <= 1;

    const slidesHtml = currentPlaylists.map((p, idx) => {
      const theme = getPlaylistTheme(p.id);
      const swatch = theme ? ` style="--card-swatch:${esc(theme.accent)}"` : '';
      return `<li class="hero-music-item" data-slide-index="${idx}"${swatch}><button type="button" class="hero-music-card" data-playlist="${esc(p.id)}" aria-pressed="false" aria-label="Select ${esc(p.name)} and load its Spotify player"><span class="hero-music-art"></span><span class="hero-music-meta"><span class="hero-music-name">${esc(p.name)}</span>${theme ? `<span class="hero-music-vibe">${esc(theme.tag)}</span>` : ''}<span class="hero-music-status">Listen in Spotify</span></span></button><a class="hero-music-ext" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(p.name)} in Spotify (opens in a new tab)">↗</a></li>`;
    }).join('');

    const dotsHtml = currentPlaylists.map((p, idx) => {
      const theme = getPlaylistTheme(p.id);
      const dotColor = theme ? ` style="--dot-color:${esc(theme.accent)}"` : '';
      return `<button type="button" class="hero-music-dot-btn" data-hero-music-dot="${idx}" aria-label="Show ${esc(p.name)}"${dotColor}></button>`;
    }).join('');

    body.innerHTML = `
      <div class="hero-music-viewport" data-hero-music-viewport>
        <ul class="hero-music-list">${slidesHtml}</ul>
      </div>
      <div class="hero-music-pager">
        <button type="button" class="hero-music-nav hero-music-prev" data-hero-music-prev aria-label="Previous playlist">&#8249;</button>
        <div class="hero-music-dots" role="group" aria-label="Choose a playlist">${dotsHtml}</div>
        <span class="hero-music-counter" data-hero-music-counter>${activeIndex + 1} / ${currentPlaylists.length}</span>
        <button type="button" class="hero-music-nav hero-music-next" data-hero-music-next aria-label="Next playlist">&#8250;</button>
      </div>`;

    syncPlaylistDetails(body, currentPlaylists);
    player.syncCards();
    syncViewChrome();
    updateSubtitle(player.snapshot);
    if (hadFocus) {
      const focusTarget = viewMode === 'carousel'
        ? body.querySelector(`.hero-music-item[data-slide-index="${activeIndex}"] .hero-music-card`)
        : body.querySelector('.hero-music-card');
      focusTarget?.focus({ preventScroll: true });
    }
  }

  function showPlaylists(playlists) {
    const shownId = currentPlaylists[activeIndex]?.id;
    currentPlaylists = playlists;
    const body = panel.querySelector('[data-hero-music-body]');
    const cards = body?.querySelectorAll('.hero-music-card');
    if (playlists.length && cards?.length === playlists.length && playlists.every((p, i) => cards[i].dataset.playlist === p.id)) {
      syncPlaylistDetails(body, playlists);
      updateSubtitle(player.snapshot);
    } else if (open) {
      activeIndex = Math.max(0, playlists.findIndex(p => p.id === shownId));
      renderBody();
    }
  }

  async function ensureLoaded(retry = false) {
    if (loading) { showPlaylists(currentPlaylists); return; }
    loading = true;
    const gen = ++loadGeneration;
    const local = normalizePlaylists({ playlists: initialPlaylists() });
    showPlaylists(local.length ? local : currentPlaylists);
    let refreshed = currentPlaylists;
    try {
      const result = await loadCatalog(retry);
      if (gen !== loadGeneration) return;
      status = result?.status || 'unavailable';
      const next = normalizePlaylists(result);
      if (status === 'ok' || next.length) refreshed = next;
    } catch {
      if (gen !== loadGeneration) return;
      status = 'unavailable';
    } finally {
      if (gen === loadGeneration) {
        loading = false;
        showPlaylists(refreshed);
      }
    }
  }

  function setOpen(next, { restoreFocus = false } = {}) {
    if (open === next) return;
    open = next;
    if (!open) {
      cancelDrag();
      stopOpeningFocusGuard();
    }
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      // The dock receives focus after a playlist is selected. On touch browsers
      // that transfer can land after a rapid reopen and look like outside focus.
      // Anchor this popover to a control that survives playlist re-rendering and
      // ignore only that opening-frame transfer; real outside presses still close it.
      startOpeningFocusGuard();
      focusOpenPanel();
      win?.queueMicrotask?.(() => {
        if (open && openingFocusGuard && !wrap.contains(doc.activeElement)) focusOpenPanel();
      });
      player.collapse();
      const themeId = doc.documentElement.dataset.musicTheme || player.selectedId;
      const selected = currentPlaylists.findIndex(p => p.id === themeId);
      if (selected >= 0 && selected !== activeIndex) {
        activeIndex = selected;
        syncViewChrome();
      }
      updateButton(player.snapshot);
      void ensureLoaded(false);
    } else if (restoreFocus) {
      toggle.focus({ preventScroll: true });
    }
  }

  const onToggleClick = event => {
    event.stopPropagation();
    setOpen(!open);
  };

  const onPanelClick = event => {
    event.stopPropagation();
    if (suppressNextClick) {
      suppressNextClick = false;
      event.preventDefault();
      return;
    }
    const target = event.target;
    if (target.closest('[data-hero-music-close]')) return setOpen(false, { restoreFocus: true });
    if (target.closest('[data-hero-music-reset]')) return player.resetColors();
    if (target.closest('[data-hero-music-retry]')) return void ensureLoaded(true);
    if (target.closest('[data-hero-music-view]')) {
      viewMode = viewMode === 'carousel' ? 'grid' : 'carousel';
      syncViewChrome();
      if (panel.animate && !win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        panel.animate([{ opacity: 0.72, transform: 'scale(0.985)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
      }
      return;
    }
    if (target.closest('[data-hero-music-prev]')) return goToSlide(activeIndex - 1);
    if (target.closest('[data-hero-music-next]')) return goToSlide(activeIndex + 1);
    const dotBtn = target.closest('[data-hero-music-dot]');
    if (dotBtn) {
      const idx = Number(dotBtn.dataset.heroMusicDot);
      if (Number.isInteger(idx)) goToSlide(idx);
      return;
    }
    const cardBtn = target.closest('[data-playlist]');
    if (!cardBtn) return;
    const idx = currentPlaylists.findIndex(item => item.id === cardBtn.dataset.playlist);
    if (idx < 0) return;
    activeIndex = idx;
    syncViewChrome();
    void player.select(currentPlaylists[idx]);
    setOpen(false);
    player.focusControls();
  };

  // Horizontal drag/swipe across the carousel cover.
  const onPanelPointerDown = event => {
    event.stopPropagation();
    if (viewMode !== 'carousel' || currentPlaylists.length <= 1) return;
    const viewport = event.target.closest?.('[data-hero-music-viewport]');
    if (!viewport || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragState = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      locked: false,
      width: Math.max(120, viewport.getBoundingClientRect().width || 220),
      track: viewport.querySelector('.hero-music-list'),
    };
  };

  const commitDragFrame = () => {
    dragRaf = 0;
    if (!dragState?.locked || !dragState.track) return;
    const pct = (dragState.dx / dragState.width) * 100;
    dragState.track.style.transform = `translate3d(${-activeIndex * 100 + pct}%, 0, 0)`;
  };

  const onDocPointerMove = event => {
    if (!dragState || event.pointerId !== dragState.id) return;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    if (!dragState.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { dragState = null; return; }
      dragState.locked = true;
      dragState.track?.classList.add('is-dragging');
    }
    dragState.dx = dx;
    if (win?.requestAnimationFrame) {
      if (!dragRaf) dragRaf = win.requestAnimationFrame(commitDragFrame);
    } else {
      commitDragFrame();
    }
  };

  const finishDrag = event => {
    if (!dragState || (event && event.pointerId !== undefined && event.pointerId !== dragState.id)) return;
    const state = dragState;
    if (dragRaf && win?.cancelAnimationFrame) win.cancelAnimationFrame(dragRaf);
    dragRaf = 0;
    dragState = null;
    state.track?.classList.remove('is-dragging');
    if (event.type === 'pointercancel') {
      syncViewChrome();
      return;
    }
    if (state.locked) {
      suppressNextClick = true;
      if (suppressTimer && win?.clearTimeout) win.clearTimeout(suppressTimer);
      suppressTimer = win?.setTimeout ? win.setTimeout(() => { suppressNextClick = false; suppressTimer = 0; }, 120) : 0;
      if (state.dx <= -34) goToSlide(activeIndex + 1);
      else if (state.dx >= 34) goToSlide(activeIndex - 1);
      else syncViewChrome();
    }
  };

  const onPanelWheel = event => {
    if (!open || viewMode !== 'carousel' || currentPlaylists.length <= 1) return;
    if (!event.target.closest?.('[data-hero-music-viewport]')) return;
    if (event.ctrlKey || (Math.abs(event.deltaY) >= Math.abs(event.deltaX) && panel.scrollHeight > panel.clientHeight)) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 18) return;
    event.preventDefault();
    const now = event.timeStamp || Date.now();
    if (now - lastWheelAt < 240) return;
    lastWheelAt = now;
    goToSlide(activeIndex + (delta > 0 ? 1 : -1));
  };

  const onKeydown = event => {
    if (!open || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false, { restoreFocus: true });
      return;
    }
    if (viewMode === 'carousel' && currentPlaylists.length > 1 && wrap.contains(doc.activeElement)) {
      if (event.key === 'ArrowRight') { event.preventDefault(); goToSlide(activeIndex + 1); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); goToSlide(activeIndex - 1); }
    }
  };

  const onOutsidePointer = event => {
    if (open && !wrap.contains(event.target)) setOpen(false);
  };

  const onFocusOut = event => {
    if (!open || !event.relatedTarget || wrap.contains(event.relatedTarget)) return;
    if (openingFocusGuard) {
      win?.queueMicrotask?.(() => {
        if (open && openingFocusGuard && !wrap.contains(doc.activeElement)) focusOpenPanel();
      });
      return;
    }
    setOpen(false);
  };

  toggle.addEventListener('click', onToggleClick);
  panel.addEventListener('click', onPanelClick);
  panel.addEventListener('pointerdown', onPanelPointerDown);
  panel.addEventListener('wheel', onPanelWheel, { passive: false });
  wrap.addEventListener('focusout', onFocusOut);
  doc.addEventListener('pointermove', onDocPointerMove, { passive: true });
  doc.addEventListener('pointerup', finishDrag);
  doc.addEventListener('pointercancel', finishDrag);
  doc.addEventListener('keydown', onKeydown, true);
  doc.addEventListener('pointerdown', onOutsidePointer);
  const unsubscribe = player.subscribe(updateButton);

  return {
    open: () => setOpen(true),
    close: opts => setOpen(false, opts),
    isOpen: () => open,
    destroy() {
      loadGeneration++;
      cancelDrag();
      stopOpeningFocusGuard();
      unsubscribe();
      toggle.removeEventListener('click', onToggleClick);
      panel.removeEventListener('click', onPanelClick);
      panel.removeEventListener('pointerdown', onPanelPointerDown);
      panel.removeEventListener('wheel', onPanelWheel);
      wrap.removeEventListener('focusout', onFocusOut);
      doc.removeEventListener('pointermove', onDocPointerMove);
      doc.removeEventListener('pointerup', finishDrag);
      doc.removeEventListener('pointercancel', finishDrag);
      doc.removeEventListener('keydown', onKeydown, true);
      doc.removeEventListener('pointerdown', onOutsidePointer);
    },
  };
}
