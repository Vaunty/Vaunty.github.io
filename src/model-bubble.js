// Dimensions of the Blender-authored mobile-bubble.glb, in its own coordinates.
// Move the straight middle spans; preserve the rounded corners, bevel and tail.
export const BUBBLE_SHAPE = { width: 3.6, height: 1.35, centerY: .15, tail: .255, faceWidth: 3.416, frameInset: .184 };
const originals = new WeakMap();
const dimensions = new WeakMap();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
// CSS pixels in screen space, shared by the beveled shell and its readable face.
const drift = { x: 1, y: -3 };

// Quarter turns around the face center keep the shell front-facing. In the
// shell's authored coordinates the tangent points right and the tail down.
const sides = {
  bottom: { cos: 1, sin: 0 }, right: { cos: 0, sin: 1 },
  top: { cos: -1, sin: 0 }, left: { cos: 0, sin: -1 },
};

// Both inputs use the same viewport CSS pixels as placeBubbleFace. Pick the
// nearest edge, with a small dead band when a moving head crosses a diagonal.
// Keep the target in face fractions until the measured mesh size is known.
export function aimBubbleTail(rect, head, previousSide) {
  if (!rect || !head || !(rect.width > 0 && rect.height > 0)) return null;
  const x = head.x - rect.left - rect.width / 2, y = head.y - rect.top - rect.height / 2;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const gaps = { bottom: y - rect.height / 2, right: x - rect.width / 2,
    top: -y - rect.height / 2, left: -x - rect.width / 2 };
  let side = 'bottom';
  for (const candidate in gaps) if (gaps[candidate] > gaps[side]) side = candidate;
  if (Object.hasOwn(gaps, previousSide) && gaps[side] - gaps[previousSide] < 8) side = previousSide;
  const { cos, sin } = sides[side];
  return {
    side,
    tangent: cos * x / rect.width - sin * y / rect.height,
    outward: sin * x / rect.width + cos * y / rect.height,
  };
}

// The model is a child of the camera. Place its planar face at a fixed depth
// and invert the perspective projection for the CSS rectangle on that plane.
export function placeBubbleFace(rig, bounds, camera, viewportWidth, viewportHeight, rect, sx, sy, lift = 0) {
  const projection = camera.projectionMatrix.elements;
  const depth = 3;
  const unitX = 2 * depth / (viewportWidth * projection[0]);
  const unitY = 2 * depth / (viewportHeight * projection[5]);
  const x = (rect.left + drift.x * lift + (projection[8] - 1) * viewportWidth / 2) * unitX;
  const y = ((1 + projection[9]) * viewportHeight / 2 - rect.top - drift.y * lift) * unitY;
  const { min, max } = bounds;
  const base = rect.width * unitX / (max.x - min.x);
  rig.scale.set(base * sx, rect.height * unitY * sy / (max.y - min.y), base);
  rig.position.set(x - min.x * rig.scale.x, y - max.y * rig.scale.y, -depth - max.z * base);
}

// Sample a paused translation with the scene clock. The selectable text and
// native controls then travel with the shell, without rewriting layout styles.
export function createBubbleTextDrift() {
  let target, effect, previousAmount;
  function clear() {
    effect?.cancel();
    target = effect = null;
    previousAmount = undefined;
  }
  return {
    clear,
    apply(host, amount) {
      if (host !== target) {
        clear();
        target = host;
        if (host?.animate && 'translate' in host.style) {
          effect = host.animate([{ translate: '0px 0px' }, { translate: drift.x + 'px ' + drift.y + 'px' }],
            { duration: 1000, fill: 'both' });
          effect.pause();
        }
      }
      if (!effect) return 0;
      if (previousAmount !== amount) {
        effect.currentTime = amount * 1000;
        previousAmount = amount;
      }
      return amount;
    },
  };
}

// One animation clock drives both surfaces before the scene renders. A
// resize uses its last presented height so interrupted answers can retarget.
export function createBubbleMotion() {
  const duration = .23;
  const period = 5.8;
  let breathTime = 0;
  let previous, width = 1, height = 1, startWidth = 1, startHeight = 1, elapsed = duration;
  return {
    retarget(rect, animate) {
      if (!animate) {
        width = rect.width;
        height = rect.height;
        elapsed = duration;
      } else {
        const staysInPlace = previous?.width === rect.width && previous.left === rect.left;
        startWidth = staysInPlace ? Math.min(width, rect.width * .976) : rect.width * .976;
        startHeight = staysInPlace ? height : rect.height * .95;
        width = startWidth;
        height = startHeight;
        elapsed = 0;
      }
      previous = rect;
    },
    step(dt, reduced, held = false) {
      if (reduced) breathTime = 0;
      else if (!held && previous) breathTime = (breathTime + dt) % period;
      if (elapsed === duration) return;
      elapsed = reduced ? duration : Math.min(duration, elapsed + dt);
      const ease = 1 - (1 - elapsed / duration) ** 3;
      width = elapsed === duration ? previous.width : startWidth + (previous.width - startWidth) * ease;
      height = elapsed === duration ? previous.height : startHeight + (previous.height - startHeight) * ease;
    },
    get sx() { return previous ? width / previous.width : 1; },
    get sy() { return previous ? height / previous.height : 1; },
    get lift() { return .5 - .5 * Math.cos(breathTime * (2 * Math.PI / period)); },
  };
}

