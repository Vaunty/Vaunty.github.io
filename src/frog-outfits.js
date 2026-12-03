// The fabric shader uses bind-pose positions so garment details follow the rig.
// GLB accessories named "<Node>__<Piece>" attach in the target node's rest frame.
import { applyColorMapAnisotropy } from './texture-quality.js';

// Authored master (kept in assets/ for edits). The build splits it into one
// lazy GLB per playlist world under OUTFIT_WORLD_BASE.
export const OUTFIT_URL = 'assets/frog-outfits.glb';
export const OUTFIT_WORLD_BASE = 'assets/world-outfits/';
export const outfitUrl = effect => `${OUTFIT_WORLD_BASE}${effect}.glb`;
// Geta platform + teeth height (Mascot units). The full-body frog stands this
// much higher while wearing them; see setSoleLift in skeletal-frog.js.
export const GETA_LIFT = 0.165;

// arms: the frog's own skin from the elbow down (the Hand mesh). Long-sleeve
// outfits colour the forearm as sleeve and the hand as a glove or bare skin.
export const FABRIC_PART = Object.freeze({ body: 0, sleeves: 1, shorts: 2, arms: 3 });

// sRGB hex colours. `style` selects a branch of FABRIC_FRAGMENT; a/b/c/d are
// that branch's palette (see the comments there).
export const FABRIC_STYLES = Object.freeze({
  // Chowder: deep dark plum tunic under the screen-locked damask, filled magenta-plum V-collar, cuffs and notched hem.
  'chowder-swirl': Object.freeze({ style: 1, a: '#421254', b: '#961d6b', c: '#270834', d: '#230a2e', outfit: "Chowder's plum damask tunic and two-pointed hat" }),
  // Adventure Time: Finn's light blue tee and navy shorts.
  'ooo-dusk': Object.freeze({ style: 2, a: '#57b8ea', b: '#3d97cf', c: '#57b8ea', d: '#21398e', outfit: "Finn's bear hat, backpack and blue tee" }),
  // Gintama: white kimono with blue waves over Gintoki's red-trimmed black shirt.
  'last-call': Object.freeze({ style: 3, a: '#f1eee6', b: '#1b1b20', c: '#3d77cf', d: '#c3262b', outfit: "Gintoki's kimono, Lake Toya bokuto and wooden geta" }),
  // Fullmetal Alchemist: black sleeveless shirt & trousers beneath the 3D crimson hooded trench coat,
  // crimson left sleeve + white glove, and gleaming steel Automail right arm.
  'transmutation': Object.freeze({ style: 4, a: '#b3161e', b: '#16161a', c: '#2b3038', d: '#141418', outfit: "Edward Elric's crimson hooded trench coat, steel automail arm and blond braid" }),
  // Tower of God: Mule Love's zip-up jacket (Season 2 anime / webtoon): solid
  // periwinkle front with pale stripes, blue-and-white plaid sleeves and pocket panels,
  // a fish badge and the "CHICKEN LOVE CLUB" patch, a yellow armband, navy trousers.
  'flat-sunshine': Object.freeze({ style: 5, a: '#9cc8f2', b: '#f3f8ff', c: '#4f8dd8', d: '#1c2a5e', outfit: "Mule Love's flat-brim gingham snapback, winter scarf and Chicken Love Club jacket" }),
  // Codename: KND: Numbuh 5's royal blue tee with crisp white shoulder-to-cuff stripes,
  // charcoal shorts, berry sideways cap, braid, gold hoops and white sneakers.
  'tv-left-on': Object.freeze({ style: 6, a: '#103995', b: '#f5f5f1', c: '#0c2b73', d: '#1d1d22', outfit: "Numbuh 5's berry cap, braid, gold hoops, royal blue tee and sneakers" }),
  // MF DOOM: forged steel gladiator mask and olive field jacket.
  'slap-vinyl': Object.freeze({ style: 7, a: '#5a6339', b: '#3d4427', c: '#1f2316', d: '#1f1f21', outfit: "MF DOOM's steel gladiator mask and olive field jacket" }),
  // Super Mario 64: red M cap, mustache, red shirt and blue overalls with yellow buttons.
  'castle-baile': Object.freeze({ style: 8, a: '#d42121', b: '#2b56d0', c: '#ffd21a', d: '#2b56d0', outfit: "Mario's red M cap, mustache and blue overalls" }),
});

// glTF Mascot rest frame (x = frog's left, y up, z toward the face).
const SHOULDER = [0.72, -0.11, 0.10];
const ELBOW = [0.88, -0.44, 0.58];
// Wrists of the drink-holding rest pose (rig joints Hand.L / Hand.R).
const WRIST = { L: [0.438, -0.288, 0.893], R: [-0.395, -0.2, 0.951] };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/**
 * Bake the bind-pose Mascot-frame position (fabricPos) and a zone pair
 * (fabricZone: x = trim weight for collar/cuff/hem bands, y = distance from
 * the garment's opening edge) into a garment mesh. Call at load, at rest.
 */
