import { MeshoptEncoder } from 'meshoptimizer/encoder';

const EXTENSION = 'EXT_meshopt_compression';
const JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const align4 = value => Math.ceil(value / 4) * 4;

// Deliberately package bytes, not a parsed/re-exported scene. In particular, do
// not reorder triangles, quantize attributes, merge meshes, or rebuild metadata.
// Format: https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Vendor/EXT_meshopt_compression
export function readGlb(input) {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.length < 28 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
    throw new Error('Expected a complete glTF 2 GLB');
  }
  const jsonLength = bytes.readUInt32LE(12), binHeader = 20 + jsonLength;
  if (jsonLength % 4 || binHeader + 8 > bytes.length || bytes.readUInt32LE(16) !== JSON_CHUNK || bytes.readUInt32LE(binHeader + 4) !== BIN_CHUNK) {
    throw new Error('Expected JSON and BIN chunks');
  }
  const binLength = bytes.readUInt32LE(binHeader);
  if (binLength % 4 || binHeader + 8 + binLength !== bytes.length) throw new Error('Unexpected or truncated GLB chunks');
  return { json: JSON.parse(bytes.subarray(20, binHeader).toString('utf8')), bin: bytes.subarray(binHeader + 8) };
}

export function writeGlb(json, bin) {
  const text = Buffer.from(JSON.stringify(json)), jsonLength = align4(text.length), binLength = align4(bin.length);
  const bytes = Buffer.alloc(28 + jsonLength + binLength);
  bytes.writeUInt32LE(0x46546c67, 0); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(jsonLength, 12); bytes.writeUInt32LE(JSON_CHUNK, 16);
  bytes.fill(0x20, 20, 20 + jsonLength); text.copy(bytes, 20);
  bytes.writeUInt32LE(binLength, 20 + jsonLength); bytes.writeUInt32LE(BIN_CHUNK, 24 + jsonLength);
  bin.copy(bytes, 28 + jsonLength);
  return bytes;
}

const cloneJson = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const ascending = (a, b) => a - b;

function scanExtensions(value, into) {
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object') continue;
    if (key === 'extensions') for (const name of Object.keys(entry)) into.add(name);
    else scanExtensions(entry, into);
  }
}

function scanTextureRefs(value, into) {
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object') continue;
    if (key.endsWith('Texture') && Number.isInteger(entry.index)) into.add(entry.index);
    else scanTextureRefs(entry, into);
  }
}

function remapTextureRefs(value, map) {
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object') continue;
    if (key.endsWith('Texture') && Number.isInteger(entry.index)) entry.index = map.get(entry.index);
    else remapTextureRefs(entry, map);
  }
}

function primitiveMaterialRefs(primitive) {
  const refs = [];
  if (primitive.material !== undefined) refs.push(primitive.material);
  for (const extension of Object.values(primitive.extensions ?? {})) {
    for (const mapping of extension?.mappings ?? []) if (mapping.material !== undefined) refs.push(mapping.material);
  }
  return refs;
}

/**
 * Split an uncompressed, single-buffer GLB into one complete GLB per scene
 * root whose name begins with `prefix`. Accessor bytes, node transforms,
 * names, extras, materials, textures, samplers and embedded images are copied
 * exactly; only index tables and buffer offsets are rebuilt. Scene roots that
 * are not selected are absent from the result, not stubbed.
 */
export function splitGlbByRoots(input, { prefix = '' } = {}) {
  const { json, bin } = readGlb(input);
  if (json.buffers?.length !== 1 || json.buffers[0].uri || json.buffers[0].extensions) {
    throw new Error('GLB splitting requires one embedded, uncompressed buffer');
  }
  if (json.extensionsUsed?.includes(EXTENSION) || json.extensionsRequired?.includes(EXTENSION)) {
    throw new Error('GLB source is already meshopt compressed');
  }
  const sourceLength = json.buffers[0].byteLength;
  const roots = (json.scenes?.[json.scene ?? 0]?.nodes ?? [])
    .filter(index => json.nodes[index]?.name?.startsWith(prefix));
  return roots.map(root => ({ name: json.nodes[root].name, bytes: splitRoot(json, bin, sourceLength, root) }));
}

