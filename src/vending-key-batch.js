import * as THREE from 'three';

const layout = geometry => Object.entries(geometry.attributes)
  .map(([name, attribute]) => `${name}:${attribute.itemSize}:${attribute.normalized}`)
  .sort().join('|');

function sameAttribute(a, b) {
  if (!a || !b || a.itemSize !== b.itemSize || a.normalized !== b.normalized || a.array.length !== b.array.length) return false;
  for (let index = 0; index < a.array.length; index++) if (a.array[index] !== b.array[index]) return false;
  return true;
}

function sameGeometry(a, b) {
  if (!a || !b || layout(a) !== layout(b) || !sameAttribute(a.index, b.index)) return false;
  return Object.keys(a.attributes).every(name => sameAttribute(a.attributes[name], b.attributes[name]));
}

function sameSurface(a, b, tolerance = 1e-6) {
  if (!a || !b || layout(a) !== layout(b) || !a.index || !b.index || a.index.count !== b.index.count) return false;
  for (const name of Object.keys(a.attributes)) {
    const left = a.attributes[name], right = b.attributes[name];
    if (!right || left.itemSize !== right.itemSize || left.normalized !== right.normalized || left.array.length !== right.array.length) return false;
    for (let index = 0; index < left.array.length; index++) if (Math.abs(left.array[index] - right.array[index]) > tolerance) return false;
  }
  const triangles = geometry => {
    const values = geometry.index.array, result = [];
    for (let index = 0; index < values.length; index += 3) {
      const triangle = [values[index], values[index + 1], values[index + 2]];
      const first = triangle.indexOf(Math.min(...triangle));
      result.push(`${triangle[first]},${triangle[(first + 1) % 3]},${triangle[(first + 2) % 3]}`);
    }
    return result.sort().join('|');
  };
  return triangles(a) === triangles(b);
}

/**
 * Keep the eight independently moving key roots for picking/choreography, but
 * draw their identical caps and equivalent LED surfaces in two instanced calls.
 * Labels stay separate because each owns a different
 * canvas texture. The original cap/LED nodes remain available for authored
 * bounds and are restored if the batch is disposed.
 */
export function batchVendingKeys(rig, entries) {
  const parts = entries.map(({ key, root }) => ({
    key, root,
    cap: root?.children.find(node => node.isMesh && node.material?.name === 'KeyCap'),
    led: root?.children.find(node => node.isMesh && node.material?.name === 'ReadyLED'),
  }));
  if (!rig || parts.length < 2 || parts.some(part => !part.cap || !part.led)) return null;
  const capSource = parts[0].cap, ledSource = parts[0].led;
  if (parts.some(part => part.cap.material !== capSource.material || !sameGeometry(part.cap.geometry, capSource.geometry) ||
      part.led.material !== ledSource.material || !sameSurface(part.led.geometry, ledSource.geometry))) return null;

  const caps = new THREE.InstancedMesh(capSource.geometry, capSource.material, parts.length);
  caps.name = 'VendingKeyCaps';
  caps.castShadow = capSource.castShadow; caps.receiveShadow = capSource.receiveShadow;
  caps.renderOrder = capSource.renderOrder; caps.layers.mask = capSource.layers.mask;
  caps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const leds = new THREE.InstancedMesh(ledSource.geometry, ledSource.material, parts.length);
  leds.name = 'VendingKeyLEDs';
  leds.castShadow = ledSource.castShadow; leds.receiveShadow = ledSource.receiveShadow;
  leds.renderOrder = ledSource.renderOrder; leds.layers.mask = ledSource.layers.mask;
  leds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const inverseRig = new THREE.Matrix4(), local = new THREE.Matrix4();
  const capKeys = [], ledKeys = [];
  const capIndex = new Map(), ledIndex = new Map();
  const partsByKey = new Map(parts.map(part => [part.key, part]));
  const relativeMatrix = (node, target) => {
    rig.updateWorldMatrix(true, false);
    node.updateWorldMatrix(true, false);
    inverseRig.copy(rig.matrixWorld).invert();
    return target.multiplyMatrices(inverseRig, node.matrixWorld);
  };
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    caps.setMatrixAt(index, relativeMatrix(part.cap, local));
    capIndex.set(part.key, index); capKeys[index] = part.key;
    leds.setMatrixAt(index, relativeMatrix(part.led, local));
    ledIndex.set(part.key, index); ledKeys[index] = part.key;
  }
  caps.instanceMatrix.needsUpdate = true;
  leds.instanceMatrix.needsUpdate = true;
  caps.computeBoundingBox(); caps.computeBoundingSphere();
  leds.computeBoundingBox(); leds.computeBoundingSphere();
  rig.add(caps, leds);
  for (const part of parts) { part.cap.visible = false; part.led.visible = false; }

  let disposed = false;
  return {
    caps, leds,
    update(key) {
      if (disposed) return;
      const part = partsByKey.get(key);
      if (!part) return;
      caps.setMatrixAt(capIndex.get(key), relativeMatrix(part.cap, local));
      caps.instanceMatrix.needsUpdate = true;
      leds.setMatrixAt(ledIndex.get(key), relativeMatrix(part.led, local));
      leds.instanceMatrix.needsUpdate = true;
    },
    keyForHit(hit) {
      if (hit?.object === caps && Number.isInteger(hit.instanceId)) return capKeys[hit.instanceId] || null;
      if (hit?.object === leds && Number.isInteger(hit.instanceId)) return ledKeys[hit.instanceId] || null;
      return null;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      caps.removeFromParent(); leds.removeFromParent();
      // Both instanced meshes share authored geometry and material resources.
      for (const part of parts) { part.cap.visible = true; part.led.visible = true; }
    },
  };
}