export function bakeFabricZones(THREE, mesh, part, mascot) {
  const geometry = mesh?.geometry, position = geometry?.attributes?.position;
  if (!position || geometry.attributes.fabricPos) return false;
  mascot.updateWorldMatrix(true, false);
  mesh.updateWorldMatrix(true, false);
  const toMascot = new THREE.Matrix4().copy(mascot.matrixWorld).invert().multiply(mesh.matrixWorld);
  const n = position.count, pos = new Float32Array(n * 3), zone = new Float32Array(n * 2);
  const v = new THREE.Vector3();
  let yMin = Infinity, yMax = -Infinity, xMax = 0;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(toMascot);
    pos[3 * i] = v.x; pos[3 * i + 1] = v.y; pos[3 * i + 2] = v.z;
    if (v.y < yMin) yMin = v.y;
    if (v.y > yMax) yMax = v.y;
    if (Math.abs(v.x) > xMax) xMax = Math.abs(v.x);
  }
  // The shirt's half-width tells the frog bodies apart (tailored ~0.91, wide ~1.17).
  geometry.userData.fabricHalfWidth = xMax;
  if (part === FABRIC_PART.arms) {
    // t: 0 at the elbow, 1 at the wrist, > 1 on the hand.
    const axes = [1, -1].map(side => {
      const elbow = [side * ELBOW[0], ELBOW[1], ELBOW[2]];
      const wrist = side > 0 ? WRIST.L : WRIST.R;
      const [dx, dy, dz] = wrist.map((value, index) => value - elbow[index]);
      return { elbow, dx, dy, dz, lengthSquared: dx * dx + dy * dy + dz * dz };
    });
    for (let i = 0; i < n; i++) {
      const { elbow, dx, dy, dz, lengthSquared } = axes[pos[3 * i] >= 0 ? 0 : 1];
      zone[2 * i] = ((pos[3 * i] - elbow[0]) * dx + (pos[3 * i + 1] - elbow[1]) * dy + (pos[3 * i + 2] - elbow[2]) * dz) / lengthSquared;
    }
  } else if (part === FABRIC_PART.sleeves) {
    // Distance along the upper arm from the shoulder; the cuff is the far end.
    const along = new Float32Array(n), tMax = [-Infinity, -Infinity];
    const axes = [1, -1].map(side => {
      const s = [side * SHOULDER[0], SHOULDER[1], SHOULDER[2]], e = [side * ELBOW[0], ELBOW[1], ELBOW[2]];
      const d = [e[0] - s[0], e[1] - s[1], e[2] - s[2]], l = Math.hypot(...d);
      return { s, d: d.map(c => c / l) };
    });
    for (let i = 0; i < n; i++) {
      const k = pos[3 * i] >= 0 ? 0 : 1, { s, d } = axes[k];
      along[i] = (pos[3 * i] - s[0]) * d[0] + (pos[3 * i + 1] - s[1]) * d[1] + (pos[3 * i + 2] - s[2]) * d[2];
      if (along[i] > tMax[k]) tMax[k] = along[i];
    }
    for (let i = 0; i < n; i++) {
      const fromCuff = tMax[pos[3 * i] >= 0 ? 0 : 1] - along[i];
      zone[2 * i] = 1 - smooth(0.11, 0.15, fromCuff);
      zone[2 * i + 1] = fromCuff;
    }
  } else {
    const shorts = part === FABRIC_PART.shorts;
    for (let i = 0; i < n; i++) {
      const y = pos[3 * i + 1], fromHem = y - yMin;
      const hem = 1 - smooth(shorts ? 0.08 : 0.11, shorts ? 0.12 : 0.15, fromHem);
      const top = smooth(yMax - (shorts ? 0.10 : 0.12), yMax - (shorts ? 0.06 : 0.08), y);
      zone[2 * i] = Math.max(hem, top);
      zone[2 * i + 1] = fromHem;
    }
  }
  geometry.setAttribute('fabricPos', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('fabricZone', new THREE.BufferAttribute(zone, 2));
  return true;
}

export function fabricUniforms(THREE) {
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  blank.needsUpdate = true;
  return {
    uFabricMix: { value: 0 },
    uFabricStyle: { value: 0 },
    uFabricBodyWide: { value: 0 },
    uFabricA: { value: new THREE.Color() },
    uFabricB: { value: new THREE.Color() },
    uFabricC: { value: new THREE.Color() },
    uFabricD: { value: new THREE.Color() },
    // Patch atlas (left half: Chicken Love Club patch, right half: fish badge).
    uFabricPrint: { value: blank },
  };
}

