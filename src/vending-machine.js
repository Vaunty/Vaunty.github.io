import * as THREE from 'three';
import { batchStaticCabinet } from './static-cabinet.js';
import { batchVendingKeys } from './vending-key-batch.js';
import { createCabinetOrbit } from './cabinet-orbit.js';
import { prepareServedDrink } from './drink-pose.js';
import { DRINKS } from './drink-catalog.js';
import { applyColorMapAnisotropy } from './texture-quality.js';

export { DRINKS };

export const CABINET_POSE = Object.freeze({ yaw: -.40, pitch: .08, yawRange: .045, pitchRange: .025, damping: 3 });
const KEY_LABELS = {
  timeline: ['Timeline', 'Timeline'], projects: ['Projects', 'Projects'],
  research: ['Research', 'Research'], security: ['Security', 'Security'],
  experience: ['Roles', 'Leadership'], industry: ['Industry\nCV', 'Industry resume'],
  research_resume: ['Research\nCV', 'Research resume'], activity: ['Off duty', 'Off duty'],
};
const KEY_STYLES = {
  timeline: { color: '#ff852e', glow: 'rgba(255, 133, 46, 0.92)' },
  projects: { color: '#82ff42', glow: 'rgba(130, 255, 66, 0.88)' },
  research: { color: '#46f3ff', glow: 'rgba(70, 243, 255, 0.90)' },
  security: { color: '#34ffa2', glow: 'rgba(52, 255, 162, 0.88)' },
  experience: { color: '#ffb833', glow: 'rgba(255, 184, 51, 0.90)' },
  industry: { color: '#ff4f6a', glow: 'rgba(255, 79, 106, 0.94)' },
  research_resume: { color: '#e387ff', glow: 'rgba(227, 135, 255, 0.94)' },
  activity: { color: '#ffe84d', glow: 'rgba(255, 232, 77, 0.92)' },
};
const KEY_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';