export function cloneModelBubble(source) {
  const rig = source.clone(true);
  rig.position.set(0, 0, 0); rig.quaternion.identity(); rig.scale.setScalar(1); rig.visible = true;
  rig.traverse(node => {
    if (!node.isMesh) return;
    const source = originals.get(node.geometry);
    node.geometry = node.geometry.clone();
    if (source) for (const name of ['position', 'normal', 'uv']) {
      if (!source[name]) continue;
      const attribute = node.geometry.attributes[name];
      attribute.array.set(source[name]);
      attribute.needsUpdate = true;
    }
    node.geometry.computeBoundingBox(); node.geometry.computeBoundingSphere();
    node.frustumCulled = false;
  });
  return rig;
}

// The authored tail: its tip x, and the region holding every tail vertex of
// the frame and inset (bevels included). Nothing else of the outline lies
// there: the straight bottom edges have vertices only at their ends.
export const BUBBLE_TAIL_SHAPE = { tip: .97, baseLeft: .68, baseRight: 1.08, region: { x0: .45, x1: 1.3, y: -.40 } };
// Where a tail tip may sit for a given width, keeping its whole base on the
// straight bottom edge, clear of the rounded corners and their bevels.
export function bubbleTailRange(width = BUBBLE_SHAPE.width) {
  const half = Math.max(2, width) / 2 - .2 - .06, t = BUBBLE_TAIL_SHAPE;
  return { min: -half + (t.tip - t.baseLeft), max: half - (t.baseRight - t.tip) };
}

const mouth = (BUBBLE_TAIL_SHAPE.baseLeft + BUBBLE_TAIL_SHAPE.baseRight) / 2;
const bottom = BUBBLE_SHAPE.centerY - BUBBLE_SHAPE.height / 2;
const naturalSlope = (BUBBLE_TAIL_SHAPE.tip - mouth) / BUBBLE_SHAPE.tail;

function originalMesh(node) {
  const geometry = node.geometry;
  if (originals.has(geometry)) return originals.get(geometry);
  const { position, normal, uv } = geometry.attributes;
  const source = { position: position.array.slice(), normal: normal?.array.slice(), uv: uv?.array.slice(), tail: [], ranges: [] };
  if (node.name !== 'MobileBubbleFace') {
    const { x0, x1, y } = BUBBLE_TAIL_SHAPE.region;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      if (x <= x0 || x >= x1 || position.getY(i) >= y) continue;
      const run = source.ranges.at(-1), start = i * 3;
      if (run && run.start + run.count === start) run.count += 3;
      else source.ranges.push({ start, count: 3 });
      source.tail.push(i);
    }
  }
  originals.set(geometry, source);
  return source;
}

function tailPose(width, height, aim) {
  if (!aim || !Object.hasOwn(sides, aim.side)) {
    const range = bubbleTailRange(width), halfChange = (width - BUBBLE_SHAPE.width) / 2;
    const tip = BUBBLE_TAIL_SHAPE.tip + halfChange;
    const shift = Number.isFinite(aim) ? Math.round((clamp(aim, range.min, range.max) - tip) * 1e4) / 1e4 : 0;
    return { side: 'bottom', anchor: mouth + halfChange + shift, squeeze: 1, shear: 0 };
  }
  const alongX = sides[aim.side].cos !== 0;
  const span = alongX ? width : height, across = alongX ? height : width;
  const target = aim.tangent * (span - BUBBLE_SHAPE.frameInset);
  const gap = aim.outward * (across - BUBBLE_SHAPE.frameInset) - across / 2;
  // Leave both moulded corners intact. On a particularly shallow card only
  // the tail mouth gets narrower so its bevel fits the remaining straight edge.
  const room = span / 2 - .25, squeeze = Math.min(1, room / .25);
  const travel = Math.max(0, room - .29);
  const anchor = clamp(Math.round(target * .78 * 64) / 64, -travel, travel);
  const slope = (target - anchor) / Math.max(.1, gap);
  const shear = clamp(Math.round((slope - naturalSlope * squeeze) * 32) / 32, -1.35 * squeeze, 1.35 * squeeze);
  return { side: aim.side, anchor, squeeze, shear };
}

