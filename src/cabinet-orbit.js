import * as THREE from 'three';

const DRAG_THRESHOLD = 5;
const FOLLOW_DAMPING = 22;
const INERTIA_DAMPING = 14;
const INERTIA_DURATION = .28;
const MAX_SPEED = 1.8;
const SETTLE_DURATION = .28;
const EPSILON = 1e-6;
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
const enabled = value => typeof value === 'function' ? value() : !!value;

// Keep the front and its keys visible even with hover parallax.
const ORBIT_LIMITS = Object.freeze({ yaw: THREE.MathUtils.degToRad(9.4), pitch: THREE.MathUtils.degToRad(4.5) });

// Resistance increases near the limit. Dragging back toward rest responds
// one-to-one so reversing direction feels immediate.
function pushWithinLimit(value, amount, limit) {
  if (!amount) return value;
  const direction = Math.sign(amount);
  let distance = Math.abs(amount);
  if (value * direction < 0) {
    const back = Math.min(distance, Math.abs(value));
    value += direction * back; distance -= back;
    if (distance <= 0) return value;
  }
  const travelled = Math.min(Math.abs(value), limit);
  return direction * (limit - (limit - travelled) * Math.exp(-distance / limit));
}

// Keep the drag offset relative to the host's base pose. The host uses
// onChange to keep the cabinet centered as it turns.
export function createCabinetOrbit({ object, element, hitTest,
  onChange = () => {}, disabled = () => false, reducedMotion = () => false, limits = ORBIT_LIMITS }) {
  const doc = element.ownerDocument, win = doc.defaultView;
  const base = object.quaternion.clone(), nextPose = new THREE.Quaternion();
  const yawRotation = new THREE.Quaternion(), pitchRotation = new THREE.Quaternion();
  const current = { yaw: 0, pitch: 0 }, target = { yaw: 0, pitch: 0 }, velocity = { yaw: 0, pitch: 0 };
  let active = null, dragOccurred = false, suppressClick = false, inertiaLeft = 0, settling = null, destroyed = false;

  const clampAxis = axis => THREE.MathUtils.clamp(current[axis], -limits[axis], limits[axis]);
  function apply() {
    // The applied pose is clamped as well, so no input, inertia or numerical
    // path can present the cabinet beyond its limits.
    yawRotation.setFromAxisAngle(UP, clampAxis('yaw'));
    pitchRotation.setFromAxisAngle(RIGHT, clampAxis('pitch'));
    nextPose.copy(base).multiply(yawRotation).multiply(pitchRotation).normalize();
    if (1 - Math.abs(nextPose.dot(object.quaternion)) < 1e-14) return;
    object.quaternion.copy(nextPose);
    object.updateMatrix();
    onChange();
  }
  const offsetSize = offset => Math.hypot(offset.yaw, offset.pitch);
  function releaseCapture(pointer) {
    if (!pointer?.captureTarget) return;
    try {
      if (pointer.captureTarget.hasPointerCapture?.(pointer.id)) pointer.captureTarget.releasePointerCapture(pointer.id);
    } catch { /* A removed element may already have released its capture. */ }
  }
  function stopMotion() { velocity.yaw = velocity.pitch = 0; inertiaLeft = 0; }
  function cancel() {
    const pointer = active;
    active = null;
    releaseCapture(pointer);
    stopMotion();
    target.yaw = current.yaw; target.pitch = current.pitch;
  }
  function eventTime(event) {
    return Number.isFinite(event.timeStamp) ? event.timeStamp : win.performance.now();
  }
  function push(yaw, pitch) {
    target.yaw = pushWithinLimit(target.yaw, yaw, limits.yaw);
    target.pitch = pushWithinLimit(target.pitch, pitch, limits.pitch);
  }
  function down(event) {
    if (destroyed || active) return;
    // A fresh gesture must not inherit suppression from an older drag whose
    // browser emitted no click (for example after pointercancel).
    dragOccurred = false; suppressClick = false;
    if (enabled(disabled) || event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return;
    // Text inputs retain selection/editing even if their rectangle overlaps a
    // raycast hit. Other controls are accepted only by the host's hitTest.
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]') || !hitTest(event)) return;
    settling = null; stopMotion();
    target.yaw = current.yaw; target.pitch = current.pitch;
    const rect = element.getBoundingClientRect();
    const captureTarget = event.target.setPointerCapture ? event.target : element;
    active = { id: event.pointerId, type: event.pointerType, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, time: eventTime(event), dragged: false,
      sensitivity: 2.4 / Math.max(320, Math.min(rect.width, rect.height)), captureTarget };
    // Capture the original button, not its parent stage. A tap still targets
    // that button; only a gesture that crosses the threshold loses its click.
    try { captureTarget.setPointerCapture?.(event.pointerId); } catch { /* Synthetic/unsupported capture. */ }
  }
  function move(event) {
    if (!active || event.pointerId !== active.id) return;
    if (enabled(disabled)) { cancel(); return; }
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    if (!active.dragged && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < DRAG_THRESHOLD) return;
    active.dragged = dragOccurred = suppressClick = true;
    if (event.cancelable) event.preventDefault();
    const time = eventTime(event), seconds = Math.max(1 / 120, Math.min(.1, (time - active.time) / 1000));
    active.x = event.clientX; active.y = event.clientY; active.time = time;
    if (!dx && !dy) return;
    const yaw = dx * active.sensitivity, pitch = dy * active.sensitivity;
    push(yaw, pitch);
    const speed = Math.hypot(yaw, pitch) / seconds, scale = speed > MAX_SPEED ? MAX_SPEED / speed : 1;
    const blend = 1 - Math.exp(-seconds * 30);
    velocity.yaw += (yaw / seconds * scale - velocity.yaw) * blend;
    velocity.pitch += (pitch / seconds * scale - velocity.pitch) * blend;
    if (enabled(reducedMotion)) { current.yaw = target.yaw; current.pitch = target.pitch; stopMotion(); apply(); }
  }
  function up(event) {
    if (!active || event.pointerId !== active.id) return;
    const pointer = active;
    active = null;
    releaseCapture(pointer);
    if (pointer.dragged && !enabled(reducedMotion) && eventTime(event) - pointer.time <= 90) inertiaLeft = INERTIA_DURATION;
    else stopMotion();
  }
  function cancelled(event) {
    if (active && (event.pointerId === undefined || event.pointerId === active.id)) cancel();
  }
  function click(event) {
    // Keep keyboard activation working. consumeDrag is separately available
    // to a host's raycast pointerup handler; consuming it cannot leak a DOM click.
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault(); event.stopImmediatePropagation();
  }
  function touchMove(event) {
    if (!active || active.type !== 'touch') return;
    if (event.touches?.length > 1) { cancel(); return; }
    // Do not disable scrolling on the whole stage. Only a touch that started
    // on the cabinet is claimed; touches elsewhere retain native page scrolling.
    if (event.cancelable) event.preventDefault();
  }
  element.addEventListener('pointerdown', down, true);
  doc.addEventListener('pointermove', move, { capture: true, passive: false });
  doc.addEventListener('pointerup', up, true);
  doc.addEventListener('pointercancel', cancelled, true);
  doc.addEventListener('lostpointercapture', cancelled, true);
  element.addEventListener('click', click, true);
  doc.addEventListener('touchmove', touchMove, { capture: true, passive: false });
  win.addEventListener('blur', cancel);

  function settle({ immediate = false } = {}) {
    cancel();
    if (immediate || enabled(reducedMotion)) {
      settling = null; current.yaw = current.pitch = target.yaw = target.pitch = 0; apply();
    } else if (!settling && offsetSize(current) > EPSILON) {
      settling = { yaw: current.yaw, pitch: current.pitch, time: 0 };
      target.yaw = target.pitch = 0;
    }
  }
  function reset() {
    settle({ immediate: true });
    dragOccurred = false; suppressClick = false;
  }
  return {
    update(dt) {
      if (destroyed || !Number.isFinite(dt) || dt <= 0) return;
      if (active && enabled(disabled)) cancel();
      if (!active && !settling && inertiaLeft === 0 && current.yaw === target.yaw && current.pitch === target.pitch) return;
      if (settling) {
        settling.time += dt;
        const t = Math.min(1, settling.time / SETTLE_DURATION);
        const remaining = 1 - t * t * t * (t * (t * 6 - 15) + 10);
        current.yaw = settling.yaw * remaining; current.pitch = settling.pitch * remaining;
        if (t === 1) { settling = null; current.yaw = current.pitch = target.yaw = target.pitch = 0; }
      } else if (enabled(reducedMotion)) {
        stopMotion(); current.yaw = target.yaw; current.pitch = target.pitch;
      } else {
        if (!active && inertiaLeft > 0) {
          const step = Math.min(dt, inertiaLeft), decay = Math.exp(-INERTIA_DAMPING * step);
          const travel = (1 - decay) / INERTIA_DAMPING;
          push(velocity.yaw * travel, velocity.pitch * travel);
          velocity.yaw *= decay; velocity.pitch *= decay;
          inertiaLeft = Math.max(0, inertiaLeft - step);
          if (!inertiaLeft) stopMotion();
        }
        const follow = 1 - Math.exp(-FOLLOW_DAMPING * dt);
        current.yaw += (target.yaw - current.yaw) * follow;
        current.pitch += (target.pitch - current.pitch) * follow;
        if (Math.abs(target.yaw - current.yaw) < EPSILON && Math.abs(target.pitch - current.pitch) < EPSILON) {
          current.yaw = target.yaw; current.pitch = target.pitch;
        }
      }
      apply();
    },
    settle, reset,
    setBaseQuaternion(quaternion) {
      base.copy(quaternion).normalize();
      apply();
    },
    get limits() { return limits; },
    get offset() { return { yaw: clampAxis('yaw'), pitch: clampAxis('pitch') }; },
    get dragging() { return !!active?.dragged; },
    get settled() { return !active && !settling && inertiaLeft === 0 && offsetSize(current) < EPSILON && offsetSize(target) < EPSILON; },
    get wasDrag() { return dragOccurred; },
    consumeDrag() { const value = dragOccurred; dragOccurred = false; return value; },
    destroy() {
      reset(); destroyed = true;
      element.removeEventListener('pointerdown', down, true);
      doc.removeEventListener('pointermove', move, true);
      doc.removeEventListener('pointerup', up, true);
      doc.removeEventListener('pointercancel', cancelled, true);
      doc.removeEventListener('lostpointercapture', cancelled, true);
      element.removeEventListener('click', click, true);
      doc.removeEventListener('touchmove', touchMove, true);
      win.removeEventListener('blur', cancel);
    },
  };
}