function splitRoot(json, bin, sourceLength, root) {
  const order = [];
  const visit = index => {
    if (!Number.isInteger(index) || !json.nodes[index] || order.includes(index)) throw new Error(`Invalid or repeated node ${index}`);
    order.push(index);
    for (const child of json.nodes[index].children ?? []) visit(child);
  };
  visit(root);
  const nodeMap = new Map(order.map((old, index) => [old, index]));

  const meshes = new Set(), materials = new Set(), accessors = new Set(), textures = new Set(), images = new Set(), samplers = new Set(), views = new Set();
  const addAccessor = index => {
    if (!Number.isInteger(index) || !json.accessors[index]) throw new Error(`Invalid accessor ${index}`);
    accessors.add(index);
  };
  for (const node of order) {
    const meshIndex = json.nodes[node].mesh;
    if (meshIndex === undefined) continue;
    const mesh = json.meshes[meshIndex];
    if (!mesh) throw new Error(`Invalid mesh ${meshIndex}`);
    meshes.add(meshIndex);
    for (const primitive of mesh.primitives ?? []) {
      if (primitive.extensions) throw new Error('Primitive extensions are not supported by the splitter');
      for (const accessor of Object.values(primitive.attributes ?? {})) addAccessor(accessor);
      if (primitive.indices !== undefined) addAccessor(primitive.indices);
      for (const target of primitive.targets ?? []) for (const accessor of Object.values(target)) addAccessor(accessor);
      for (const material of primitiveMaterialRefs(primitive)) {
        if (!json.materials?.[material]) throw new Error(`Invalid material ${material}`);
        materials.add(material);
      }
    }
  }
  for (const material of [...materials].sort(ascending)) scanTextureRefs(json.materials[material], textures);
  for (const texture of [...textures].sort(ascending)) {
    const entry = json.textures?.[texture];
    if (!entry) throw new Error(`Invalid texture ${texture}`);
    if (entry.sampler !== undefined) samplers.add(entry.sampler);
    if (entry.source !== undefined) images.add(entry.source);
    for (const extension of Object.values(entry.extensions ?? {})) if (extension?.source !== undefined) images.add(extension.source);
  }
  for (const image of [...images].sort(ascending)) {
    const entry = json.images?.[image];
    if (!entry) throw new Error(`Invalid image ${image}`);
    if (entry.uri !== undefined) throw new Error('External image URIs are not supported by the splitter');
    if (entry.bufferView !== undefined) views.add(entry.bufferView);
  }
  for (const accessor of [...accessors].sort(ascending)) {
    const entry = json.accessors[accessor];
    if (entry.bufferView !== undefined) views.add(entry.bufferView);
    for (const sparse of entry.sparse ? [entry.sparse.indices, entry.sparse.values] : []) {
      if (sparse.bufferView !== undefined) views.add(sparse.bufferView);
    }
  }
  for (const view of [...views].sort(ascending)) {
    const entry = json.bufferViews?.[view];
    const start = entry?.byteOffset ?? 0;
    if (!entry || entry.buffer !== 0 || !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(entry.byteLength) || entry.byteLength <= 0 || start + entry.byteLength > sourceLength) {
      throw new Error(`Invalid source bufferView ${view}`);
    }
    if (entry.extensions) throw new Error('BufferView extensions are not supported by the splitter');
  }

  const meshMap = new Map([...meshes].sort(ascending).map((old, index) => [old, index]));
  const materialMap = new Map([...materials].sort(ascending).map((old, index) => [old, index]));
  const accessorMap = new Map([...accessors].sort(ascending).map((old, index) => [old, index]));
  const textureMap = new Map([...textures].sort(ascending).map((old, index) => [old, index]));
  const imageMap = new Map([...images].sort(ascending).map((old, index) => [old, index]));
  const samplerMap = new Map([...samplers].sort(ascending).map((old, index) => [old, index]));
  const viewMap = new Map();

  const chunks = [];
  let offset = 0;
  const append = bytes => {
    const start = offset;
    chunks.push(bytes);
    offset += bytes.length;
    const padding = align4(offset) - offset;
    if (padding) { chunks.push(Buffer.alloc(padding)); offset += padding; }
    return start;
  };
  const newViews = [...views].sort(ascending).map(old => {
    const source = json.bufferViews[old];
    const bytes = bin.subarray(source.byteOffset ?? 0, (source.byteOffset ?? 0) + source.byteLength);
    const view = cloneJson(source);
    view.buffer = 0;
    view.byteOffset = append(bytes);
    viewMap.set(old, viewMap.size);
    return view;
  });
  const remapView = index => {
    if (index === undefined) return undefined;
    if (!viewMap.has(index)) throw new Error(`Unmapped bufferView ${index}`);
    return viewMap.get(index);
  };

  const newNodes = order.map(old => {
    const source = json.nodes[old];
    const node = cloneJson(source);
    if (source.children !== undefined) node.children = source.children.map(child => nodeMap.get(child));
    if (source.mesh !== undefined) node.mesh = meshMap.get(source.mesh);
    if (source.skin !== undefined) throw new Error('Skinning is not supported by the splitter');
    if (source.camera !== undefined) throw new Error('Cameras are not supported by the splitter');
    return node;
  });
  const newMeshes = [...meshes].sort(ascending).map(old => {
    const mesh = cloneJson(json.meshes[old]);
    for (const primitive of mesh.primitives ?? []) {
      primitive.attributes = Object.fromEntries(Object.entries(primitive.attributes ?? {}).map(([name, index]) => [name, accessorMap.get(index)]));
      if (primitive.indices !== undefined) primitive.indices = accessorMap.get(primitive.indices);
      if (primitive.material !== undefined) primitive.material = materialMap.get(primitive.material);
      if (primitive.targets) primitive.targets = primitive.targets.map(target => Object.fromEntries(Object.entries(target).map(([name, index]) => [name, accessorMap.get(index)])));
    }
    return mesh;
  });
  const newMaterials = [...materials].sort(ascending).map(old => {
    const material = cloneJson(json.materials[old]);
    remapTextureRefs(material, textureMap);
    return material;
  });
  const newAccessors = [...accessors].sort(ascending).map(old => {
    const accessor = cloneJson(json.accessors[old]);
    if (accessor.bufferView !== undefined) accessor.bufferView = remapView(accessor.bufferView);
    if (accessor.sparse) {
      if (accessor.sparse.indices?.bufferView !== undefined) accessor.sparse.indices.bufferView = remapView(accessor.sparse.indices.bufferView);
      if (accessor.sparse.values?.bufferView !== undefined) accessor.sparse.values.bufferView = remapView(accessor.sparse.values.bufferView);
    }
    return accessor;
  });
  const newTextures = [...textures].sort(ascending).map(old => {
    const texture = cloneJson(json.textures[old]);
    if (texture.sampler !== undefined) texture.sampler = samplerMap.get(texture.sampler);
    if (texture.source !== undefined) texture.source = imageMap.get(texture.source);
    for (const extension of Object.values(texture.extensions ?? {})) if (extension?.source !== undefined) extension.source = imageMap.get(extension.source);
    return texture;
  });
  const newImages = [...images].sort(ascending).map(old => {
    const image = cloneJson(json.images[old]);
    if (image.bufferView !== undefined) image.bufferView = remapView(image.bufferView);
    return image;
  });
  const newSamplers = [...samplers].sort(ascending).map(old => cloneJson(json.samplers[old]));

  const output = { asset: cloneJson(json.asset) };
  if (json.extras !== undefined) output.extras = cloneJson(json.extras);
  output.scene = 0;
  const scene = { nodes: [0] };
  if (json.scenes?.[json.scene ?? 0]?.name !== undefined) scene.name = json.scenes[json.scene ?? 0].name;
  if (json.scenes?.[json.scene ?? 0]?.extras !== undefined) scene.extras = cloneJson(json.scenes[json.scene ?? 0].extras);
  output.scenes = [scene];
  output.nodes = newNodes;
  if (newMeshes.length) output.meshes = newMeshes;
  if (newMaterials.length) output.materials = newMaterials;
  if (newAccessors.length) output.accessors = newAccessors;
  if (newViews.length) output.bufferViews = newViews;
  if (newTextures.length) output.textures = newTextures;
  if (newImages.length) output.images = newImages;
  if (newSamplers.length) output.samplers = newSamplers;
  output.buffers = [{ byteLength: offset }];

  const observed = new Set();
  for (const entry of [...newNodes, ...newMeshes, ...newMaterials, ...newAccessors, ...newViews, ...newTextures, ...newImages]) scanExtensions(entry, observed);
  const keep = (list = []) => list.filter(name => observed.has(name));
  const extensionsUsed = keep(json.extensionsUsed);
  const extensionsRequired = keep(json.extensionsRequired);
  for (const name of [...observed].sort()) if (!extensionsUsed.includes(name)) extensionsUsed.push(name);
  for (const name of extensionsRequired) if (!extensionsUsed.includes(name)) extensionsUsed.push(name);
  if (extensionsUsed.length) output.extensionsUsed = extensionsUsed;
  if (extensionsRequired.length) output.extensionsRequired = extensionsRequired;

  return writeGlb(output, Buffer.concat(chunks, offset));
}