/** Draw Mule Love's two chest patches into one 512 x 256 canvas (transparent ground). */
function drawMulePatches(doc) {
  const canvas = doc?.createElement?.('canvas');
  const g = canvas?.getContext?.('2d');
  if (!g) return null;
  canvas.width = 512; canvas.height = 256;
  const ink = '#2a1f1a';
  g.lineJoin = 'round'; g.lineCap = 'round';
  // Chicken Love Club: a yellow-orange sun-cat with a red crown, a big red tongue,
  // little blue wings and a drumstick, over the club's name.
  g.save(); g.translate(128, 96);
  g.fillStyle = '#6fb0ff';
  for (const s of [-1, 1]) {
    g.beginPath(); g.ellipse(s * 62, 6, 20, 11, s * 0.5, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#e7352b'; g.strokeStyle = ink; g.lineWidth = 4;
  for (const a of [-0.75, -0.25, 0.25, 0.75]) {
    g.save(); g.rotate(a); g.beginPath(); g.moveTo(-14, -44); g.lineTo(0, -74); g.lineTo(14, -44); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  g.fillStyle = '#f6b423'; g.beginPath(); g.arc(0, 0, 48, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = ink;
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 17, -12, 6, 9, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#5a1313'; g.beginPath(); g.ellipse(0, 12, 26, 13, 0, 0, Math.PI); g.fill();
  g.fillStyle = '#e7352b'; g.beginPath(); g.ellipse(4, 30, 15, 22, -0.2, 0, Math.PI * 2); g.fill(); g.stroke();
  // Drumstick in its left paw.
  g.save(); g.translate(-58, -4); g.rotate(-0.5);
  g.fillStyle = '#f3efe6'; g.fillRect(-4, 8, 8, 26);
  g.beginPath(); g.arc(-5, 36, 6, 0, Math.PI * 2); g.arc(5, 36, 6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d98a6a'; g.beginPath(); g.ellipse(0, -6, 15, 20, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.restore();
  g.restore();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 34px "Arial Black", Arial, sans-serif';
  g.lineWidth = 6; g.strokeStyle = '#fff7e6';
  for (const [text, y, color] of [['CHICKEN', 176, '#e23a2f'], ['LOVE', 208, '#e23a2f'], ['CLUB', 238, '#22306a']]) {
    g.strokeText(text, 128, y); g.fillStyle = color; g.fillText(text, 128, y);
  }
  // Fish badge: navy roundel, pale fish and two orange waves.
  g.save(); g.translate(384, 128);
  g.fillStyle = '#1f2b55'; g.beginPath(); g.arc(-18, 0, 70, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#a9dcff';
  g.beginPath(); g.ellipse(-26, 0, 34, 20, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(4, 0); g.lineTo(26, -18); g.lineTo(26, 18); g.closePath(); g.fill();
  g.fillStyle = '#1f2b55'; g.beginPath(); g.arc(-44, -5, 5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f0a22e'; g.lineWidth = 9;
  for (const y of [-14, 14]) {
    g.beginPath(); g.moveTo(58, y); g.bezierCurveTo(74, y - 12, 86, y + 12, 104, y); g.stroke();
  }
  g.restore();
  return canvas;
}

export const FABRIC_VERTEX_DECL = 'attribute vec3 fabricPos; attribute vec2 fabricZone; varying vec3 vFabricPos; varying vec2 vFabricZone;\n';
export const FABRIC_VERTEX_MAIN = '\n vFabricPos = fabricPos; vFabricZone = fabricZone;';

// Every branch returns the garment colour at this fragment (base = the frog's
// own colour, kept where the outfit leaves skin bare). p is the bind-pose
// Mascot-frame position. Garments: trim = collar/cuff/hem band weight, hem =
// distance from the garment's opening edge. Arms: t = 0 at the elbow, 1 at the
// wrist, > 1 on the hand. uDamask* is the page's screen-locked damask.
export const FABRIC_FRAGMENT_DECL = `
uniform float uFabricMix; uniform float uFabricStyle; uniform float uFabricPart; uniform float uFabricBodyWide;
uniform vec3 uFabricA; uniform vec3 uFabricB; uniform vec3 uFabricC; uniform vec3 uFabricD;
uniform sampler2D uDamask; uniform vec2 uDamaskTile; uniform vec2 uDamaskOffset; uniform sampler2D uFabricPrint;
varying vec3 vFabricPos; varying vec2 vFabricZone;
float fabBand(float d, float w) { float aa = max(fwidth(d), 1e-4); return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
float fabSegDist(vec3 p, vec3 a, vec3 b) {
  vec3 ab = b - a;
  float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  return length(p - a - ab * h);
}
// Numbuh 5's continuous shoulder-to-cuff white stripe centerline in glTF Mascot space (X, Z_bl, -Y_bl),
// mirrored across X so one polyline paints both shoulders & upper sleeves cleanly on tailored or wide frogs.
float numbuh5Stripe(vec3 pos, float isWide) {
  vec3 q = vec3(abs(pos.x), pos.y, pos.z);
  float d = 9.0;
  if (isWide < 0.5) {
    d = min(d, fabSegDist(q, vec3(0.230,  0.044, 0.240), vec3(0.500,  0.032, 0.168)));
    d = min(d, fabSegDist(q, vec3(0.500,  0.032, 0.168), vec3(0.780, -0.007, 0.156)));
    d = min(d, fabSegDist(q, vec3(0.780, -0.007, 0.156), vec3(0.900, -0.034, 0.202)));
    d = min(d, fabSegDist(q, vec3(0.900, -0.034, 0.202), vec3(0.990, -0.144, 0.329)));
    d = min(d, fabSegDist(q, vec3(0.990, -0.144, 0.329), vec3(1.025, -0.221, 0.440)));
    d = min(d, fabSegDist(q, vec3(1.025, -0.221, 0.440), vec3(0.945, -0.305, 0.625)));
  } else {
    d = min(d, fabSegDist(q, vec3(0.230,  0.040, 0.260), vec3(0.550,  0.040, 0.150)));
    d = min(d, fabSegDist(q, vec3(0.550,  0.040, 0.150), vec3(0.850,  0.092, 0.084)));
    d = min(d, fabSegDist(q, vec3(0.850,  0.092, 0.084), vec3(1.110, -0.028, 0.220)));
    d = min(d, fabSegDist(q, vec3(1.110, -0.028, 0.220), vec3(1.190, -0.171, 0.500)));
    d = min(d, fabSegDist(q, vec3(1.190, -0.171, 0.500), vec3(1.100, -0.295, 0.735)));
  }
  float halfW = mix(0.062, 0.050, smoothstep(0.55, 1.05, q.x));
  float aa = max(fwidth(d), 0.003);
  float upper = smoothstep(-0.36, -0.28, pos.y);
  return (1.0 - smoothstep(halfW - aa, halfW + aa, d)) * upper;
}
// Antialiased 50% square wave: 1 within a quarter period of each integer, 0 between.
float fabStripe(float x) { float tri = abs(fract(x) - 0.5) * 2.0; float w = max(fwidth(x), 1e-4); return smoothstep(0.5 - w, 0.5 + w, tri); }
// Gingham / plaid: white ground, light bands, the darker overlap where they cross.
vec3 fabPlaid(vec2 q, vec3 ground, vec3 band, vec3 cross) {
  float a = fabStripe(q.x), b = fabStripe(q.y);
  return mix(mix(ground, band, max(a, b)), cross, a * b);
}
// A patch from the print atlas (left or right half by atlasX), centred at c with size s.
vec4 fabPatch(vec2 p, vec2 c, float s, float atlasX) {
  vec2 uv = (p - c) / s + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  return texture2D(uFabricPrint, vec2(uv.x * 0.5 + atlasX, uv.y)); // canvas textures are flipY
}
vec3 fabricColor(vec3 base) {
  vec3 p = vFabricPos;
  float trim = clamp(vFabricZone.x, 0.0, 1.0), hem = vFabricZone.y;
  float body = 1.0 - step(0.5, uFabricPart);
  float sleeve = step(0.5, uFabricPart) * (1.0 - step(1.5, uFabricPart));
  float shorts = step(1.5, uFabricPart) * (1.0 - step(2.5, uFabricPart));
  float arms = step(2.5, uFabricPart);
  float top = step(-0.45, p.y);
  float front = smoothstep(-0.05, 0.25, p.z);
  float ang = atan(p.x, p.z);
  float right = 1.0 - step(0.0, p.x);
  float s = uFabricStyle;
  vec2 dmUv = (gl_FragCoord.xy + uDamaskOffset) / max(uDamaskTile, vec2(1.0));
  vec3 dm = texture2D(uDamask, dmUv).rgb;
  // Extract the unmoving damask swirl contrast (linear lum ~0.016..0.037) so Chowder's
  // magenta-plum collar, cuffs & notched hem keep the exact same stationary swirls!
  float dmSwirl = smoothstep(0.016, 0.036, dot(dm, vec3(0.299, 0.587, 0.114)));
  vec3 chowderBody = dm * 0.96;
  vec3 chowderTrim = mix(uFabricB * 0.46, uFabricB * 1.02, dmSwirl);
  // One exit at the end: ANGLE's HLSL backend warns (X4000) about early returns.
  vec3 c = uFabricA;
  if (arms > 0.5) {
    float t = vFabricZone.x;
    float hand = smoothstep(0.97, 1.04, t);
    float cuff = smoothstep(0.74, 0.79, t) * (1.0 - smoothstep(0.95, 0.99, t));
    if (s < 1.5) c = mix(mix(chowderBody, chowderTrim, cuff), base, hand);                   // Chowder: dark plum damask sleeves + patterned berry cuffs
    else if (s < 2.5) c = base;                                                              // Finn: bare arms
    else if (s < 3.5) c = mix(base, mix(uFabricB, uFabricD, cuff), right * (1.0 - hand));     // Gintoki: black right sleeve
    else if (s < 4.5) {                                                                      // Edward: Brotherhood brushed-steel Automail right arm & hand, crimson left sleeve + white glove
      float plateLine = fabBand(fract(t * 4.5) - 0.5, 0.08);
      vec3 steel = mix(vec3(0.42, 0.47, 0.54), vec3(0.11, 0.13, 0.17), plateLine * 0.85);
      vec3 leftArm = mix(mix(uFabricA, uFabricB, cuff * 0.45), vec3(0.90, 0.90, 0.88), hand);
      float knuckleSeam = fabBand(fract(t * 7.5) - 0.5, 0.12);
      vec3 rightHand = mix(vec3(0.45, 0.50, 0.57), vec3(0.14, 0.16, 0.21), knuckleSeam * 0.8);
      vec3 rightArm = mix(steel, rightHand, hand);
      c = mix(leftArm, rightArm, right);
    } else if (s < 5.5) {                                                                    // Mule Love: plaid sleeves to the wrist
      vec3 plaid = fabPlaid(vec2(p.x + p.z, p.y) / 0.24, uFabricB, uFabricA, uFabricC);
      c = mix(plaid, base, hand);
    } else if (s < 6.5) c = base;                                                            // Numbuh 5: bare forearms and hands
    else if (s < 7.5) c = mix(mix(uFabricA, uFabricB, cuff), base, hand);                    // MF DOOM: olive field jacket sleeves
    else c = mix(uFabricA, vec3(0.88, 0.88, 0.86), hand);                                    // Mario: red sleeves, white gloves
  } else if (s < 1.5) {
    // Chowder: deep dark plum damask tunic; FILLED magenta-plum V-collar yoke across
    // the upper chest (matching ref 05/06), shallow horizontal back collar band, and
    // notched bottom hem — ALL preserving the unmoving screen-locked swirl pattern!
    c = chowderBody;
    float vEdge = p.y - (-0.50 + 0.76 * abs(p.x));
    float aaV = max(fwidth(vEdge), 0.004);
    float collarYoke = body * front * smoothstep(-aaV, aaV, vEdge) * (1.0 - smoothstep(0.66, 0.76, abs(p.x)));
    float backCollar = body * trim * top;
    float notch = body * front * max(0.0, 0.20 - 0.62 * abs(p.x));
    float hemBand = body * (1.0 - smoothstep(0.115 + notch, 0.138 + notch, hem));
    float trimMask = clamp(max(max(collarYoke, backCollar), hemBand), 0.0, 1.0);
    c = mix(chowderBody, chowderTrim, trimMask);
    if (shorts > 0.5) c = uFabricD;
  } else if (s < 2.5) {
    // Finn: light blue tee with deeper hems, navy shorts.
    c = mix(uFabricA, uFabricB, trim * 0.85);
    if (shorts > 0.5) c = uFabricD;
  } else if (s < 3.5) {
    // Gintoki: white kimono over the frog's left side, black shirt with red trim on the right.
    float kx = mix(-0.20, 0.04 + 0.26 * clamp(-p.y / 1.15, 0.0, 1.0), front);
    float kim = body * smoothstep(kx - 0.012, kx + 0.012, p.x) + sleeve * step(0.0, p.x);
    vec3 shirt = mix(uFabricB, uFabricD, trim * top * body);
    float v = hem / 0.34;
    vec2 cell = vec2((fract(ang * 2.6) - 0.5) * 0.75, (v - 0.14) * 0.62);
    float r = length(cell);
    float waves = body * (1.0 - step(1.0, v)) * max(fabBand(r - 0.21, 0.032), fabBand(r - 0.34, 0.032));
    float band = body * (1.0 - smoothstep(0.08, 0.11, v)) + sleeve * trim;
    vec3 kimono = mix(uFabricA, uFabricC, clamp(waves + band, 0.0, 1.0));
    kimono = mix(kimono, uFabricC, body * front * fabBand(p.x - kx - 0.035, 0.022));
    c = mix(shirt, kimono, clamp(kim, 0.0, 1.0));
    if (shorts > 0.5) c = uFabricB;
  } else if (s < 4.5) {
    // Edward: black sleeveless undershirt (framed by the 3D open crimson hooded trench coat!),
    // crimson left coat sleeve, dark gunmetal right automail under-socket, black trousers.
    c = mix(uFabricB, vec3(0.11, 0.11, 0.13), body * trim * top * 0.6);
    if (sleeve > 0.5) c = mix(uFabricA, uFabricC, right);
    if (shorts > 0.5) c = uFabricD;
  } else if (s < 5.5) {
    // Mule Love: plaid jacket body and sleeves; a solid periwinkle front panel
    // with two pale stripes and a navy zip down the middle above plaid hip
    // pockets; the fish badge and Chicken Love Club patch; a yellow armband.
    vec3 periwinkle = vec3(0.212, 0.346, 0.768), pale = vec3(0.578, 0.644, 0.855);
    vec3 navy = vec3(0.011, 0.023, 0.112), yellow = vec3(0.913, 0.539, 0.024);
    c = fabPlaid(vec2(ang * 0.78, p.y) / 0.24, uFabricB, uFabricA, uFabricC);
    float panel = body * front * (1.0 - smoothstep(0.50, 0.52, abs(p.x))) * smoothstep(0.30, 0.32, hem);
    vec3 jacket = mix(periwinkle, pale, max(fabBand(p.x - 0.26, 0.055), fabBand(p.x + 0.26, 0.055)));
    jacket = mix(jacket, navy, fabBand(p.x, 0.018));
    c = mix(c, jacket, panel);
    c = mix(c, periwinkle * 0.8, body * trim * top);
    vec4 club = fabPatch(p.xy, vec2(0.40, -0.47), 0.36, 0.0);
    vec4 fish = fabPatch(p.xy, vec2(-0.40, -0.47), 0.26, 0.5);
    c = mix(c, club.rgb, club.a * panel);
    c = mix(c, fish.rgb, fish.a * panel);
    c = mix(c, yellow, sleeve * step(0.0, p.x) * step(0.16, hem) * step(hem, 0.29));
    if (shorts > 0.5) c = uFabricD;
  } else if (s < 6.5) {
    // Numbuh 5: solid royal blue tee & sleeves with crisp white shoulder-to-cuff stripes, charcoal shorts.
    float stripe = numbuh5Stripe(p, uFabricBodyWide);
    c = mix(uFabricA, uFabricB, stripe);
    if (shorts > 0.5) c = uFabricD;
  } else if (s < 7.5) {
    // Field jacket: olive, darker collar and hem, a zip and two chest pockets.
    c = mix(uFabricA, uFabricB, trim * body);
    vec2 q = vec2(abs(p.x) - 0.36, p.y + 0.55);
    float pocket = body * front * step(abs(q.x), 0.15) * step(abs(q.y), 0.13);
    float inner = step(abs(q.x), 0.13) * step(abs(q.y), 0.11);
    c = mix(c, uFabricA * 0.86, pocket);
    c = mix(c, uFabricB, pocket * max(1.0 - inner, step(0.06, q.y) * 0.7));
    c = mix(c, uFabricC, body * front * fabBand(p.x, 0.012));
    if (shorts > 0.5) c = uFabricD;
  } else {
    // Overalls: red shirt, blue bib and straps, yellow buttons.
    float bib = body * front * step(abs(p.x), 0.44) * step(p.y, -0.36);
    float lower = body * step(hem, 0.36);
    float straps = body * step(-0.40, p.y) * fabBand(abs(p.x) - 0.30, 0.065);
    c = mix(uFabricA, uFabricB, clamp(bib + lower + straps, 0.0, 1.0));
    float button = body * front * (1.0 - smoothstep(0.045, 0.055, length(vec2(abs(p.x) - 0.30, p.y + 0.40))));
    c = mix(c, uFabricC, button);
    if (shorts > 0.5) c = uFabricD;
  }
  return c;
}
`;
export const FABRIC_FRAGMENT_APPLY = '\n if (uFabricMix > 0.001) diffuseColor.rgb = mix(diffuseColor.rgb, fabricColor(diffuseColor.rgb), uFabricMix);';

const POP_OUT = 0.16, POP_IN = 0.42, FABRIC_FADE = 0.22;
// Top of the frog's head in the Mascot rest frame; headwear above it needs camera headroom.
const HEAD_TOP = 1.37;

/**
 * Outfit controller. `nodes` is the frog's node map (three.js names: FootL...).
 * Call setEffect(effect | null) whenever the playlist world changes and
 * update(dt) every frame; soleLift tells the full-body frog how far to stand up.
 */
export function createFrogOutfits({ THREE, nodes, uniforms, load, stylise = m => m, reduced = () => false, onLoaded = () => {}, textureAnisotropy = 1 }) {
  const mascot = nodes.Mascot;
  if (!mascot) return null;
  mascot.updateWorldMatrix(true, true);
  const mascotInverse = mascot.matrixWorld.clone().invert();
  // Rest frames (Mascot-relative) of every node an accessory may ride on. The
  // bust has no torso or arm bones, so chest, hip and arm pieces ride its shirt instead.
  const restInverse = new Map();
  for (const name of ['HeadSquash', 'FootL', 'FootR', 'ThighL', 'ShinL', 'ThighR', 'ShinR', 'Chest', 'Pelvis', 'UpperArmR', 'ForearmR', 'HandR', 'UpperArmL', 'ForearmL', 'Base']) {
    const node = nodes[name];
    if (node) restInverse.set(name, mascotInverse.clone().multiply(node.matrixWorld).invert());
  }
  const FALLBACK = { Chest: 'Base', Pelvis: 'Base', UpperArmR: 'Base', ForearmR: 'Base', HandR: 'Base', UpperArmL: 'Base', ForearmL: 'Base' };
  // Torso-fitted pieces come in one variant per frog body (extras.body); keep the
  // set made for this frog's shirt: the tailored review jacket or the wide bell.
  const halfWidth = nodes.Base?.geometry?.userData?.fabricHalfWidth;
  const body = Number.isFinite(halfWidth) && halfWidth < 1.02 ? 'tailored' : 'wide';
  if (uniforms.uFabricBodyWide) uniforms.uFabricBodyWide.value = body === 'wide' ? 1 : 0;
  const headMount = new THREE.Group();
  headMount.name = 'OutfitHeadMount';
  nodes.HeadSquash?.add(headMount);

  const outfits = new Map();
  const loadingEffects = new Set(), warmedEffects = new Set(), warmingEffects = new Set(), failedEffects = new Map();
  let loaded = false;
  let wanted = null, shown = null, pop = 0, phase = 'idle';
  let spin = 0;
  let displayedOutfit = null, displayedScale = 0, displayedSpin = 0;
  const fabric = { wanted: null, shown: null };
  const scratch = new THREE.Matrix4(), toCenter = new THREE.Matrix4(), fromCenter = new THREE.Matrix4();
  const scaleM = new THREE.Matrix4(), spinM = new THREE.Matrix4();

  let printReady = false;
  function ensurePrint() {
    if (printReady) return;
    printReady = true;
    const canvas = drawMulePatches(globalThis.document);
    if (!canvas) return;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    uniforms.uFabricPrint.value = texture;
  }

  function applyFabric(effect) {
    const spec = effect ? FABRIC_STYLES[effect] : null;
    if (effect === 'flat-sunshine') ensurePrint();
    fabric.shown = effect && spec ? effect : null;
    uniforms.uFabricStyle.value = spec ? spec.style : 0;
    if (spec) {
      uniforms.uFabricA.value.set(spec.a);
      uniforms.uFabricB.value.set(spec.b);
      uniforms.uFabricC.value.set(spec.c);
      uniforms.uFabricD.value.set(spec.d);
    }
  }

  function applyNow(effect) {
    shown = effect; pop = effect ? 1 : 0; phase = 'idle';
    applyFabric(effect);
    uniforms.uFabricMix.value = effect ? 1 : 0;
    show(outfits.get(effect), pop);
  }

  // `onLoaded` may return a promise that settles once the shaders are compiled.
  // Hold the pop-in until then so the first frame of a new outfit cannot stall
  // in the middle of the animation.
  function warm(effect) {
    if (!effect || !outfits.has(effect) || warmedEffects.has(effect) || warmingEffects.has(effect)) return;
    warmingEffects.add(effect);
    Promise.resolve(onLoaded(effect)).catch(() => {}).then(() => {
      warmingEffects.delete(effect);
      warmedEffects.add(effect);
      if (wanted === effect && reduced()) applyNow(effect);
    });
  }

  function retryLater(effect) {
    const failures = (failedEffects.get(effect) || 0) + 1;
    failedEffects.set(effect, failures);
    if (failures === 1 && wanted === effect) {
      setTimeout(() => { if (wanted === effect && !outfits.has(effect)) ensureLoaded(effect); }, 1000);
    }
  }

  function prepare(effect, gltf) {
    gltf.scene.updateMatrixWorld(true);
    const group = [...gltf.scene.children].find(node => node.name === `Outfit_${effect}`);
    if (!group) return false;
    applyColorMapAnisotropy(group, textureAnisotropy);
    const pieces = [];
    for (const child of [...group.children]) {
      if (child.userData?.body && child.userData.body !== body) continue;
      let target = child.name.split('__')[0];
      if (!nodes[target] && FALLBACK[target]) target = FALLBACK[target];
      const parent = target === 'HeadSquash' ? headMount : nodes[target];
      const inverse = restInverse.get(target);
      if (!parent || !inverse) continue; // e.g. sandals on the bust (no feet)
      child.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
        mesh.material = stylise(mesh.material, mesh.name);
      });
      const box = new THREE.Box3().setFromObject(child);
      const center = box.getCenter(new THREE.Vector3());
      child.matrixAutoUpdate = false;
      child.visible = false;
      parent.add(child);
      pieces.push({ mesh: child, base: inverse, center, top: box.max.y, spin: /Halo|Drops/.test(child.name) });
    }
    // Spinning pieces (the Shinsu halo and its droplets) turn about one shared axis.
    const hub = pieces.find(p => /Halo/.test(p.mesh.name))?.center;
    for (const piece of pieces) if (piece.spin) piece.spinCenter = hub || piece.center;
    const top = Math.max(HEAD_TOP, ...pieces.map(p => p.top));
    outfits.set(effect, { pieces, lift: Number(group.userData?.geta_lift) || 0, headroom: top - HEAD_TOP,
      hasSpin: pieces.some(piece => piece.spin) });
    loaded = true;
    failedEffects.delete(effect);
    return true;
  }

  function ensureLoaded(effect) {
    if (!effect || typeof load !== 'function') return;
    if (outfits.has(effect)) { warm(effect); return; }
    if (loadingEffects.has(effect)) return;
    loadingEffects.add(effect);
    load(outfitUrl(effect), gltf => {
      loadingEffects.delete(effect);
      if (!prepare(effect, gltf)) { retryLater(effect); return; }
      if (wanted === effect) {
        if (reduced()) applyNow(effect);
        warm(effect);
      }
    }, () => {
      loadingEffects.delete(effect);
      retryLater(effect);
    });
  }

  function place(piece, scale) {
    const { mesh, base, center } = piece;
    scratch.copy(base);
    if (piece.spin) {
      const hub = piece.spinCenter;
      scratch.multiply(toCenter.makeTranslation(hub.x, hub.y, hub.z))
        .multiply(spinM.makeRotationY(spin))
        .multiply(fromCenter.makeTranslation(-hub.x, -hub.y, -hub.z));
    }
    scratch.multiply(toCenter.makeTranslation(center.x, center.y, center.z))
      .multiply(scaleM.makeScale(scale, scale, scale))
      .multiply(fromCenter.makeTranslation(-center.x, -center.y, -center.z));
    mesh.matrix.copy(scratch);
    mesh.matrixWorldNeedsUpdate = true;
  }

  function show(outfit, scale) {
    const next = scale > 0.001 && outfit ? outfit : null;
    const changed = displayedOutfit !== next;
    if (changed) {
      for (const piece of displayedOutfit?.pieces ?? []) piece.mesh.visible = false;
      displayedOutfit = next;
      for (const piece of next?.pieces ?? []) piece.mesh.visible = true;
    }
    if (!next || (!changed && scale === displayedScale && (!next.hasSpin || spin === displayedSpin))) return;
    for (const piece of next.pieces) {
      if (changed || scale !== displayedScale || piece.spin) place(piece, scale);
    }
    displayedScale = scale;
    displayedSpin = spin;
  }

  return {
    get effect() { return shown; },
    get loaded() { return loaded; },
    get body() { return body; },
    get fabric() { return { shown: fabric.shown, wanted: fabric.wanted, mix: uniforms.uFabricMix.value, style: uniforms.uFabricStyle.value }; },
    /** World-space-independent sole lift (Mascot units) for the full-body frog. */
    get soleLift() {
      const outfit = shown ? outfits.get(shown) : null;
      return outfit?.lift && nodes.FootL ? outfit.lift * Math.min(1, pop) : 0;
    },
    get needsDamask() { return fabric.shown === 'chowder-swirl' && uniforms.uFabricMix.value > 0.001; },
    /** How far (Mascot units) the chosen outfit's headwear rises above the head. */
    get headroom() { return (wanted && outfits.get(wanted)?.headroom) || 0; },
    /** Footwear height (Mascot units) the chosen outfit stands the full-body frog on. */
    get footLift() { return (wanted && nodes.FootL && outfits.get(wanted)?.lift) || 0; },
    preload() { if (wanted) ensureLoaded(wanted); },
    setEffect(effect) {
      wanted = effect && FABRIC_STYLES[effect] ? effect : null;
      fabric.wanted = wanted;
      if (wanted) ensureLoaded(wanted);
      if (reduced()) {
        applyNow(wanted);
        return;
      }
      if (wanted !== shown) phase = shown ? 'out' : 'in';
    },
    update(dt) {
      const instant = reduced();
      // Fabric: fade the current garment style out, swap, fade the next one in.
      const mix = uniforms.uFabricMix;
      if (fabric.shown !== fabric.wanted) {
        mix.value = instant ? 0 : Math.max(0, mix.value - dt / FABRIC_FADE);
        if (mix.value <= 0) applyFabric(fabric.wanted);
      } else if (fabric.shown) {
        mix.value = instant ? 1 : Math.min(1, mix.value + dt / FABRIC_FADE);
      }
      // Accessories: shrink the old outfit away, then pop the new one on.
      if (phase === 'out') {
        pop = instant ? 0 : Math.max(0, pop - dt / POP_OUT);
        if (pop <= 0) { show(null, 0); shown = wanted; phase = shown ? 'in' : 'idle'; }
      }
      if (phase === 'in' && wanted && outfits.has(wanted) && warmedEffects.has(wanted)) {
        shown = wanted;
        pop = instant ? 1 : Math.min(1, pop + dt / POP_IN);
        if (pop >= 1) phase = 'idle';
      }
      const activeOutfit = outfits.get(shown);
      const hasSpin = Boolean(activeOutfit?.hasSpin);
      if (!instant && hasSpin) spin += dt * 0.55;
      // A small overshoot as each piece lands.
      const k = Math.min(1, pop), eased = phase === 'in' && !instant ? 1 - (1 - k) ** 3 + Math.sin(k * Math.PI) * 0.12 : k;
      show(activeOutfit, eased);
      // Hats follow the bust's sip lean (drink-pose.js tilts SipHead, not HeadSquash).
      const sip = nodes.SipHead;
      if (sip && sip.parent === nodes.HeadSquash) {
        headMount.position.copy(sip.position);
        headMount.quaternion.copy(sip.quaternion);
        headMount.scale.copy(sip.scale);
      }
      return phase !== 'idle' || mix.value !== (fabric.shown ? 1 : 0) || hasSpin;
    },
  };
}