function markChanged(attribute, ranges) {
  if (!ranges) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, attribute.array.length);
  } else if (!attribute.updateRanges.length) {
    // A queued full upload or the same tail spans already cover this change.
    for (const { start, count } of ranges) attribute.addUpdateRange(start, count);
  }
  attribute.needsUpdate = true;
}

function resizeBody(node, width, height, side) {
  const { geometry } = node, source = originalMesh(node);
  const { position, normal, uv } = geometry.attributes, { cos, sin } = sides[side];
  const dx = ((cos ? width : height) - BUBBLE_SHAPE.width) / 2;
  const dy = ((cos ? height : width) - BUBBLE_SHAPE.height) / 2;
  for (let i = 0; i < position.count; i++) {
    const k = i * 3, x = source.position[k];
    const y = source.position[k + 1] - BUBBLE_SHAPE.centerY;
    const px = x + (x < 0 ? -dx : dx), py = y + (y < 0 ? -dy : dy);
    position.setXYZ(i, cos * px - sin * py, sin * px + cos * py + BUBBLE_SHAPE.centerY, source.position[k + 2]);
    if (normal) {
      const nx = source.normal[k], ny = source.normal[k + 1];
      normal.setXYZ(i, cos * nx - sin * ny, sin * nx + cos * ny, source.normal[k + 2]);
    }
  }
  if (node.name === 'MobileBubbleFace' && uv) {
    // A planar projection keeps every text triangle upright after resizing.
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, (position.getX(i) - min.x) / (max.x - min.x), (max.y - position.getY(i)) / (max.y - min.y));
    }
    uv.needsUpdate = true;
  }
}

function positionTail(node, width, height, pose, updateNormals) {
  const { position, normal } = node.geometry.attributes, source = originalMesh(node);
  const { cos, sin } = sides[pose.side];
  const dy = ((cos ? height : width) - BUBBLE_SHAPE.height) / 2;
  for (const i of source.tail) {
    const k = i * 3, y = source.position[k + 1];
    const px = pose.anchor + (source.position[k] - mouth) * pose.squeeze + (bottom - y) * pose.shear;
    const py = y - BUBBLE_SHAPE.centerY - dy;
    position.setXYZ(i, cos * px - sin * py, sin * px + cos * py + BUBBLE_SHAPE.centerY, source.position[k + 2]);
    if (normal && updateNormals) {
      // Apply the inverse transpose of the tail deformation to preserve the
      // authored weighted highlights, including the depth-facing bevels.
      const nx = source.normal[k] / pose.squeeze, ny = source.normal[k + 1] + pose.shear * nx;
      const nz = source.normal[k + 2], length = Math.hypot(nx, ny, nz);
      normal.setXYZ(i, (cos * nx - sin * ny) / length, (sin * nx + cos * ny) / length, nz / length);
    }
  }
}

// A numeric fourth argument preserves the original bottom-edge tip control.
// Passing an aim from aimBubbleTail drives both the edge and the pointing angle.
export function resizeModelBubble(rig, width, height, aim = null) {
  width = Math.max(2, width); height = Math.max(.65, height);
  const pose = tailPose(width, height, aim), previous = dimensions.get(rig);
  const resized = previous?.width !== width || previous.height !== height;
  const reoriented = resized || previous.side !== pose.side;
  const updateNormals = reoriented || previous.shear !== pose.shear || previous.squeeze !== pose.squeeze;
  if (!updateNormals && previous.anchor === pose.anchor) return;
  rig.traverse(node => {
    if (!node.isMesh) return;
    const face = node.name === 'MobileBubbleFace';
    if (face && !resized) return;
    if (reoriented) resizeBody(node, width, height, face ? 'bottom' : pose.side);
    if (!face) positionTail(node, width, height, pose, updateNormals);
    const geometry = node.geometry, ranges = reoriented ? null : originalMesh(node).ranges;
    markChanged(geometry.attributes.position, ranges);
    if (geometry.attributes.normal && updateNormals) markChanged(geometry.attributes.normal, ranges);
    if (reoriented) {
      // The tip stays within the tangential span and keeps its depth. The
      // same box and its enclosing sphere cover every angle on this edge.
      if (!face || !geometry.attributes.uv) geometry.computeBoundingBox();
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      geometry.boundingBox.getBoundingSphere(geometry.boundingSphere);
    }
  });
  dimensions.set(rig, { width, height, ...pose });
}