function encodingFor(view, accessors, usedAsImage) {
  if (usedAsImage || view.extensions || !accessors.length || accessors.some(a => a.sparse)) return null;
  const sizes = accessors.map(a => COMPONENT_BYTES[a.componentType] * COMPONENTS[a.type]);
  let stride = view.byteStride ?? sizes[0];
  if (!Number.isInteger(stride) || stride <= 0 || view.byteLength % stride) return null;
  if (!view.byteStride && sizes.some(size => size !== stride)) return null;
  if (view.target === 34963) {
    if (![2, 4].includes(stride) || accessors.some(a => a.type !== 'SCALAR' || ![5123, 5125].includes(a.componentType))) return null;
    // INDICES preserves exact index ordering. TRIANGLES can rotate a triangle's
    // starting vertex, which would break byte-for-byte preservation.
    return { stride, mode: 'INDICES', count: view.byteLength / stride };
  }
  if (stride % 4 || stride > 256) return null;
  return { stride, mode: 'ATTRIBUTES', count: view.byteLength / stride };
}

/** Lossless build-only packing. The caller decides where to write the result. */
export async function packGlbLossless(input) {
  const { json, bin } = readGlb(input);
  if (json.buffers?.length !== 1 || json.buffers[0].uri || json.buffers[0].extensions || json.buffers[0].byteLength > bin.length) {
    throw new Error('GLB packaging requires one embedded, uncompressed buffer');
  }
  if (json.extensionsUsed?.includes(EXTENSION) || json.extensionsRequired?.includes(EXTENSION)) {
    throw new Error('GLB source is already meshopt compressed');
  }
  const sourceLength = json.buffers[0].byteLength;
  const byView = new Map();
  for (const accessor of json.accessors ?? []) {
    if (accessor.bufferView === undefined) continue;
    const entries = byView.get(accessor.bufferView) ?? [];
    entries.push(accessor); byView.set(accessor.bufferView, entries);
  }
  const imageViews = new Set((json.images ?? []).map(image => image.bufferView));
  const chunks = [];
  let offset = 0, compressedViews = 0, compressedSourceBytes = 0, compressedBytes = 0;
  const append = bytes => {
    const start = offset; chunks.push(bytes); offset += bytes.length;
    const padding = align4(offset) - offset;
    if (padding) { chunks.push(Buffer.alloc(padding)); offset += padding; }
    return start;
  };
  await MeshoptEncoder.ready;
  for (const [index, view] of (json.bufferViews ?? []).entries()) {
    const start = view.byteOffset ?? 0;
    if (view.buffer !== 0 || !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(view.byteLength) || view.byteLength <= 0 || start + view.byteLength > sourceLength) {
      throw new Error(`Invalid source bufferView ${index}`);
    }
    const original = bin.subarray(start, start + view.byteLength);
    const encoding = encodingFor(view, byView.get(index) ?? [], imageViews.has(index));
    let encoded;
    if (encoding) {
      // Version 0 is required by EXT_meshopt_compression and the site's existing
      // Three.js decoder. No lossy filter or preprocessing step is applied.
      encoded = Buffer.from(MeshoptEncoder.encodeGltfBuffer(original, encoding.count, encoding.stride, encoding.mode, 0));
    }
    const extension = encoding && {
      buffer: 0, byteOffset: offset, byteLength: encoded.length,
      byteStride: encoding.stride, count: encoding.count, mode: encoding.mode,
    };
    const overhead = extension ? Buffer.byteLength(JSON.stringify({ extensions: { [EXTENSION]: extension } })) + 4 : 0;
    if (encoded && encoded.length + overhead < original.length) {
      append(encoded);
      view.buffer = 1;
      view.extensions = { [EXTENSION]: extension };
      compressedViews++; compressedSourceBytes += original.length; compressedBytes += encoded.length;
    } else {
      view.byteOffset = append(original);
    }
  }
  if (!compressedViews) return { bytes: Buffer.from(input), stats: { inputBytes: input.byteLength, outputBytes: input.byteLength, compressedViews: 0, compressedSourceBytes: 0, compressedBytes: 0 } };
  // The placeholder describes the decoded layout; it contributes no BIN bytes.
  json.buffers[0].byteLength = offset;
  json.buffers.push({ byteLength: sourceLength, extensions: { [EXTENSION]: { fallback: true } } });
  for (const field of ['extensionsUsed', 'extensionsRequired']) json[field] = [...(json[field] ?? []), EXTENSION];
  const packed = writeGlb(json, Buffer.concat(chunks, offset));
  // Tiny assets can lose the benefit to JSON overhead. Never ship a larger file.
  const bytes = packed.length < input.byteLength ? packed : Buffer.from(input);
  return { bytes, stats: { inputBytes: input.byteLength, outputBytes: bytes.length, compressedViews: bytes === packed ? compressedViews : 0, compressedSourceBytes, compressedBytes } };
}
