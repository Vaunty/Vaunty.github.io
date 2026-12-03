import * as THREE from 'three';

const _proj = new THREE.Vector3();

// Fit the real key faces, not enlarged HTML hitboxes. Recover their unzoomed
// projection so repeated focus frames never compound the previous lens zoom.
export function frameMachineControls(points, camera, width, height, frame, bottomInset = 58) {
  if (!points.length || width <= 0 || height <= 0) return null;
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  const shiftX = camera.projectionMatrix.elements[8];
  const shiftY = camera.projectionMatrix.elements[9];
  const invZoom = 1 / camera.zoom;
  for (let i = 0; i < points.length; i++) {
    _proj.copy(points[i]).project(camera);
    const x = (_proj.x + shiftX) * invZoom;
    const y = (_proj.y + shiftY) * invZoom;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < bottom) bottom = y;
    if (y > top) top = y;
  }
  const spanX = right - left, spanY = top - bottom;
  if (!Number.isFinite(spanX) || !Number.isFinite(spanY) || spanX <= 0 || spanY <= 0) return null;
  const targetWidth = Math.min(width - 32, 260), targetHeight = Math.min(height - bottomInset - 16, 380);
  const zoom = Math.max(1, Math.min(8, 2 * targetWidth / width / spanX, 2 * targetHeight / height / spanY));
  const result = frame ?? { zoom: 1, shift: new THREE.Vector2() };
  result.zoom = zoom;
  result.shift.set((left + right) * zoom / 2, (bottom + top) * zoom / 2 - bottomInset / height);
  return result;
}
