// Improve authored colour artwork at oblique angles without touching data maps
// (normal, roughness, metalness) or allocating replacement textures/materials.
function raiseColorMapAnisotropy(material, anisotropy) {
  const map = material?.map;
  if (map && (Number(map.anisotropy) || 1) < anisotropy) map.anisotropy = anisotropy;
}

export function applyColorMapAnisotropy(root, deviceLimit, ceiling = 8) {
  const supported = Number.isFinite(deviceLimit) ? deviceLimit : 1;
  const anisotropy = Math.max(1, Math.min(ceiling, supported));
  if (anisotropy <= 1 || typeof root?.traverse !== 'function') return anisotropy;

  root.traverse(node => {
    if (!node?.isMesh) return;
    if (Array.isArray(node.material)) {
      for (const material of node.material) raiseColorMapAnisotropy(material, anisotropy);
    } else raiseColorMapAnisotropy(node.material, anisotropy);
  });
  return anisotropy;
}
