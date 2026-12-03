// A stage-based estimate of first-frame readiness. Each required GLB earns
// 20 points for its measured transfer, 6 for decoding/setup and 5 when its
// shader warm-up settles. With no Content-Length, wait for the load callback.
export function createSceneLoadProgress(element) {
  let shown = 0;
  const points = { model: 0, cabinet: 0, bubble: 0 };

  function display(percent) {
    if (!element || percent <= shown) return;
    shown = percent;
    element.style.setProperty('--crayon-fill', percent + '%');
    element.setAttribute('aria-valuenow', String(percent));
  }

  function update(part, value) {
    if (!element || value <= points[part]) return;
    points[part] = value;
    display(3 + Math.floor(points.model + points.cabinet + points.bubble));
  }

  return {
    rendererReady() { display(3); },
    transferred(part, { lengthComputable, loaded, total }) {
      if (lengthComputable && total > 0 && Number.isFinite(total) && Number.isFinite(loaded)) {
        update(part, 20 * Math.min(1, loaded / total));
      }
    },
    decoded(part) { update(part, 26); },
    settled(part) { update(part, 31); },
    presented() { display(100); element = null; },
    stop() { element = null; },
  };
}