function paintKeyLabelCanvas(ctx, width, height, text, style, { highlighted = false } = {}) {
  const color = style?.color || '#ffffff';
  const glow = style?.glow || 'rgba(255, 255, 255, 0.85)';
  ctx.clearRect(0, 0, width, height);
  if (highlighted) {
    const grad = ctx.createRadialGradient(width / 2, height / 2, width * 0.05, width / 2, height / 2, width * 0.52);
    grad.addColorStop(0, glow.replace(/[\d.]+\)\s*$/, '0.30)'));
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
  const lines = String(text || '').split('\n').filter(Boolean);
  if (!lines.length) return;
  // Wide keys (2026-12-14) are height-capped rather than width-limited: the
  // widest single word ("Research") fits at 0.54 of the face height, so every
  // single-line label starts there (within 1% of one shared size), and the
  // two-line CV labels sit a little tighter (line height 1.0) at 0.44.
  const twoLine = lines.length > 1, lineGap = twoLine ? 1.0 : 1.06;
  const maxW = width * 0.90, maxH = height * (twoLine ? 0.90 : 0.86);
  let size = Math.round(height * (twoLine ? 0.44 : 0.54));
  const minSize = Math.max(24, Math.round(height * 0.16));
  while (size > minSize) {
    ctx.font = `700 ${size}px ${KEY_FONT}`;
    const widest = Math.max(...lines.map(line => ctx.measureText(line).width));
    const totalH = lines.length * size * lineGap;
    if (widest <= maxW && totalH <= maxH) break;
    size -= 2;
  }
  ctx.font = `700 ${size}px ${KEY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const lineH = size * lineGap;
  // Leave the top-right status LED clear of the long first line on CV keys.
  const startY = height * (twoLine ? 0.56 : 0.5) - ((lines.length - 1) * lineH) / 2 + size * 0.03;
  const drawLines = stroke => lines.forEach((line, i) => {
    const y = startY + i * lineH;
    if (stroke) ctx.strokeText(line, width / 2, y);
    else ctx.fillText(line, width / 2, y);
  });

  // Layer 1: tight crisp dark edge stroke + subtle drop shadow so letter stems stay razor-sharp
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 2;
  ctx.strokeStyle = 'rgba(6, 10, 14, 0.92)';
  ctx.lineWidth = Math.max(3, size * 0.045);
  drawLines(true);
  ctx.restore();

  // Layer 2: restrained tight backlit halo (never smears letter counters!)
  ctx.save();
  ctx.shadowColor = glow;
  ctx.shadowBlur = highlighted ? 12 : 6;
  ctx.fillStyle = color;
  drawLines(false);
  ctx.restore();

  // Layer 3: razor-sharp solid glyph core + subtle crisp highlight
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.fillStyle = color;
  drawLines(false);
  ctx.globalAlpha = highlighted ? 0.38 : 0.24;
  ctx.fillStyle = '#ffffff';
  drawLines(false);
  ctx.restore();
}
export const VEND_DURATION = 1.95;
export function selectionMotion(time) {
  return {
    approach: smooth(time / .40) * (1 - smooth((time - 1.16) / .74)),
    reach: smooth((time - .46) / .32) * (1 - smooth((time - .91) / .23)),
    press: smooth((time - .78) / .055) * (1 - smooth((time - .855) / .045)),
    flight: smooth((time - 1.20) / .70),
  };
}

// CSS uses column-major matrix3d values. Map a real HTML rectangle onto the
// projected panel, retaining native focus, text wrapping and pointer hit areas.
export function panelHomography(points, width, height) {
  if (points.length !== 4 || !(width > 0 && height > 0) || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const [p0, p1, p2, p3] = points;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, sx = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, sy = p0.y - p1.y + p2.y - p3.y;
  let g = 0, h = 0;
  if (Math.abs(sx) + Math.abs(sy) > 1e-8) {
    const determinant = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(determinant) < 1e-10) return null;
    g = (sx * dy2 - dx2 * sy) / determinant;
    h = (dx1 * sy - sx * dy1) / determinant;
  }
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x;
  const d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y;
  return [a / width, d / width, 0, g / width, b / height, e / height, 0, h / height,
    0, 0, 1, 0, p0.x, p0.y, 0, 1];
}

function envelopeCorners(bounds) {
  const center = bounds.getCenter(new THREE.Vector3());
  const corners = [];
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    corners.push(new THREE.Vector3(x, y, z).sub(center));
  }
  return corners;
}

// Perspective containment is linear in the camera-plane translation at a
// fixed scale. Reserve the full restrained parallax envelope, then find the
// largest scale whose eight corners fit without clipping the cabinet's depth.
export function fitCabinetInView(bounds, rect, camera, distance) {
  const corners = envelopeCorners(bounds), points = [];
  for (const yaw of [-CABINET_POSE.yawRange, 0, CABINET_POSE.yawRange]) {
    for (const pitch of [-CABINET_POSE.pitchRange, 0, CABINET_POSE.pitchRange]) {
      const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(CABINET_POSE.pitch + pitch, CABINET_POSE.yaw + yaw, 0, 'YXZ'));
      points.push(...corners.map(point => point.clone().applyQuaternion(rotation)));
    }
  }
  const projection = camera.projectionMatrix.elements;
  const left = rect.x0 * 2 - 1 + projection[8], right = rect.x1 * 2 - 1 + projection[8];
  const top = 1 - rect.y0 * 2 + projection[9], bottom = 1 - rect.y1 * 2 + projection[9];
  function allowed(scale) {
    let x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity;
    for (const point of points) {
      const depth = distance - scale * point.z;
      if (depth <= camera.near) return null;
      x0 = Math.max(x0, left * depth / projection[0] - scale * point.x);
      x1 = Math.min(x1, right * depth / projection[0] - scale * point.x);
      y0 = Math.max(y0, bottom * depth / projection[5] - scale * point.y);
      y1 = Math.min(y1, top * depth / projection[5] - scale * point.y);
    }
    return x0 <= x1 && y0 <= y1 ? { x0, x1, y0, y1 } : null;
  }
  let low = 0, high = (distance - camera.near) / Math.max(...points.map(point => point.z));
  for (let step = 0; step < 36; step++) {
    const middle = (low + high) / 2;
    if (allowed(middle)) low = middle; else high = middle;
  }
  const scale = low * .995, space = allowed(scale);
  return { scale, anchor: new THREE.Vector3((space.x0 + space.x1) / 2,
    rect.alignY === 'top' ? space.y1 : (space.y0 + space.y1) / 2, -distance) };
}

function cabinetBounds(rig) {
  rig.updateWorldMatrix(true, true);
  const inverse = rig.matrixWorld.clone().invert(), bounds = new THREE.Box3();
  rig.traverseVisible(node => {
    if (!node.isMesh) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    bounds.union(node.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld)));
  });
  return bounds;
}

function contactShadow(bounds) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vUv; void main(){ vec2 p=(vUv-.5)*2.0; float r=dot(p,p); float a=.24*exp(-3.5*r)*(1.0-smoothstep(.6,1.0,r)); gl_FragColor=vec4(.12,.16,.13,a); }',
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  shadow.name = 'VendingContactShadow';
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(center.x, bounds.min.y - .018, center.z);
  shadow.scale.set(size.x * 1.25, size.z * 1.65, 1);
  shadow.renderOrder = -1;
  return shadow;
}

// The cabinet, buttons, tray and drink are Blender geometry. Real HTML buttons
// follow the projected screen, retaining keyboard access and readable labels.
export function createVendingMachine({ scene, camera, loader, stage, onReady, onProgress, onError = () => {}, deferPresentation = false, reduced = () => false, textureAnisotropy = 1 }) {
  const nodes = {};
  let rig, drink, drinkHome, selected, elapsed = 0, resolveSelection;
  let flightStart, flightRotation, flightScale, handedOff = false, finishing = false;
  let bounds, anchor, controlSize, orbit, visible = true, panelDepth;
  const buttonContacts = {}, keyFaces = [];
  const keyLabels = new Map();
  let keyBatch = null;
  let hoveredKey = null, focusedKey = null;
  let controlFocus = false;
  let stageWidth = 0, stageHeight = 0, controlTransform = '', keyWidthShare = 0;
  let projectionDirty = true;
  const projectedPanel = new THREE.Matrix4(), projectedCamera = new THREE.Matrix4(), projectedLens = new THREE.Matrix4();
  const panelFacing = new THREE.Vector3(), panelPosition = new THREE.Vector3(), toCamera = new THREE.Vector3();
  const projectedCorners = Array.from({ length: 4 }, () => new THREE.Vector3());
  const projectedQuad = Array.from({ length: 4 }, () => new THREE.Vector2());
  const cameraBasis = new THREE.Quaternion(), localPose = new THREE.Quaternion(), center = new THREE.Vector3();
  const presentationBase = new THREE.Quaternion(), presentationEuler = new THREE.Euler(0, 0, 0, 'YXZ'), centerOffset = new THREE.Vector3();
  const pointer = { x: 0, y: 0, active: false }, parallax = { yaw: 0, pitch: 0 };
  stage.addEventListener('pointermove', event => {
    pointer.active = event.pointerType === 'mouse';
    if (pointer.active) { pointer.x = event.clientX; pointer.y = event.clientY; }
  }, { passive: true });
  const leave = () => { pointer.active = false; };
  stage.addEventListener('pointerleave', leave);
  stage.ownerDocument.defaultView.addEventListener('blur', leave);
  const controls = document.querySelector('nav.tabs');
  const controlsHome = controls.parentElement;
  const originalLabel = controls.getAttribute('aria-label');
  let fallback = deferPresentation;
  const buttons = [...controls.querySelectorAll('.tab-btn')];
  const originalLabels = buttons.map(button => button.textContent);
  const status = document.createElement('p');
  status.className = 'vending-status';
  status.setAttribute('aria-live', 'polite');
  status.textContent = 'Pick a drink. Explore my work.';
  status.hidden = fallback;
  stage.appendChild(status);

  function create2dCanvas(width, height) {
    const doc = stage.ownerDocument;
    const ua = doc?.defaultView?.navigator?.userAgent || '';
    if (!doc || /jsdom/i.test(ua)) return null;
    const canvas = doc.createElement('canvas');
    canvas.width = width; canvas.height = height;
    try {
      const ctx = canvas.getContext('2d');
      return ctx ? { canvas, ctx } : null;
    } catch { return null; }
  }

  function refreshKeyHighlights() {
    for (const [key, entry] of keyLabels) {
      const highlighted = selected?.key === key || (!selected && (hoveredKey === key || focusedKey === key));
      if (entry.highlighted === highlighted) continue;
      entry.highlighted = highlighted;
      paintKeyLabelCanvas(entry.ctx, entry.canvas.width, entry.canvas.height, entry.text, entry.style, { highlighted });
      entry.texture.needsUpdate = true;
    }
  }

  function attachKeyLabels() {
    for (const button of buttons) {
      const key = button.dataset.tab;
      const node = nodes[`Selection_${key}`];
      if (!node || keyLabels.has(key)) continue;
      const capBox = node.isMesh && node.geometry
        ? (node.geometry.boundingBox || (node.geometry.computeBoundingBox(), node.geometry.boundingBox))
        : cabinetBounds(node);
      const capSize = capBox.getSize(new THREE.Vector3());
      const capCenter = capBox.getCenter(new THREE.Vector3());
      if (!(capSize.x > 0 && capSize.y > 0)) continue;
      const faceW = capSize.x * 0.92, faceH = capSize.y * 0.90;
      // Supersample the close-up; trilinear mipmaps stabilize the small home view.
      const cw = 1024, ch = Math.max(192, Math.round(cw * faceH / faceW));
      const surface = create2dCanvas(cw, ch);
      if (!surface) break;
      const short = KEY_LABELS[key]?.[0] || button.textContent.trim();
      const style = KEY_STYLES[key] || { color: '#ffffff', glow: 'rgba(255, 255, 255, 0.85)' };
      paintKeyLabelCanvas(surface.ctx, cw, ch, short, style, { highlighted: false });
      const texture = new THREE.CanvasTexture(surface.canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 16;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = true;
      const material = new THREE.MeshBasicMaterial({
        map: texture, transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(faceW, faceH), material);
      mesh.name = `SelectionLabel_${key}`;
      // Place just proud of the keycap front plane and behind the 1.5 mm status LED dot.
      const capMaxZ = node.isMesh && node.geometry?.boundingBox ? node.geometry.boundingBox.max.z : capBox.max.z - 0.0007;
      mesh.position.set(capCenter.x, capCenter.y, capMaxZ + 0.0008);
      mesh.renderOrder = 2;
      node.add(mesh);
      nodes[mesh.name] = mesh;
      keyLabels.set(key, { mesh, texture, canvas: surface.canvas, ctx: surface.ctx, text: short, style, highlighted: false });
    }
    if (keyLabels.size) {
      for (const button of buttons) {
        const key = button.dataset.tab;
        button.addEventListener('pointerenter', () => { hoveredKey = key; refreshKeyHighlights(); });
        button.addEventListener('pointerleave', () => { if (hoveredKey === key) { hoveredKey = null; refreshKeyHighlights(); } });
        button.addEventListener('focus', () => { focusedKey = key; refreshKeyHighlights(); });
        button.addEventListener('blur', () => { if (focusedKey === key) { focusedKey = null; refreshKeyHighlights(); } });
      }
    }
  }

  loader.load('assets/vending-machine.glb', gltf => {
    applyColorMapAnisotropy(gltf.scene, textureAnisotropy);
    scene.add(gltf.scene);
    gltf.scene.traverse(node => { nodes[node.name] = node; });
    rig = nodes.VendingMachine;
    nodes.ScreenPanel.geometry.computeBoundingBox();
    const panel = nodes.ScreenPanel, panelBox = panel.geometry.boundingBox;
    const panelSize = panelBox.getSize(new THREE.Vector3());
    const keyLayouts = [];
    panel.updateWorldMatrix(true, false);
    const panelInverse = panel.matrixWorld.clone().invert();
    for (const button of buttons) {
      const node = nodes[`Selection_${button.dataset.tab}`];
      if (!node) continue;
      const box = cabinetBounds(node), contact = box.getCenter(new THREE.Vector3());
      contact.z = box.max.z;
      buttonContacts[button.dataset.tab] = contact;
      keyFaces.push({ node, corners: [
        new THREE.Vector3(box.min.x, box.min.y, box.max.z), new THREE.Vector3(box.min.x, box.max.y, box.max.z),
        new THREE.Vector3(box.max.x, box.max.y, box.max.z), new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      ] });
      // Cache the actual key face in panel coordinates. A single perspective
      // transform can then carry either a tall bank or a compact two-column
      // bank without guessing cell counts or rerunning layout every frame.
      const toPanel = panelInverse.clone().multiply(node.matrixWorld);
      const face = new THREE.Box3().setFromPoints([
        new THREE.Vector3(box.min.x, box.min.y, box.max.z),
        new THREE.Vector3(box.min.x, box.max.y, box.max.z),
        new THREE.Vector3(box.max.x, box.min.y, box.max.z),
        new THREE.Vector3(box.max.x, box.max.y, box.max.z),
      ].map(point => point.applyMatrix4(toPanel)));
      const size = face.getSize(new THREE.Vector3()), center = face.getCenter(new THREE.Vector3());
      const layout = { x: center.x, y: center.y, width: size.x, height: size.y };
      keyLayouts.push(layout);
      button.style.setProperty('--key-left', `${(face.min.x - panelBox.min.x) / panelSize.x * 100}%`);
      button.style.setProperty('--key-top', `${(panelBox.max.y - face.max.y) / panelSize.y * 100}%`);
      button.style.setProperty('--key-width', `${size.x / panelSize.x * 100}%`);
      button.style.setProperty('--key-height', `${size.y / panelSize.y * 100}%`);
      // Shorten only the successful WebGL presentation. The original buttons,
      // their handlers and the full HTML fallback remain the same controls.
      const [short, full] = KEY_LABELS[button.dataset.tab] || [button.textContent, button.textContent];
      const label = document.createElement('span');
      label.className = 'vending-key-label'; label.textContent = short;
      button.replaceChildren(label);
      const description = `${full} (${DRINKS[button.dataset.tab]?.name || 'Explore this section'})`;
      button.setAttribute('aria-label', description); button.title = description;
    }
    const axisCount = (axis, size) => {
      const tolerance = Math.min(...keyLayouts.map(key => key[size])) * .2;
      const centers = keyLayouts.map(key => key[axis]).sort((a, b) => a - b);
      return centers.filter((value, index) => !index || value - centers[index - 1] > tolerance).length;
    };
    controls.dataset.columns = axisCount('x', 'width');
    controls.dataset.rows = axisCount('y', 'height');
    keyWidthShare = Math.min(...keyLayouts.map(key => key.width)) / panelSize.x;
    const firstKey = buttons[0].dataset.tab;
    panelDepth = nodes.ScreenPanel.worldToLocal(nodes[`Selection_${firstKey}`].localToWorld(buttonContacts[firstKey].clone())).z;
    drink = nodes.DispensedDrink;
    drinkHome = { p: drink.position.clone(), q: drink.quaternion.clone(), s: drink.scale.clone() };
    if (nodes.DrinkLibrary) nodes.DrinkLibrary.visible = false;
    drink.visible = false;
    batchStaticCabinet(rig, { excludeRoots: [nodes.ScreenPanel, nodes.DispenseFlap,
      nodes.DisplayGlass, drink, nodes.DrinkLibrary,
      ...Object.entries(nodes).filter(([name]) => name.startsWith('Selection_')).map(([, node]) => node)] });
    bounds = cabinetBounds(rig);
    bounds.getCenter(center);
    attachKeyLabels();
    keyBatch = batchVendingKeys(rig, buttons.map(button => ({
      key: button.dataset.tab,
      root: nodes[`Selection_${button.dataset.tab}`],
    })));
    nodes.VendingContactShadow = contactShadow(bounds);
    rig.add(nodes.VendingContactShadow);
    orbit = createCabinetOrbit({ object: rig, element: stage, reducedMotion: reduced,
      disabled: () => fallback || !visible || !!selected || controlFocus,
      hitTest(event) {
        const physicalLabel = controls.contains(event.target);
        if (!physicalLabel && event.target.closest?.('a, button, input, form, [data-ask-bar], #guideAnswer')) return false;
        if (physicalLabel) return true;
        const rect = stage.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
        const ray = new THREE.Raycaster(); ray.setFromCamera(pointer, camera);
        const meshes = []; rig.traverseVisible(node => { if (node.isMesh && node !== nodes.VendingContactShadow) meshes.push(node); });
        return ray.intersectObjects(meshes, false).length > 0;
      },
      onChange() { centerCabinet(); projectControls(); },
    });
    setFallback(fallback);
    onReady();
  }, onProgress, error => {
    status.textContent = 'Explore a section using the buttons below.';
    console.warn('[vending] keeping accessible navigation', error);
    onError(error);
  });

  function layout(rect, distance) {
    if (!rig || rect.x1 <= rect.x0 || rect.y1 <= rect.y0) return;
    const fitted = fitCabinetInView(bounds, rect, camera, distance);
    cameraBasis.copy(camera.quaternion);
    anchor = fitted.anchor.applyQuaternion(cameraBasis).add(camera.position);
    rig.scale.setScalar(fitted.scale);
    stageWidth = stage.clientWidth; stageHeight = stage.clientHeight;
    controlSize = null;
    controlTransform = '';
    projectionDirty = true;
    applyPresentation();
    projectControls();
  }
  let grounded = false;
  function layoutGrounded({ x = 1.35, z = 0, scale = .85, floor = 0 } = {}) {
    if (!rig) return;
    grounded = true;
    cameraBasis.identity();
    rig.scale.setScalar(scale);
    anchor = new THREE.Vector3(x, floor + (center.y - bounds.min.y) * scale, z);
    stageWidth = stage.clientWidth; stageHeight = stage.clientHeight;
    controlSize = null; controlTransform = ''; projectionDirty = true;
    applyPresentation(); projectControls();
  }
  function applyPresentation() {
    if (!anchor) return;
    localPose.setFromEuler(presentationEuler.set((grounded ? 0 : CABINET_POSE.pitch) + parallax.pitch, CABINET_POSE.yaw + parallax.yaw, 0, 'YXZ'));
    presentationBase.copy(cameraBasis).multiply(localPose);
    if (orbit) orbit.setBaseQuaternion(presentationBase); else rig.quaternion.copy(presentationBase);
    centerCabinet();
  }
  function centerCabinet() {
    if (!anchor) return;
    rig.position.copy(anchor).sub(centerOffset.copy(center).multiplyScalar(rig.scale.x).applyQuaternion(rig.quaternion));
    rig.updateMatrixWorld(true);
  }
  function updatePresentation(dt) {
    if (!rig || !anchor || !visible) return;
    orbit?.update(dt);
    let yaw = 0, pitch = 0;
    if (pointer.active && !selected && !controlFocus && !reduced() && orbit?.settled) {
      const rect = stage.getBoundingClientRect();
      if (rect.width && rect.height) {
        yaw = THREE.MathUtils.clamp((pointer.x - rect.left) / rect.width * 2 - 1, -1, 1) * CABINET_POSE.yawRange;
        pitch = -THREE.MathUtils.clamp((pointer.y - rect.top) / rect.height * 2 - 1, -1, 1) * CABINET_POSE.pitchRange;
      }
    }
    const easing = reduced() ? 1 : 1 - Math.exp(-Math.max(0, dt) * (selected ? 14 : CABINET_POSE.damping));
    if (Math.abs(yaw - parallax.yaw) + Math.abs(pitch - parallax.pitch) < 1e-8) return;
    parallax.yaw += (yaw - parallax.yaw) * easing;
    parallax.pitch += (pitch - parallax.pitch) * easing;
    applyPresentation();
  }
  function projectControls() {
    if (fallback || !rig || !visible || selected || !stageWidth || !stageHeight) return false;
    const panel = nodes.ScreenPanel;
    // Compare the actual transforms, including parent movement and lens shifts.
    // Input/layout flags alone miss programmatic camera changes and can leave
    // native labels detached from their physical keys. Still frames do no
    // corner projection, homography calculation or CSS serialization.
    panel.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    if (!projectionDirty && projectedPanel.equals(panel.matrixWorld) &&
        projectedCamera.equals(camera.matrixWorld) && projectedLens.equals(camera.projectionMatrix)) return false;
    const rememberProjection = () => {
      projectedPanel.copy(panel.matrixWorld); projectedCamera.copy(camera.matrixWorld); projectedLens.copy(camera.projectionMatrix);
      projectionDirty = false;
    };
    panelPosition.setFromMatrixPosition(panel.matrixWorld);
    toCamera.setFromMatrixPosition(camera.matrixWorld).sub(panelPosition).normalize();
    const facing = panelFacing.set(0, 0, 1).transformDirection(panel.matrixWorld).dot(toCamera) > .08;
    controls.style.visibility = facing ? '' : 'hidden';
    if (!facing) { rememberProjection(); return true; }
    const bb = panel.geometry.boundingBox;
    const w = stageWidth, h = stageHeight;
    projectedCorners[0].set(bb.min.x, bb.max.y, panelDepth);
    projectedCorners[1].set(bb.max.x, bb.max.y, panelDepth);
    projectedCorners[2].set(bb.max.x, bb.min.y, panelDepth);
    projectedCorners[3].set(bb.min.x, bb.min.y, panelDepth);
    const quad = projectedQuad;
    for (let i = 0; i < 4; i++) {
      const point = projectedCorners[i].applyMatrix4(panel.matrixWorld).project(camera);
      quad[i].set((point.x + 1) * w / 2, (1 - point.y) * h / 2);
    }
    if (!controlSize) {
      controlSize = { width: (quad[0].distanceTo(quad[1]) + quad[3].distanceTo(quad[2])) / 2,
        height: (quad[0].distanceTo(quad[3]) + quad[1].distanceTo(quad[2])) / 2 };
      Object.assign(controls.style, { left: '0px', top: '0px', width: `${controlSize.width}px`, height: `${controlSize.height}px`, transformOrigin: '0 0' });
      // Full-body stage: the labels fit their physical keys (eight-letter
      // words in the narrowest key) instead of clipping on a small cabinet.
      // They scale with the panel, so machine focus enlarges them legibly.
      if (grounded && keyWidthShare) controls.style.setProperty('--key-fit-font', `${Math.max(4, (controlSize.width * keyWidthShare - 4) / 4.7).toFixed(2)}px`);
      else controls.style.removeProperty('--key-fit-font');
    }
    const matrix = panelHomography(quad, controlSize.width, controlSize.height);
    if (!matrix || !matrix.every(Number.isFinite)) {
      controls.classList.remove('vending-projected');
      return false;
    }
    const transform = `matrix3d(${matrix.map(value => +value.toFixed(10)).join(',')})`;
    if (transform !== controlTransform) { controls.style.transform = transform; controlTransform = transform; }
    controls.classList.add('vending-projected');
    rememberProjection();
    return true;
  }

  function pick(clientX, clientY) {
    if (fallback || !rig || !visible || selected) return null;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const pointer = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    const ray = new THREE.Raycaster(); ray.setFromCamera(pointer, camera);
    const targets = new Map(buttons.map(button => [nodes[`Selection_${button.dataset.tab}`], button.dataset.tab]).filter(([node]) => node));
    const meshes = [];
    rig.traverseVisible(node => { if (node.isMesh && node !== nodes.VendingContactShadow) meshes.push(node); });
    // Test the actual visible cabinet, including static batches. Looking only
    // at Selection roots makes keys clickable through the back and side walls.
    for (const hit of ray.intersectObjects(meshes, false)) {
      const material = Array.isArray(hit.object.material) ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
      if (!material || material.visible === false || material.transparent || material.opacity < .98 || material.transmission > 0) continue;
      const batchedKey = keyBatch?.keyForHit(hit);
      let owner = batchedKey ? nodes[`Selection_${batchedKey}`] : hit.object;
      while (owner && !targets.has(owner)) owner = owner.parent;
      if (!owner) return null;
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(owner.matrixWorld);
      return normal.dot(ray.ray.direction) < -.01 ? targets.get(owner) : null;
    }
    return null;
  }

  function select(key, { reduced, getHandPose, reach, approach = () => {}, receive, preparation, choreography, onSecured, onMotion }) {
    if (!rig || !nodes[`Selection_${key}`] || resolveSelection) return null;
    selected = { key, getHandPose, reach, approach, receive, reduced, preparation, choreography, onSecured, onMotion, secured: false,
      preparationTime: preparation?.duration || 0, prepared: false, buttonPosition: nodes[`Selection_${key}`].position.clone() };
    orbit?.settle({ immediate: reduced });
    elapsed = 0;
    handedOff = false;
    flightStart = null;
    rig.attach(drink);
    drink.position.copy(drinkHome.p);
    drink.quaternion.copy(drinkHome.q);
    drink.scale.copy(drinkHome.s);
    drink.visible = reduced;
    const template = nodes[`Drink_${key}`];
    if (template) {
      drink.clear();
      const beverage = template.clone(true);
      beverage.position.set(0, 0, 0);
      beverage.visible = true;
      drink.add(beverage);
      // Open only this served clone; capped display stock stays untouched.
      prepareServedDrink(beverage);
    }
    controls.setAttribute('aria-busy', 'true');
    controls.style.opacity = '0';
    buttons.forEach(button => { button.disabled = true; button.classList.toggle('vending-selected', button.dataset.tab === key); });
    refreshKeyHighlights();
    const label = KEY_LABELS[key]?.[1] || buttons.find(button => button.dataset.tab === key)?.textContent || key;
    status.textContent = `${DRINKS[key].name} · ${label}`;
    return new Promise(resolve => {
      resolveSelection = resolve;
      if (reduced) settle();
    });
  }

  function finish() {
    if (!selected || finishing) return;
    finishing = true;
    const current = selected;
    const resolve = resolveSelection;
    try {
      nodes[`Selection_${current.key}`].position.copy(current.buttonPosition);
      keyBatch?.update(current.key);
      current.reach(0, null);
      current.approach(0, null);
      current.motion?.finish();
    } finally {
      status.textContent = 'Your drink is ready. Enjoy exploring!';
      controls.removeAttribute('aria-busy');
      controls.style.removeProperty('opacity');
      buttons.forEach(button => { button.disabled = false; button.classList.remove('vending-selected'); });
      selected = null;
      refreshKeyHighlights();
      projectionDirty = true;
      resolveSelection = null;
      finishing = false;
      resolve?.();
    }
  }

  function handoff() {
    if (!selected || handedOff) return;
    // Mark delivery before the callback so a reentrant completion cannot
    // replace the held drink twice.
    handedOff = true;
    drink.visible = true;
    try { selected.receive(drink, DRINKS[selected.key]); }
    finally { drink.visible = false; }
  }

  function settle() {
    if (!selected || finishing) return false;
    elapsed = VEND_DURATION;
    try { finishPreparation(); handoff(); }
    finally { finish(); }
    return true;
  }

  function finishPreparation(carryDt = 0) {
    if (!selected || selected.prepared) return;
    orbit?.settle({ immediate: true });
    parallax.yaw = parallax.pitch = 0;
    applyPresentation();
    selected.prepared = true;
    selected.preparation?.finish(carryDt);
    if (selected.choreography) {
      const target = contact(selected.key);
      selected.motion = selected.choreography(target.point, target.normal, drink.getWorldPosition(new THREE.Vector3()), drink, DRINKS[selected.key]);
    }
  }

  function contact(key) {
    const button = nodes[`Selection_${key}`];
    if (!button || !buttonContacts[key]) return null;
    button.updateWorldMatrix(true, false);
    return { key, point: button.localToWorld(buttonContacts[key].clone()),
      normal: new THREE.Vector3(0, 0, 1).transformDirection(button.matrixWorld) };
  }

  function update(dt) {
    updatePresentation(dt);
    if (!selected || selected.reduced) return;
    if (selected.preparationTime > 0) {
      const used = Math.min(dt, selected.preparationTime);
      selected.preparation.update(used);
      selected.preparationTime = Math.max(0, selected.preparationTime - used);
      dt -= used;
      if (selected.preparationTime > 1e-8) return;
      selected.preparationTime = 0;
      finishPreparation(dt);
    }
    finishPreparation();
    if (!selected) return;
    elapsed += dt;
    const button = nodes[`Selection_${selected.key}`];
    const targetBeforePress = contact(selected.key);
    const motion = selected.motion ? selected.motion.update(elapsed, targetBeforePress.point, targetBeforePress.normal) : selectionMotion(elapsed);
    // A key moves axially by a small physical distance; its shape never squashes.
    button.position.copy(selected.buttonPosition); button.position.z -= .012 * motion.press;
    keyBatch?.update(selected.key);
    if (!selected.motion) {
      const target = contact(selected.key);
      selected.approach(motion.approach, target.point, target.normal);
      selected.reach(motion.reach, target.point, target.normal);
    }
    selected.onMotion?.(motion, targetBeforePress);
    if ((selected.motion ? motion.dispense : elapsed >= 1.20) && !flightStart) {
      drink.visible = true;
      scene.attach(drink);
      flightStart = drink.position.clone();
      flightRotation = drink.quaternion.clone();
      flightScale = drink.scale.clone();
      status.textContent = 'One fresh idea, coming right up…';
    }
    if (flightStart && !handedOff) {
      const t = motion.flight;
      if (t > 0) {
        const end = selected.getHandPose(drink, DRINKS[selected.key]);
        drink.position.lerpVectors(flightStart, end.p, t);
        drink.position.y += Math.sin(t * Math.PI) * .16;
        drink.quaternion.slerpQuaternions(flightRotation, end.q, t);
        drink.scale.lerpVectors(flightScale, end.s, t);
        if (t >= 1) handoff();
      }
    }
    if (!selected) return;
    // Once the drink is out of the tray the page may open its section while
    // the choreography finishes (a short presentation turn); notify once.
    if (motion.secured && handedOff && !selected.secured) {
      selected.secured = true;
      selected.onSecured?.();
      if (!selected) return;
    }
    if (selected.motion ? motion.finished : elapsed >= VEND_DURATION) finish();
  }

  function setFallback(value) {
    fallback = value;
    const active = stage.ownerDocument.activeElement;
    const focused = controls.contains(active) ? active
      : !fallback && rig && active === controlsHome.querySelector('summary') ? buttons[0] : null;
    if (fallback) {
      if (focused && controlsHome.tagName === 'DETAILS') controlsHome.open = true;
      controlsHome.appendChild(controls);
      controls.classList.remove('vending-controls', 'vending-projected', 'vending-has-3d-labels'); controls.removeAttribute('style');
      controls.setAttribute('aria-label', originalLabel || 'Portfolio sections');
      buttons.forEach((button, index) => { button.textContent = originalLabels[index]; });
      stage.classList.remove('vending-ready'); status.hidden = true;
    } else if (rig) {
      stage.appendChild(controls); controls.classList.add('vending-controls');
      if (controlsHome.tagName === 'DETAILS') controlsHome.open = false;
      controls.classList.toggle('vending-has-3d-labels', keyLabels.size > 0);
      controls.setAttribute('aria-label', 'Vending machine selections');
      buttons.forEach(button => {
        const label = document.createElement('span'); label.className = 'vending-key-label';
        label.textContent = KEY_LABELS[button.dataset.tab]?.[0] || button.textContent;
        button.replaceChildren(label);
      });
      stage.classList.add('vending-ready'); controlSize = null; controlTransform = ''; projectionDirty = true;
      status.hidden = !visible; projectControls();
    }
    controls.hidden = !visible;
    if (focused && stage.ownerDocument.activeElement !== focused) focused.focus({ preventScroll: true });
    return focused;
  }

  // The eight world corners of the cabinet's visible bounds for a grounded
  // placement (layoutGrounded's anchor and resting yaw), without moving it:
  // the page fits its camera to the real cabinet before laying it out.
  function groundedCorners({ x = 1.35, z = 0, scale = .85, floor = 0 } = {}) {
    if (!rig) return [];
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, CABINET_POSE.yaw, 0, 'YXZ'));
    const base = new THREE.Vector3(x, floor + (center.y - bounds.min.y) * scale, z);
    return envelopeCorners(bounds).map(point => point.multiplyScalar(scale).applyQuaternion(rotation).add(base));
  }
  return { nodes, layout, layoutGrounded, groundedCorners, select, update, settle, projectControls, pick, setFallback,
    controlCorners(points = []) {
      let index = 0;
      for (const { node, corners } of keyFaces) {
        node.updateWorldMatrix(true, false);
        for (const corner of corners) {
          points[index] ??= new THREE.Vector3();
          points[index].copy(corner).applyMatrix4(node.matrixWorld);
          index++;
        }
      }
      points.length = index;
      return points;
    },
    setControlFocus(active) {
      if (active && !controlFocus) { pointer.active = false; orbit?.settle({ immediate: reduced() }); }
      controlFocus = active;
    },
    contact, contacts: () => Object.keys(buttonContacts).map(contact),
    get orbit() { return orbit; },
    resetOrientation() { pointer.active = false; parallax.yaw = parallax.pitch = 0; projectionDirty = true; orbit?.reset(); applyPresentation(); projectControls(); },
    consumeDrag: () => orbit?.consumeDrag() || false,
    setVisible(show) {
      if (visible !== show) projectionDirty = true;
      const hiding = !show && visible;
      visible = show;
      if (hiding) { parallax.yaw = parallax.pitch = 0; applyPresentation(); }
      if (!show) pointer.active = false;
      if (rig) rig.visible = show;
      controls.hidden = !show; status.hidden = fallback || !show;
      if (show && !selected) status.textContent = 'Pick a drink. Explore my work.';
    },
    get ready() { return !!rig; }, get busy() { return !!selected; }, get progress() { return Math.min(1, elapsed / VEND_DURATION); },
    get preparing() { return !!selected && !selected.prepared; },
    get stanceAmount() { return selected ? selectionMotion(elapsed).approach : 0; } };
}

const smooth = t => THREE.MathUtils.clamp(THREE.MathUtils.smootherstep(t, 0, 1), 0, 1);
