import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const batchesByRig = new WeakMap();
const channels = ['getX', 'getY', 'getZ', 'getW'];
const protectedName = /^(?:ScreenPanel|Selection_.*|DispenseFlap|DisplayGlass|DispensedDrink|DrinkLibrary)$/;

function staticMesh(mesh) {
  const geometry = mesh.geometry, material = mesh.material;
  if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.isBatchedMesh || mesh.count !== 1 || mesh.children.length) return false;
  if (!geometry?.isBufferGeometry || !geometry.attributes.position || geometry.attributes.position.itemSize !== 3) return false;
  if (Object.keys(geometry.morphAttributes).length || mesh.morphTargetInfluences || mesh.customDepthMaterial || mesh.customDistanceMaterial) return false;
  if (Array.isArray(material) || !material?.visible || material.transparent || material.opacity < 1 || material.transmission > 0) return false;
  if (material.isShaderMaterial || material.isRawShaderMaterial || material.isNodeMaterial || !material.depthWrite || !material.depthTest) return false;
  if (material.blending !== THREE.NormalBlending || material.displacementMap || (material.normalMap && material.normalMapType === THREE.ObjectSpaceNormalMap)) return false;
  if (material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return false;
  for (const hook of ['onBeforeRender', 'onAfterRender', 'onBeforeShadow', 'onAfterShadow']) {
    if (mesh[hook] !== THREE.Object3D.prototype[hook]) return false;
  }
  const count = geometry.index?.count ?? geometry.attributes.position.count;
  if (geometry.index && (geometry.index.isInterleavedBufferAttribute || geometry.index.normalized || geometry.index.itemSize !== 1)) return false;
  if (count % 3 || geometry.drawRange.start !== 0 || geometry.drawRange.count < count) return false;
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (/^skin(?:Index|Weight)$/.test(name) || attribute.isInstancedBufferAttribute || attribute.isInstancedInterleavedBufferAttribute) return false;
    if (attribute.itemSize < 1 || attribute.itemSize > 4 || attribute.count !== geometry.attributes.position.count || attribute.gpuType === THREE.IntType) return false;
  }
  return true;
}

function bakeGeometry(mesh, matrix) {
  const source = mesh.geometry, geometry = new THREE.BufferGeometry();
  // BufferAttribute getters decode normalized integers (and FP16). Baking a
  // transform directly into a quantized attribute would clamp its positions
  // and normals; all batch attributes therefore use independent float buffers.
  for (const [name, attribute] of Object.entries(source.attributes)) {
    let values;
    if (!attribute.isInterleavedBufferAttribute && !attribute.normalized && attribute.array instanceof Float32Array) {
      values = attribute.array.slice();
    } else {
      values = new Float32Array(attribute.count * attribute.itemSize);
      for (let i = 0; i < attribute.count; i++) for (let c = 0; c < attribute.itemSize; c++) {
        values[i * attribute.itemSize + c] = attribute[channels[c]](i);
      }
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize));
  }
  const count = source.index?.count ?? source.attributes.position.count;
  const indices = source.index ? source.index.array.slice() : new (source.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(count);
  if (!source.index) for (let i = 0; i < count; i++) indices[i] = i;
  const mirrored = matrix.determinant() < 0;
  if (mirrored) for (let i = 0; i < count; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.applyMatrix4(matrix);
  const tangent = geometry.attributes.tangent;
  if (mirrored && tangent?.itemSize === 4) for (let i = 0; i < tangent.count; i++) tangent.setW(i, -tangent.getW(i));
  return geometry;
}

/** Batch only immutable cabinet surfaces; original lookup/animation nodes stay.
 * excludeRoots accepts Object3Ds or exact names and excludes entire subtrees.
 * Call after dynamic parents are identified and before recording visible bounds.
 */
export function batchStaticCabinet(rig, { excludeRoots = [] } = {}) {
  if (batchesByRig.has(rig)) return batchesByRig.get(rig);
  const excludedObjects = new Set(excludeRoots.filter(root => root?.isObject3D));
  const excludedNames = new Set(excludeRoots.filter(root => typeof root === 'string'));
  rig.updateWorldMatrix(true, true);
  const inverseRig = rig.matrixWorld.clone().invert(), groups = new Map();
  let skippedMeshCount = 0;
  const walk = node => {
    if (!node.visible || excludedObjects.has(node) || excludedNames.has(node.name) || protectedName.test(node.name)) return;
    // Group-level ordering and custom render work cannot be reproduced by
    // moving its descendants into a shared batch directly under the rig.
    if (node !== rig && node.isGroup && node.renderOrder !== 0) return;
    if (node.isMesh) {
      if (staticMesh(node)) {
        const matrix = inverseRig.clone().multiply(node.matrixWorld);
        const determinant = matrix.determinant();
        if (Number.isFinite(determinant) && Math.abs(determinant) > 1e-12) {
          const layout = Object.keys(node.geometry.attributes).sort().map(name => `${name}:${node.geometry.attributes[name].itemSize}`).join(',');
          const key = [node.material.uuid, layout, node.layers.mask, node.renderOrder, node.castShadow, node.receiveShadow, node.frustumCulled].join('|');
          const members = groups.get(key);
          if (members) members.push({ node, matrix });
          else groups.set(key, [{ node, matrix }]);
        } else skippedMeshCount++;
      } else skippedMeshCount++;
    }
    for (const child of node.children) walk(child);
  };
  walk(rig);
  const batches = [], sourceMeshes = [];
  for (const members of groups.values()) {
    if (members.length < 2) { skippedMeshCount += members.length; continue; }
    const geometries = members.map(({ node, matrix }) => bakeGeometry(node, matrix));
    const geometry = mergeGeometries(geometries, false);
    geometries.forEach(part => part.dispose());
    if (!geometry) { skippedMeshCount += members.length; continue; }
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const original = members[0].node;
    const batch = new THREE.Mesh(geometry, original.material);
    batch.name = `StaticCabinetBatch_${batch.uuid}`;
    batch.layers.mask = original.layers.mask; batch.renderOrder = original.renderOrder;
    batch.castShadow = original.castShadow; batch.receiveShadow = original.receiveShadow;
    batch.frustumCulled = original.frustumCulled;
    batch.matrixAutoUpdate = false;
    rig.add(batch); batches.push(batch);
    for (const { node } of members) { node.visible = false; sourceMeshes.push(node); }
  }
  let disposed = false;
  const result = {
    batches, sourceMeshes, mergedMeshCount: sourceMeshes.length, batchCount: batches.length,
    drawCallsSaved: sourceMeshes.length - batches.length, skippedMeshCount,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const batch of batches) { batch.removeFromParent(); batch.geometry.dispose(); }
      for (const mesh of sourceMeshes) mesh.visible = true;
      batchesByRig.delete(rig);
    },
  };
  batchesByRig.set(rig, result);
  return result;
}
