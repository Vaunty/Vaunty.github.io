// Reveal after layout, then yield immediately to visitor input.
export function createViewportReveal(win, measure, reduced = () => false) {
  let frame = null, pending = false;
  let observer = null, expiry = null;
  function stopObserving() {
    observer?.disconnect();
    observer = null;
    if (expiry !== null) win.clearTimeout(expiry);
    expiry = null;
  }
  function cancel() {
    stopObserving();
    pending = false;
    if (frame !== null) win.cancelAnimationFrame?.(frame);
    frame = null;
  }
  function reveal() {
    frame = null;
    if (!pending) return;
    pending = false;
    const bounds = measure();
    if (!bounds || bounds.bottom <= bounds.top) return;
    const viewport = win.visualViewport;
    const top = (viewport?.offsetTop || 0) + 12;
    const bottom = (viewport?.offsetTop || 0) + (viewport?.height || win.innerHeight) - 12;
    // An overlong answer starts at its title and remains naturally scrollable.
    const delta = bounds.top < top || bounds.bottom - bounds.top > bottom - top ? bounds.top - top
      : bounds.bottom > bottom ? bounds.bottom - bottom : 0;
    if (!Number.isFinite(delta) || Math.abs(delta) <= .5) return;
    if (reduced() || !win.requestAnimationFrame) {
      win.scrollBy({ top: delta, behavior: 'instant' });
      return;
    }
    // Native smooth scrolling can commit a compositor frame after an abort.
    // Own this brief reveal so cancelling its next frame yields to input.
    const start = win.scrollY, left = win.scrollX;
    const duration = Math.min(320, 160 + Math.abs(delta) * .25);
    let started;
    const step = now => {
      started ??= now;
      const t = Math.min(1, (now - started) / duration);
      const eased = t * t * t * (t * (t * 6 - 15) + 10);
      win.scrollTo({ top: start + delta * eased, left, behavior: 'instant' });
      frame = t < 1 ? win.requestAnimationFrame(step) : null;
    };
    frame = win.requestAnimationFrame(step);
  }
  function queueReveal() {
    if (frame !== null) win.cancelAnimationFrame?.(frame);
    pending = true;
    if (!win.requestAnimationFrame) { reveal(); return; }
    frame = win.requestAnimationFrame(() => { frame = win.requestAnimationFrame(reveal); });
  }
  const onKey = event => {
    if (observer || ['Tab', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) cancel();
  };
  const onVisibility = () => { if (win.document.hidden) cancel(); };
  win.addEventListener('wheel', cancel, { passive: true });
  win.addEventListener('touchmove', cancel, { passive: true });
  win.addEventListener('pointerdown', cancel, { passive: true });
  win.addEventListener('keydown', onKey);
  win.document.addEventListener('visibilitychange', onVisibility);
  return {
    request(layoutRoot) {
      cancel();
      // A cold scene can resize above the selected player after native controls
      // are usable. Recheck only during that initial layout or until input.
      if (layoutRoot && win.ResizeObserver) {
        observer = new win.ResizeObserver((entries, source) => { if (source === observer) queueReveal(); });
        observer.observe(layoutRoot);
        expiry = win.setTimeout(stopObserving, 3000);
      }
      queueReveal();
    },
    cancel,
    destroy() {
      cancel();
      win.removeEventListener('wheel', cancel);
      win.removeEventListener('touchmove', cancel);
      win.removeEventListener('pointerdown', cancel);
      win.removeEventListener('keydown', onKey);
      win.document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
