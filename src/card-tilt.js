const properties = ['--tilt-x', '--tilt-y', '--tilt-light-x', '--tilt-light-y', '--tilt-strength'];
const clamp = value => Math.max(-1, Math.min(1, value));

// Opt-in enhancement: native links, selection and scrolling keep their own
// events. Only hovered cards and their short return-to-rest need frames.
export function createCardTilt(root) {
  const doc = root?.ownerDocument, win = doc?.defaultView;
  if (!win?.matchMedia || !win.requestAnimationFrame) return { reset() {}, destroy() {} };
  const pointer = win.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 761px)');
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const states = new Map();
  let active = null, frame = null, lastTime = null, destroyed = false;
  const enabled = () => !destroyed && pointer.matches && !reduced.matches && !doc.hidden;
  const selection = () => doc.getSelection?.()?.isCollapsed === false;

  function restore(card, state) {
    for (const [name, value, priority] of state.original) {
      if (value) card.style.setProperty(name, value, priority);
      else card.style.removeProperty(name);
    }
    if (!state.hadClass) card.classList.remove('is-tilting');
    states.delete(card);
    if (active === card) active = null;
    if (!states.size) observer?.disconnect();
  }
  function reset() {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = lastTime = null;
    for (const [card, state] of states) restore(card, state);
    active = null;
  }
  function schedule() {
    if (frame === null && states.size) frame = win.requestAnimationFrame(tick);
  }
  function leave() {
    if (!active) return;
    const state = states.get(active);
    state.targetX = state.targetY = state.targetStrength = 0;
    active = null;
    schedule();
  }
  function tick(time) {
    frame = null;
    if (!enabled()) { reset(); return; }
    const dt = lastTime === null ? 1 / 60 : Math.max(0, Math.min(.1, (time - lastTime) / 1000));
    lastTime = time;
    const ease = 1 - Math.exp(-18 * dt);
    let moving = false;
    for (const [card, state] of states) {
      if (!card.isConnected || !root.contains(card)) { restore(card, state); continue; }
      const distance = Math.abs(state.targetX - state.x) + Math.abs(state.targetY - state.y) +
        Math.abs(state.targetStrength - state.strength);
      if (distance < .001) {
        state.x = state.targetX; state.y = state.targetY; state.strength = state.targetStrength;
        if (!state.strength) { restore(card, state); continue; }
      } else {
        state.x += (state.targetX - state.x) * ease;
        state.y += (state.targetY - state.y) * ease;
        state.strength += (state.targetStrength - state.strength) * ease;
        moving = true;
      }
      card.style.setProperty('--tilt-x', `${(-state.y * state.angle).toFixed(3)}deg`);
      card.style.setProperty('--tilt-y', `${(state.x * state.angle).toFixed(3)}deg`);
      card.style.setProperty('--tilt-light-x', `${(50 + state.x * 50).toFixed(2)}%`);
      card.style.setProperty('--tilt-light-y', `${(50 + state.y * 50).toFixed(2)}%`);
      card.style.setProperty('--tilt-strength', state.strength.toFixed(4));
    }
    if (moving) schedule(); else lastTime = null;
  }
  function move(event) {
    if (!enabled() || event.pointerType !== 'mouse' || event.buttons || selection()) { reset(); return; }
    const card = event.target.closest?.('[data-tilt-card]');
    if (!card || !root.contains(card) || card.contains(doc.activeElement) ||
        event.target.closest?.('a,button,input,textarea,select,[contenteditable]')) { leave(); return; }
    if (active !== card) leave();
    let state = states.get(card);
    if (!state) {
      // Read before applying any tilt. Reuse this rectangle even when the card
      // is transformed, so its own movement cannot feed back into the input.
      const rect = card.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return;
      state = { rect, x: 0, y: 0, strength: 0, targetX: 0, targetY: 0, targetStrength: 1,
        angle: 2.2 * Math.min(1, 520 / Math.max(rect.width, rect.height)),
        original: properties.map(name => [name, card.style.getPropertyValue(name), card.style.getPropertyPriority(name)]),
        hadClass: card.classList.contains('is-tilting') };
      states.set(card, state);
      card.classList.add('is-tilting');
      // Only observe while at least one card is held/settling. This also catches
      // replacement of the entire root when no animation frame is pending.
      observer?.observe(doc.documentElement, { childList: true, subtree: true });
    }
    active = card;
    state.targetX = clamp((event.clientX - state.rect.left) / state.rect.width * 2 - 1);
    state.targetY = clamp((event.clientY - state.rect.top) / state.rect.height * 2 - 1);
    state.targetStrength = 1;
    schedule();
  }
  function out(event) {
    if (active && !(event.relatedTarget instanceof win.Node && active.contains(event.relatedTarget))) leave();
  }
  function selectionChanged() { if (selection()) reset(); }
  function key(event) { if (event.key === 'Tab') reset(); }
  function modeChanged() { if (!enabled()) reset(); }
  const observer = win.MutationObserver ? new win.MutationObserver(() => {
    for (const [card, state] of states) if (!card.isConnected || !root.contains(card)) restore(card, state);
    if (!states.size && frame !== null) { win.cancelAnimationFrame(frame); frame = lastTime = null; }
  }) : null;

  const listeners = [
    [root, 'pointermove', move, { passive: true }], [root, 'pointerout', out, { passive: true }],
    [root, 'pointerdown', reset, { passive: true }], [root, 'pointercancel', reset],
    [root, 'focusin', reset], [doc, 'keydown', key], [doc, 'selectionchange', selectionChanged],
    [doc, 'visibilitychange', reset], [win, 'blur', reset],
    [win, 'scroll', reset, { capture: true, passive: true }], [win, 'resize', reset],
  ];
  for (const [target, type, handler, options] of listeners) target.addEventListener(type, handler, options);
  pointer.addEventListener('change', modeChanged);
  reduced.addEventListener('change', modeChanged);
  return {
    reset,
    destroy() {
      if (destroyed) return;
      destroyed = true; reset(); observer?.disconnect();
      for (const [target, type, handler, options] of listeners) target.removeEventListener(type, handler, options);
      pointer.removeEventListener('change', modeChanged);
      reduced.removeEventListener('change', modeChanged);
    },
  };
}
