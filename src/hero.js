// The 3D mascot scene, including the frog, vending machine and speech bubble.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { planSip, sipTargets, SipRig } from "./sip.js";
import { SipSound } from "./sound.js";
import { bindGalleryCamera } from './gallery-camera-view.js';
import { currentSectionDrink } from "./site-ui.js";
import { createVendingMachine } from "./vending-machine.js";
import { createSceneLoadProgress } from './scene-load-progress.js';
import { applyColorMapAnisotropy } from './texture-quality.js';
import { fitDrink, anchorShoulders, poseDrink, relaxSipHead } from "./drink-pose.js";
import { createDrinkDiscard } from './drink-discard.js';
import { createButtonReach } from './button-reach.js';
import { createSkeletalFrog, FULL_BODY_LAYOUT, PACE } from './skeletal-frog.js';
import { restoreFrogBlushMasks } from './frog-blush-mask.js';
import { frameMachineControls } from './machine-focus.js';
import { BUBBLE_SHAPE, aimBubbleTail, createBubbleMotion, createBubbleTextDrift, placeBubbleFace, resizeModelBubble } from "./model-bubble.js";
import { bubbleControls, createBubbleAnswerBridge, createNoteInteraction, hasBubbleSelection } from './bubble-interaction.js';
import { createIdleBubbleMeasure, sizeBubbleText } from './bubble-style.js';
import { BUBBLE_INDEX, renderBubbleNote, readingTime } from "./bubble.js";
import { getPlaylistTheme, DEFAULT_FROG_LIGHTING } from './playlist-themes.js';
import {
  createFrogOutfits, bakeFabricZones, fabricUniforms, FABRIC_PART,
  FABRIC_VERTEX_DECL, FABRIC_VERTEX_MAIN, FABRIC_FRAGMENT_DECL, FABRIC_FRAGMENT_APPLY,
} from './frog-outfits.js';

const root = document.querySelector("[data-mascot]");
if (root) boot(root);

function boot(root) {
  const stage = root.querySelector(".mascot-stage");
  const soundBtn = root.querySelector(".mascot-sound");
  const answerHost = root.querySelector('#guideAnswer');
  const noteHost = root.querySelector('#guideNote');
  const askBar = root.querySelector('[data-ask-bar]');
  const companionFooter = root.querySelector('.companion-footer');
  const noteText = noteHost.querySelector('.speech-note-text');
  const noteInteraction = createNoteInteraction(noteHost, moveBubbleCard);
  const measureIdle = createIdleBubbleMeasure(noteHost);
  const bubbleMotion = createBubbleMotion();
  const textDrift = createBubbleTextDrift();
  const bubbleMeshes = [];
  let answerBridge = null, suspendedBubble = null;
  let mobileBubbleFace, speechLayout, drawnSpeech, noteCard, fontRevision = 0;
  let contextLost = false;
  const DEFAULT_MASCOT_GLB = 'assets/mascot-rigged-arm-review.glb';
  const reviewGlbs = new Set([
    'assets/mascot-rigged.glb',
    'assets/mascot-rigged-body-review.glb',
  ]);
  const allowedGlbs = new Set([DEFAULT_MASCOT_GLB, 'assets/mascot.glb', ...reviewGlbs]);
  const params = new URLSearchParams(location.search);
  const requestedGlb = params.get("glb");
  const safeGlb = allowedGlbs.has(requestedGlb) ? requestedGlb : null;
  const modelUrl = safeGlb || root.dataset.mascotGlb || DEFAULT_MASCOT_GLB;
  const loadingMessage = stage.querySelector('.mascot-loading');
  const loadProgress = createSceneLoadProgress(root.querySelector('.crayon-loader'));
  function showSceneFallback() {
    loadProgress.stop();
    root.classList.remove('mascot-ready', 'mascot-model-layout');
    root.classList.add('mascot-fallback');
    if (loadingMessage) loadingMessage.textContent = 'The 3D scene is unavailable. You can still browse the portfolio.';
  }
  const DEBUG = params.has("debug");
  const reduceMQ = matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = reduceMQ.matches || params.get("motion") === "reduce";
  reduceMQ.addEventListener?.("change", (e) => {
    reduced = e.matches;
    if (reduced) settleMotion();
  });

  // ---------------------------------------------------------------- renderer (with graceful fallback)
  const canvas = document.createElement("canvas");
  canvas.className = "mascot-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "3D mascot: a green frog in red cat-eye visor glasses sipping a Yoo-hoo through a straw next to a 3D cartoon speech bubble.");
  let renderer;
  try {
    // Dense displays already sample each CSS pixel at least twice per axis.
    // Keep hardware multisampling for lower-density screens.
    const antialias = (window.devicePixelRatio || 1) < 2;
    renderer = new THREE.WebGLRenderer({ canvas, antialias, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    showSceneFallback();
    console.warn("[mascot] WebGL unavailable", e);
    return;
  }
  loadProgress.rendererReady();
  renderer.debug.checkShaderErrors = DEBUG;
  stage.appendChild(canvas);
  let renderWidth = 1, renderHeight = 1;
  const bufferSize = new THREE.Vector2();
  let appliedDPR = 1;
  // Reallocating the WebGL buffer clears it: it stays blank until drawn again.
  let bufferBlank = false;
  const sizeRenderBuffer = () => {
    // Pixel-ratio changes clear the buffer too. Apply them beside the size
    // change, immediately before drawing, never after a completed frame.
    renderer.getSize(bufferSize);
    if (appliedDPR === dpr && bufferSize.x === renderWidth && bufferSize.y === renderHeight) return;
    renderer.setDrawingBufferSize(renderWidth, renderHeight, dpr);
    appliedDPR = dpr;
    bufferBlank = true;
  };
  const draw = () => {
    if (!canDrawScene()) return;
    sizeRenderBuffer();
    syncBubbleSurface();
    renderer.render(scene, camera);
    bufferBlank = false;
  };
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x000000, 0);
  const textureAnisotropy = Math.max(1, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  let dpr = 1, dprCeiling = 0;

  const scene = new THREE.Scene();
  const baseFov = 32;
  const camera = new THREE.PerspectiveCamera(baseFov, 1, 0.5, 60);
  scene.environmentIntensity = 0.50;
  function prepareStudio() {
    if (!contextLost && !scene.environment) scene.environment = makeStudioEnv(renderer);
  }

  // key / fill / rims: fixed to the world, so highlights stay put while the head turns
  const key = new THREE.DirectionalLight(0xfff3e6, 2.1); key.position.set(-3.6, 4.6, 5.2);
  const fillLight = new THREE.DirectionalLight(0xdde8ff, 0.38); fillLight.position.set(5.2, 1.3, 4.6);
  const rim = new THREE.DirectionalLight(0xffffff, 1.6); rim.position.set(2.8, 3.6, -4.6);
  const rimL = new THREE.DirectionalLight(0xf0fff0, 0.95); rimL.position.set(-3.4, 2.6, -3.8);
  scene.add(key, fillLight, rim, rimL);

  // ---------------------------------------------------------------- shared shader uniforms
  const fallbackDamaskTex = (() => {
    const tex = new THREE.DataTexture(new Uint8Array([194, 44, 152, 255]), 1, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  })();
  const U = {
    uTime: { value: 0 },
    uRimColor: { value: new THREE.Color(0xeaffd8) },
    uBlush: { value: 0 },
    uBlushColor: { value: new THREE.Color(0xff3870) },
    uTop: { value: 0 },
    uFlow: { value: 0 },
    uSputter: { value: 0 },
    uDamask: { value: fallbackDamaskTex },
    uDamaskTile: { value: new THREE.Vector2(170, 133) },
    uDamaskOffset: { value: new THREE.Vector2(0, 0) },
    uDamaskMix: { value: 0 },
    // Per-playlist garment styling on the frog's shirt, sleeves and shorts (frog-outfits.js).
    ...fabricUniforms(THREE),
  };

  const WORLD_PROP_NAMES = {
    'slap-vinyl': 'Prop_slap_vinyl',
    'ooo-dusk': 'Prop_ooo_dusk',
    'chowder-swirl': 'Prop_chowder_swirl',
    'last-call': 'Prop_last_call',
    'transmutation': 'Prop_transmutation',
    'flat-sunshine': 'Prop_flat_sunshine',
    'tv-left-on': 'Prop_tv_left_on',
    'castle-baile': 'Prop_castle_baile',
  };
  // The five-point mesh fits a sphere of radius .39 at every spin angle.
  const powerStar = { radius: .39, roofHover: .89, bob: .04 };
  // Props share a section placement but have individual positions at home.
  const WORLD_PROP_LAYOUT = {
    'slap-vinyl':     { home: 'frog-left',     homeScale: 1.28, homeRotY: 0.28,  sectionY: 0.0,  sectionScale: 0.98 },
    'ooo-dusk':       { home: 'frog-left-air', homeScale: 1.24, homeRotY: 0.18,  homeY: 2.35, sectionY: 2.18, sectionScale: 0.96 },
    'chowder-swirl':  { home: 'frog-left-air', homeScale: 1.24, homeRotY: 0.14,  homeY: 2.08, homeOffset: 1.98, sectionY: 1.88, sectionScale: 0.98 },
    'last-call':      { home: 'frog-left',     homeScale: 1.32, homeRotY: 0.22,  homeOffset: 2.02, sectionY: 0.0,  sectionScale: 0.94 },
    'transmutation':  { home: 'frog-left',     homeScale: 1.34, homeRotY: 0.26,  sectionY: 0.0,  sectionScale: 1.02 },
    'flat-sunshine':  { home: 'frog-left-air', homeScale: 1.22, homeRotY: 0.20,  homeY: 2.08, homeOffset: 2.04, sectionY: 1.88, sectionScale: 0.98 },
    'tv-left-on':     { home: 'frog-left',     homeScale: 1.36, homeRotY: 0.24,  sectionY: 0.0,  sectionScale: 1.04 },
    'castle-baile':   { home: 'roof',          homeScale: 1.08, homeRotY: -0.10, sectionY: 0.0,  sectionScale: 0.96 },
  };
  const WORLD_PROP_BASE = 'assets/world-props/';
  const worldProps = {
    anchor: new THREE.Group(),
    loaded: false,
    loading: false,
    items: new Map(),
    objects: new Map(),
    parts: new Map(),
    activeEffect: null,
    damaskTarget: 0,
    damaskLoaded: false,
    loadingEffects: new Set(),
    compilingEffects: new Set(),
    compiledEffects: new Set(),
    failedEffects: new Map(),
    epoch: 0,
    popScale: 0,
    cabinetTopY: 2.80,
    boxMeasured: false,
  };
  worldProps.anchor.name = 'PlaylistWorldProps';
  worldProps.anchor.visible = false;
  scene.add(worldProps.anchor);

  function ensureChowderDamaskTexture() {
    if (worldProps.damaskLoaded) return;
    worldProps.damaskLoaded = true;
    const texLoader = new THREE.TextureLoader();
    texLoader.load('assets/chowder-pattern.webp', tex => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      U.uDamask.value = tex;
      if (state.ready && !state.running && !contextLost) draw();
    }, undefined, () => {
      worldProps.damaskLoaded = false;
    });
  }

  const cabinetWorldPosition = new THREE.Vector3(), cabinetWorldScale = new THREE.Vector3();
  let outfitController = null;

  function prepareWorldProp(effect, obj) {
    applyColorMapAnisotropy(obj, textureAnisotropy);
    obj.traverse(child => {
      if (!child.isMesh) return;
      child.frustumCulled = false;
      if (child.material?.name === 'ChowderDamaskMat') {
        // The Chowder stew pot's enamel wears the same screen-locked damask as the frog's plum top.
        child.material = stylised(new THREE.MeshStandardMaterial({
          color: 0xffffff, roughness: 0.48, metalness: 0, envMapIntensity: 0.25,
        }), { wrap: 0.42, rim: 0.24, rimColor: 0xffb6e0, damask: true });
      } else if (child.material?.transparent && child.material.opacity < 0.9) {
        child.material.depthWrite = false;
      }
    });
    obj.visible = false;
    worldProps.anchor.add(obj);
    worldProps.objects.set(effect, obj);
    worldProps.parts.set(effect, {
      star: obj.getObjectByName('N64PowerStar'),
      bb: obj.getObjectByName('BongBong'),
      lh: obj.getObjectByName('KhunLighthouse'),
      fork: obj.getObjectByName('ChowderFork'),
      knife: obj.getObjectByName('ChowderKnife'),
    });
  }

  function activateWorldProp(effect) {
    const obj = worldProps.objects.get(effect);
    if (!obj) return;
    worldProps.items.set(effect, obj);
    worldProps.loaded = true;
    applyActiveWorldProp();
    if (state.ready && !contextLost) start();
  }

  function compileWorldProp(effect) {
    const obj = worldProps.objects.get(effect);
    if (!obj) return;
    if (worldProps.compiledEffects.has(effect)) {
      if (worldProps.activeEffect === effect) activateWorldProp(effect);
      return;
    }
    if (worldProps.compilingEffects.has(effect)) return;
    worldProps.compilingEffects.add(effect);
    worldProps.loading = true;
    const epoch = worldProps.epoch;
    precompile(obj).then(() => {
      worldProps.compilingEffects.delete(effect);
      if (epoch !== worldProps.epoch) return;
      worldProps.compiledEffects.add(effect);
      worldProps.loading = worldProps.loadingEffects.size > 0 || worldProps.compilingEffects.size > 0;
      if (!contextLost && worldProps.activeEffect === effect) activateWorldProp(effect);
    });
  }

  function retryWorldProp(effect) {
    const failures = (worldProps.failedEffects.get(effect) || 0) + 1;
    worldProps.failedEffects.set(effect, failures);
    if (failures !== 1) return;
    setTimeout(() => {
      if (!contextLost && worldProps.activeEffect === effect && !worldProps.objects.has(effect)) ensureWorldProp(effect);
    }, 1000);
  }

  function ensureWorldProp(effect) {
    const nodeName = WORLD_PROP_NAMES[effect];
    if (!nodeName) return;
    if (worldProps.items.has(effect)) return;
    if (worldProps.objects.has(effect)) {
      if (worldProps.activeEffect === effect) compileWorldProp(effect);
      return;
    }
    if (worldProps.loadingEffects.has(effect)) return;
    worldProps.loadingEffects.add(effect);
    worldProps.loading = true;
    loader.load(`${WORLD_PROP_BASE}${effect}.glb`, gltf => {
      worldProps.loadingEffects.delete(effect);
      worldProps.loading = worldProps.loadingEffects.size > 0 || worldProps.compilingEffects.size > 0;
      if (worldProps.objects.has(effect)) return;
      const obj = gltf.scene.getObjectByName(nodeName);
      if (!obj) { retryWorldProp(effect); return; }
      prepareWorldProp(effect, obj);
      worldProps.failedEffects.delete(effect);
      if (worldProps.activeEffect === effect) compileWorldProp(effect);
    }, undefined, () => {
      worldProps.loadingEffects.delete(effect);
      worldProps.loading = worldProps.loadingEffects.size > 0 || worldProps.compilingEffects.size > 0;
      retryWorldProp(effect);
    });
  }

  function applyActiveWorldProp() {
    const effect = worldProps.activeEffect;
    for (const [key, obj] of worldProps.items.entries()) {
      obj.visible = key === effect;
      if (obj.visible) {
        obj.position.set(0, 0, 0);
        obj.rotation.set(0, 0, 0);
      }
    }
    if (!effect || !worldProps.items.has(effect)) {
      worldProps.popScale = 0;
      worldProps.anchor.visible = false;
      return;
    }
    worldProps.popScale = reduced ? 1 : 0.01;
  }

  const musicLightTarget = {
    rim: new THREE.Color(DEFAULT_FROG_LIGHTING.rim),
    rimL: new THREE.Color(DEFAULT_FROG_LIGHTING.rimL),
    fill: new THREE.Color(DEFAULT_FROG_LIGHTING.fill),
    fresnel: new THREE.Color(DEFAULT_FROG_LIGHTING.fresnel),
    dirty: false,
  };
  function syncMusicLighting(theme, immediate = false) {
    const src = theme || DEFAULT_FROG_LIGHTING;
    const nextEffect = theme?.effect || null;
    const effectChanged = worldProps.activeEffect !== nextEffect;
    worldProps.activeEffect = nextEffect;
    worldProps.damaskTarget = nextEffect === 'chowder-swirl' ? 1 : 0;
    if (nextEffect === 'chowder-swirl') ensureChowderDamaskTexture();
    outfitController?.setEffect(nextEffect);
    if (nextEffect) ensureWorldProp(nextEffect);
    if (effectChanged) {
      holdQuality();
      applyActiveWorldProp();
      if (state.ready) requestResize();
    }
    musicLightTarget.rim.set(src.rim || DEFAULT_FROG_LIGHTING.rim);
    musicLightTarget.rimL.set(src.rimL || DEFAULT_FROG_LIGHTING.rimL);
    musicLightTarget.fill.set(src.fill || DEFAULT_FROG_LIGHTING.fill);
    musicLightTarget.fresnel.set(src.fresnel || DEFAULT_FROG_LIGHTING.fresnel);
    if (immediate || reduced) {
      rim.color.copy(musicLightTarget.rim);
      rimL.color.copy(musicLightTarget.rimL);
      fillLight.color.copy(musicLightTarget.fill);
      U.uRimColor.value.copy(musicLightTarget.fresnel);
      U.uDamaskMix.value = worldProps.damaskTarget;
      worldProps.popScale = nextEffect ? 1 : 0;
      musicLightTarget.dirty = false;
      if (state.ready && !state.running && !contextLost) draw();
    } else {
      musicLightTarget.dirty = true;
      if (state.ready) start();
    }
  }
  window.addEventListener('portfolio-music-theme', event => {
    const detail = event?.detail;
    syncMusicLighting(detail?.themeEnabled ? detail.theme : null);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    // Existing scene resources re-upload automatically; re-warm the active
    // world's prop so its first restored frame does not compile in view.
    queueMicrotask(() => {
      worldProps.epoch++;
      worldProps.items.clear();
      worldProps.compiledEffects.clear();
      worldProps.compilingEffects.clear();
      const effect = worldProps.activeEffect;
      applyActiveWorldProp();
      if (!effect) return;
      if (worldProps.objects.has(effect)) compileWorldProp(effect);
      else ensureWorldProp(effect);
    });
  });

  // ---------------------------------------------------------------- Speech bubble
  let resizePending = false, resizeRequest = 0;
  function requestResize() {
    resizePending = true;
    if (resizeRequest) return;
    resizeRequest = requestAnimationFrame(() => {
      resizeRequest = 0;
      if (!scenePresented || contextLost) return;
      resize(false);
      // A normal frame consumes this first; a stopped scene still gets one
      // correctly sized frame for a changed card, without starting animation.
      if (!state.running) tick(0, performance.now());
    });
  }
  const bubble = {
    mode: 'about',
    aboutIdx: 0,
    tabKey: null,
    tabIdx: 0,
    timer: 0,
    showDur: readingTime(BUBBLE_INDEX.about[0]),
    currentCard: BUBBLE_INDEX.about[0],
  };

  function setBubbleCard(card, extra = 0) {
    bubble.currentCard = card;
    bubble.showDur = card.thinking ? Infinity : readingTime(card) + extra;
    bubble.timer = 0;
    requestResize();
  }

  const state = {
    ready: false, running: false, visible: true, inView: true,
    nodes: {}, morphs: {}, heldStrawLiquid: null,
    track: { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, roll: { x: 0, v: 0 } },
    pointer: { x: 0, y: 0, has: false, touch: false, last: -1e9 },
    sip: null, sipT: 0, ei: 0, rig: new SipRig(), nextIdleSip: 4 + Math.random() * 3, lastSipEnd: -10,
    level: 1, empty: false, clicks: [], queued: null, hoverBox: false, hoverBubble: false, gripBlend: 0,
    eye: new THREE.Vector3(), rest: {}, t: 0, bubble, cameraShift: new THREE.Vector2(),
  };
  const sound = new SipSound();
  let sharedLiquidMat = null, sharedStrawMat = null, sharedGlassMat = null, sharedCanAluMat = null;
  const sharedPlasticMats = new Map();
  const readingSection = () => root.dataset.view === 'section';
  const machineFocus = { active: false, amount: 0, from: 0, time: 0 };
  const focusButton = document.createElement('button');
  focusButton.type = 'button'; focusButton.className = 'machine-focus'; focusButton.hidden = true;
  focusButton.textContent = 'Choose a drink'; focusButton.setAttribute('aria-pressed', 'false');
  stage.appendChild(focusButton);
  const focusSeenKey = 'portfolio.machineFocusSeen';
  let focusSeen = false;
  try { focusSeen = window.sessionStorage.getItem(focusSeenKey) === 'true'; } catch {}
  focusButton.classList.toggle('is-pulsing', !focusSeen);
  function acknowledgeMachineFocus() {
    if (focusSeen) return;
    focusSeen = true;
    focusButton.classList.remove('is-pulsing');
    try { window.sessionStorage.setItem(focusSeenKey, 'true'); } catch {}
  }
  function setMachineFocus(active, immediate = reduced || contextLost) {
    machineFocus.active = active;
    machineFocus.from = machineFocus.amount;
    machineFocus.time = 0;
    if (immediate) { machineFocus.amount = active ? 1 : 0; machineFocus.from = machineFocus.amount; }
    vending.setControlFocus(active || machineFocus.amount > 0);
    focusButton.textContent = active ? 'Show whole machine' : 'Choose a drink';
    focusButton.setAttribute('aria-pressed', String(active));
    if (state.ready) { requestResize(); start(); }
  }
  focusButton.addEventListener('click', () => {
    if (vending.busy) return;
    acknowledgeMachineFocus();
    setMachineFocus(!machineFocus.active);
  });
  stage.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && machineFocus.active) {
      event.preventDefault(); event.stopPropagation();
      setMachineFocus(false); focusButton.focus({ preventScroll: true });
    }
  });
  let updateShoulders = () => {};
  let buttonReach;
  const discard = createDrinkDiscard({ scene, camera, state, onRestored() {
    state.heldStrawLiquid = null;
    freshDrink(); state.nextIdleSip = state.t + 1.8;
    // Full body: the original carton returns into the relaxed hand and grows
    // in briefly while the arms lift it into the hold, instead of popping in.
    if (state.skeletal && !reduced) { state.cartonArrival = 0; state.nodes.DrinkRig?.scale.setScalar(.55); }
  } });
  function endCartonArrival() {
    if (state.cartonArrival === null || state.cartonArrival === undefined) return;
    state.cartonArrival = null; state.nodes.DrinkRig?.scale.setScalar(1);
  }

  function actionFraming(key) {
    const N = state.nodes;
    const previous = ['Mascot', 'HeadTrack', 'HeadSquash', 'DrinkRig'].map(name => {
      const node = N[name], rest = state.rest[name];
      const entry = { node, p: node.position.clone(), q: node.quaternion.clone(), s: node.scale.clone() };
      node.position.copy(rest.p); node.quaternion.copy(rest.q); node.scale.copy(rest.s);
      return entry;
    });
    N.Mascot.updateWorldMatrix(true, true);
    const contact = vending.contact(key);
    const stance = buttonReach.planStance(vending.contacts().map(entry => entry.point), contact.point, contact.normal);
    const delta = stance.delta.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(N.Mascot.parent.matrixWorld));
    const visibleBounds = object => {
      object.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3();
      object.traverseVisible(node => {
        if (!node.isMesh) return;
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
        bounds.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld));
      });
      return bounds;
    };
    const body = visibleBounds(N.Mascot);
    // Framing follows the same eased approach as the body. At full reach it
    // frames the actual meeting point, excluding the hidden bubble/library
    // and the frog's now-empty starting position.
    const envelopes = [body.translate(delta), visibleBounds(vending.nodes.VendingMachine)];
    let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
    for (const envelope of envelopes) for (const x of [envelope.min.x, envelope.max.x]) for (const y of [envelope.min.y, envelope.max.y]) for (const z of [envelope.min.z, envelope.max.z]) {
      const point = new THREE.Vector3(x, y, z).project(camera);
      const px = (point.x + camera.projectionMatrix.elements[8]) / camera.zoom;
      const py = (point.y + camera.projectionMatrix.elements[9]) / camera.zoom;
      left = Math.min(left, px); right = Math.max(right, px);
      bottom = Math.min(bottom, py); top = Math.max(top, py);
    }
    for (const { node, p, q, s } of previous) { node.position.copy(p); node.quaternion.copy(q); node.scale.copy(s); }
    N.Mascot.updateWorldMatrix(true, true);
    const zoom = Math.min(1, 1.84 / (right - left), 1.84 / (top - bottom));
    return { zoom, shift: new THREE.Vector2((left + right) * zoom / 2, (bottom + top) * zoom / 2), stance };
  }

  const camProjCache = { zoom: NaN, sx: NaN, sy: NaN, aspect: NaN, fov: NaN };
  function applyCameraPresentation(force = false) {
    const sx = state.cameraShift.x, sy = state.cameraShift.y;
    if (!force && camProjCache.zoom === camera.zoom && camProjCache.sx === sx && camProjCache.sy === sy && camProjCache.aspect === camera.aspect && camProjCache.fov === camera.fov) return;
    camProjCache.zoom = camera.zoom; camProjCache.sx = sx; camProjCache.sy = sy; camProjCache.aspect = camera.aspect; camProjCache.fov = camera.fov;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] = sx;
    camera.projectionMatrix.elements[9] = sy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  // ---------------------------------------------------------------- load
  const loader = new GLTFLoader();
  bindGalleryCamera(document.getElementById('photoGalleryTrigger'), loader, () => reduced);
  loader.setMeshoptDecoder(MeshoptDecoder);
  // A shader compiled on first use blocks the page for 250-500 ms per program on some GPUs
  // (ANGLE on Direct3D 11). Everything a visitor can summon later (props, outfits, the
  // restyled drink the frog holds) is compiled ahead of time instead. The promise settles
  // when the GPU is done, or after a short cap so nothing waits on a slow driver. Production
  // also skips the blocking error-log query three.js makes on each program's first use.
  const whenIdle = fn => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200));
  async function precompile(object, timeout = 1500) {
    if (!object || contextLost || !renderer.compileAsync) return;
    let timer;
    try {
      prepareStudio();
      const compiled = renderer.compileAsync(object, camera, scene);
      await Promise.race([compiled, new Promise(resolve => { timer = setTimeout(resolve, timeout); })]);
    } catch (error) {
      if (DEBUG && !contextLost) console.warn('[mascot] shader warm-up skipped', error);
    } finally {
      clearTimeout(timer);
    }
  }
  let cabinetSettled = false, bubbleSettled = false, scenePresented = false;
  const bootShaders = new Set();
  function prepareBootPart(name, part) {
    loadProgress.decoded(name);
    if (!part || !renderer.compileAsync || contextLost) {
      loadProgress.settled(name);
      return;
    }
    // compileAsync also visits hidden descendants. Collect just the visible surfaces,
    // sharing geometry, materials and skeletons with the actual first-frame meshes.
    const surfaces = new THREE.Group();
    part.traverseVisible(node => { if (node.isMesh) surfaces.add(node.clone(false)); });
    const job = precompile(surfaces, 6000);
    bootShaders.add(job);
    job.then(() => {
      if (!bootShaders.delete(job)) return;
      loadProgress.settled(name);
      revealScene();
    });
  }
  function canDrawScene() {
    return state.ready && cabinetSettled && bubbleSettled && !contextLost && !bootShaders.size;
  }
  // Asset completion order is unrelated to a usable first frame. Keep native
  // navigation in place until all scene dependencies have settled and the
  // final camera, initial pose and projected controls have actually rendered.
  let firstPresentation = true;
  function revealScene() {
    if (scenePresented || !canDrawScene()) return;
    prepareStudio();
    // Measure the bubble with its final padding before drawing the first frame.
    root.classList.add('mascot-model-layout');
    const previousFocus = document.activeElement;
    const keyboardTarget = vending.setFallback(false);
    resize(false);
    holdQuality();
    scenePresented = true;
    if (firstPresentation) {
      firstPresentation = false;
      const drink = currentSectionDrink();
      if (drink) window.__mascot?.vend(drink, { immediate: true });
    }
    tick(0, performance.now());
    loadProgress.presented();
    root.classList.remove('mascot-fallback');
    root.classList.add('mascot-ready');
    // On first load the home menu has just disappeared and the cabinet keys
    // only became focusable when resize projected them onto the finished frame.
    if (keyboardTarget && document.activeElement !== keyboardTarget && !keyboardTarget.disabled &&
        (document.activeElement === previousFocus || document.activeElement === document.body)) {
      keyboardTarget.focus({ preventScroll: true });
    }
    start();
    whenIdle(precompileServedDrinks);
  }
  const vending = createVendingMachine({
    scene, camera, loader, stage, deferPresentation: true, reduced: () => reduced,
    textureAnisotropy,
    onProgress: event => loadProgress.transferred('cabinet', event),
    onReady() {
      cabinetSettled = true;
      prepareBootPart('cabinet', vending.nodes.VendingMachine);
      revealScene();
    },
    onError() {
      cabinetSettled = true;
      loadProgress.settled('cabinet');
      revealScene();
    },
  });
  // Load the compact bubble alongside the frog and cabinet for the first frame.
  loader.load('assets/mobile-bubble.glb', gltf => {
    gltf.scene.traverse(node => {
      state.nodes[node.name] = node;
      if (node.isMesh) {
        node.frustumCulled = false;
        bubbleMeshes.push(node);
      }
      if (node.name === 'MobileBubbleFrame') {
        node.material.color.set('#121115');
        node.material.roughness = .42;
        node.material.envMapIntensity = .22;
      }
    });
    mobileBubbleFace = state.nodes.MobileBubbleFace;
    mobileBubbleFace.material = new THREE.MeshBasicMaterial({ color: '#fffdf8', toneMapped: false });
    scene.add(camera);
    camera.add(state.nodes.MobileBubbleRig);
    bubbleSettled = true;
    prepareBootPart('bubble', state.nodes.MobileBubbleRig);
    if (scenePresented) resize(); else revealScene();
  }, event => loadProgress.transferred('bubble', event), error => {
    console.warn('[mascot] compact bubble unavailable', error);
    bubbleSettled = true;
    loadProgress.settled('bubble');
    revealScene();
  });
  function loadMascot(url) {
    loader.load(url, (gltf) => {
      setup(gltf.scene, gltf.animations);
      state.ready = true;
      prepareBootPart('model', state.nodes.Mascot);
      revealScene();
    }, event => loadProgress.transferred('model', event), (err) => {
      // A bookmarked local preview can point to a rig absent from Pages.
      if (reviewGlbs.has(url)) {
        loadMascot(DEFAULT_MASCOT_GLB);
        return;
      }
      console.warn("[mascot] model failed to load", err);
      showSceneFallback();
      vending.setFallback(true); focusButton.hidden = true;
      stage.classList.remove('has-machine-focus');
    });
  }
  loadMascot(modelUrl);

  // Let the browser start all three asset requests and present the native controls
  // before generating the studio reflections. A cached asset can prepare them first.
  setTimeout(prepareStudio, 0);

  function setup(model, animations = []) {
    scene.add(model);
    applyColorMapAnisotropy(model, textureAnisotropy);
    const N = state.nodes;
    model.traverse((o) => {
      N[o.name] = o;
      if (o.isMesh) {
        o.frustumCulled = false;
        if (o.morphTargetDictionary) {
          for (const [name, idx] of Object.entries(o.morphTargetDictionary)) {
            (state.morphs[name] ||= []).push([o, idx]);
          }
        }
      }
    });
    if (N.Skeleton?.userData.rig_version === 'frog-rig-1.1') restoreFrogBlushMasks(N);
    const label = N.Box?.material?.map || null;
    if (label) label.colorSpace = THREE.SRGBColorSpace;

    const isPolishedFrog = Boolean(N.Mascot?.userData?.polishedBustSurfaces || N.Lips?.userData?.lipExpressions || N.Hand?.userData?.palmHull);
    const skin = stylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: isPolishedFrog ? 0.58 : 0.62, metalness: 0 }), { blush: true, wrap: isPolishedFrog ? 0.44 : 0.42 });
    const lip = stylised(new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: isPolishedFrog ? 0xfbf3ee : 0xe8e0dc,
      roughness: isPolishedFrog ? 0.60 : 0.68,
      metalness: 0,
      envMapIntensity: isPolishedFrog ? 0.42 : 0.6,
    }), { wrap: isPolishedFrog ? 0.56 : 0.42, rim: isPolishedFrog ? 0.14 : 0.1, rimColor: isPolishedFrog ? 0xffd7b5 : 0xffd2a8 });
    const frame = stylised(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.55, clearcoatRoughness: 0.12 }), { wrap: 0.3, rim: 0.1 });
    const lens = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.95 });
    // Shirt, sleeves and shorts each get their own material instance so the
    // playlist fabric shader knows which garment it is drawing.
    const garment = part => stylised(new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: isPolishedFrog ? 0.86 : 0.42,
      metalness: 0,
      envMapIntensity: isPolishedFrog ? 0.24 : 1.0,
    }), { wrap: isPolishedFrog ? 0.36 : 0.2, rim: isPolishedFrog ? 0.28 : 0.22, rimColor: isPolishedFrog ? 0xcad9f7 : 0xbfd0ff, fabric: part });
    const base = garment(FABRIC_PART.body), sleeves = garment(FABRIC_PART.sleeves);
    const shorts = isPolishedFrog
      ? stylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, envMapIntensity: 0.22 }), { wrap: 0.38, rim: 0.24, rimColor: 0xc8d6f0, fabric: FABRIC_PART.shorts })
      : garment(FABRIC_PART.shorts);
    const box = stylised(new THREE.MeshStandardMaterial({ map: label, vertexColors: true, roughness: 0.8, metalness: 0 }), { wrap: 0.3, rim: 0.08 });
    // The arms below the sleeves are the playlist outfit's long sleeves and gloves.
    const hands = stylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: isPolishedFrog ? 0.58 : 0.62, metalness: 0 }),
      { blush: true, wrap: isPolishedFrog ? 0.44 : 0.42, fabric: FABRIC_PART.arms });
    const set = (name, m) => { if (N[name]) N[name].material = m; };
    set("Head", skin); set("Hand", hands); set("Lips", lip); set("VisorFrame", frame); set("VisorLenses", lens);
    set("Base", base); set("Sleeves", sleeves); set("Box", box);
    set('Legs', stylised(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: isPolishedFrog ? 0.58 : .62, metalness: 0 }), { blush: false, wrap: isPolishedFrog ? 0.44 : 0.42 }));
    set('Shorts', shorts);
    if (N.BubbleRig) N.BubbleRig.visible = false;

    // liquid + straw (shared shaders reused by both the default Yoo-hoo carton and served straw bottles)
    sharedLiquidMat = liquidMaterial();
    sharedStrawMat = strawMaterial();
    if (N.Liquid) {
      N.Liquid.material = sharedLiquidMat;
      N.Liquid.renderOrder = 1;
      const ex = N.Liquid.userData || {};
      state.tBox = ex.t_box ?? 0.3; state.tMouth = ex.t_mouth ?? 0.93;
    }
    if (N.Straw) { N.Straw.material = sharedStrawMat; N.Straw.renderOrder = 2; }

    // rest transforms
    for (const k of ["Mascot", "HeadTrack", "HeadSquash", "Visor", "Base", "DrinkRig"]) {
      if (N[k]) state.rest[k] = { p: N[k].position.clone(), q: N[k].quaternion.clone(), s: N[k].scale.clone() };
    }
    model.updateMatrixWorld(true);
    // Playlist outfits: bake each garment's bind-pose zones and capture the
    // head/feet rest frames now, before any pose is applied.
    if (N.Mascot) {
      for (const [name, part] of [['Base', FABRIC_PART.body], ['Sleeves', FABRIC_PART.sleeves], ['Shorts', FABRIC_PART.shorts], ['Hand', FABRIC_PART.arms]]) {
        if (N[name]) bakeFabricZones(THREE, N[name], part, N.Mascot);
      }
      outfitController = createFrogOutfits({
        THREE, nodes: N, uniforms: U,
        textureAnisotropy,
        load: (url, onLoad, onError) => loader.load(url, onLoad, undefined, onError),
        stylise: material => material?.name === 'ChowderDamaskMat'
          ? stylised(new THREE.MeshStandardMaterial({
              color: 0xffffff, roughness: 0.78, metalness: 0, envMapIntensity: 0.18,
            }), { wrap: 0.36, rim: 0.16, rimColor: 0xc292df, damask: true })
          : stylised(material, { wrap: 0.36, rim: 0.2, rimColor: 0xf2f5ff }),
        reduced: () => reduced,
        onLoaded: () => precompile(N.Mascot),
      });
      state.outfits = outfitController;
      if (worldProps.activeEffect) outfitController?.setEffect(worldProps.activeEffect);
    }
    state.skeletal = createSkeletalFrog(N, animations);
    if (state.skeletal) { state.groundShadows = createFrogGroundShadows(N); stage.classList.add('full-body'); }
    if (!state.skeletal) {
      updateShoulders = anchorShoulders(N);
      buttonReach = createButtonReach(N);
    }
    if (N.VisorLenses) {
      new THREE.Box3().setFromObject(N.VisorLenses).getCenter(state.eye);
      // The pointer belongs to the whole character. Keep the resting eye
      // height in placement space so looking up or sipping can't bend the tip.
      state.speakerAnchor = state.skeletal ? N.Mascot.worldToLocal(state.eye.clone()) : state.eye.clone();
    }
    // The full-body frog moves around the stage (it stays beside the tray
    // after a selection), so its eyes follow the head bone, not a load-time point.
    if (state.skeletal && N.HeadBone) { N.HeadBone.updateWorldMatrix(true, false); state.eyeLocal = N.HeadBone.worldToLocal(state.eye.clone()); }
  }

  function createFrogGroundShadows(N) {
    const surface = document.createElement('canvas'); surface.width = surface.height = 64;
    const context = surface.getContext('2d');
    const gradient = context.createRadialGradient(32, 32, 3, 32, 32, 31);
    if (gradient) {
      gradient.addColorStop(0, 'rgba(17,31,24,.75)'); gradient.addColorStop(.48, 'rgba(17,31,24,.30)'); gradient.addColorStop(1, 'rgba(17,31,24,0)');
      context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
    }
    const texture = new THREE.CanvasTexture(surface);
    const geometry = new THREE.PlaneGeometry(1, 1);
    const shadows = ['SoleL', 'SoleR'].map(name => {
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: .32, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(geometry, material); mesh.name = `${name}ContactShadow`;
      mesh.rotation.x = -Math.PI / 2; scene.add(mesh); return { name, mesh };
    });
    const point = new THREE.Vector3(), floorPoint = new THREE.Vector3(), scale = new THREE.Vector3();
    return (fade = 1) => {
      // Footwear (geta) lifts the frog's own Ground marker; shadows stay on the real floor.
      const ground = N.Ground.getWorldPosition(floorPoint).y, floor = ground - (state.skeletal?.soleLiftWorld || 0);
      N.Mascot.getWorldScale(scale);
      for (const { name, mesh } of shadows) {
        N[name].getWorldPosition(point);
        const height = Math.max(0, point.y - ground);
        mesh.position.set(point.x, floor + .002, point.z);
        mesh.scale.set(.66 * scale.x + height * .3, .97 * scale.x + height * .3, 1);
        mesh.material.opacity = .32 * fade * Math.exp(-height * 8);
      }
    };
  }

  // ---------------------------------------------------------------- materials
  function stylised(mat, { wrap = 0.42, rim = 0.33, rimColor = null, blush = false, damask = false, fabric = null } = {}) {
    const local = { uWrapLocal: { value: wrap }, uRimLocal: { value: rim }, uRimColorLocal: { value: new THREE.Color(rimColor ?? 0xeaffd8) } };
    // A garment (frog-outfits.js FABRIC_PART) gets the playlist fabric shader,
    // which reads the damask itself; the two options are exclusive.
    const garment = fabric !== null && fabric !== undefined;
    if (garment) { damask = false; local.uFabricPart = { value: fabric }; }
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, local, { uBlush: U.uBlush, uBlushColor: U.uBlushColor });
      if (damask) {
        Object.assign(sh.uniforms, {
          uDamask: U.uDamask, uDamaskTile: U.uDamaskTile,
          uDamaskOffset: U.uDamaskOffset, uDamaskMix: U.uDamaskMix,
        });
      }
      if (garment) {
        Object.assign(sh.uniforms, {
          uFabricMix: U.uFabricMix, uFabricStyle: U.uFabricStyle, uFabricBodyWide: U.uFabricBodyWide,
          uFabricA: U.uFabricA, uFabricB: U.uFabricB, uFabricC: U.uFabricC, uFabricD: U.uFabricD,
          uFabricPrint: U.uFabricPrint,
          uDamask: U.uDamask, uDamaskTile: U.uDamaskTile, uDamaskOffset: U.uDamaskOffset,
        });
        sh.vertexShader = FABRIC_VERTEX_DECL + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>" + FABRIC_VERTEX_MAIN);
      }
      const damaskDecl = damask
        ? "uniform sampler2D uDamask; uniform vec2 uDamaskTile; uniform vec2 uDamaskOffset; uniform float uDamaskMix;\n"
        : garment ? FABRIC_FRAGMENT_DECL : "";
      const fabricColor = garment ? FABRIC_FRAGMENT_APPLY : "";
      const damaskColor = damask
        ? "\n if (uDamaskMix > 0.001) { vec2 dmUv = (gl_FragCoord.xy + uDamaskOffset) / max(uDamaskTile, vec2(1.0)); vec3 dm = texture2D(uDamask, dmUv).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, dm * 0.94, uDamaskMix); }"
        : "";
      const damaskGlow = damask
        ? "if (uDamaskMix > 0.001) { vec2 dmUv2 = (gl_FragCoord.xy + uDamaskOffset) / max(uDamaskTile, vec2(1.0)); outgoingLight += texture2D(uDamask, dmUv2).rgb * 0.09 * uDamaskMix; }\n"
        : "";
      sh.fragmentShader = "uniform float uWrapLocal; uniform float uRimLocal; uniform vec3 uRimColorLocal;\nuniform float uBlush; uniform vec3 uBlushColor;\n" + damaskDecl +
        sh.fragmentShader
          .replace("#include <lights_physical_pars_fragment>", THREE.ShaderChunk.lights_physical_pars_fragment.replace(
            "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );",
            "float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + uWrapLocal ) / ( 1.0 + uWrapLocal ) );\n" +
            "reflectedLight.directDiffuse += ( wrapNL * directLight.color ) * diffuseBRDF * ( 1.0 - F );"))
          .replace("#include <color_fragment>", (blush
            ? "#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n diffuseColor.rgb *= vColor.rgb;\n float bm = smoothstep(0.10, 0.85, vColor.a) * clamp(uBlush, 0.0, 1.0);\n diffuseColor.g *= (1.0 - 0.76 * bm);\n diffuseColor.rgb = mix(diffuseColor.rgb, uBlushColor, bm * 0.88);\n#endif"
            : "#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n diffuseColor.rgb *= vColor.rgb;\n#endif") + damaskColor + fabricColor)
          .replace("#include <opaque_fragment>", blush
            ? "float fres = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 3.0);\n" +
              "outgoingLight += uRimColorLocal * fres * uRimLocal * (0.35 + 0.65 * diffuseColor.g);\n" +
              "#if defined( USE_COLOR_ALPHA )\n float bmGlow = smoothstep(0.12, 0.85, vColor.a) * clamp(uBlush, 0.0, 1.0);\n outgoingLight += vec3(0.36, 0.05, 0.14) * bmGlow;\n#endif\n" +
              "#include <opaque_fragment>"
            : "float fres = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 3.0);\n" +
              "outgoingLight += uRimColorLocal * fres * uRimLocal * (0.35 + 0.65 * diffuseColor.g);\n" + damaskGlow + "#include <opaque_fragment>");
    };
    // Wrap, tint and rim strength are per-material uniforms. Only GLSL differences
    // need separate GPU programs.
    mat.customProgramCacheKey = () => `stylised-v6-${blush}-${damask}-${garment}`;
    return mat;
  }

  function liquidMaterial() {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0x52260d, roughness: 0.14, clearcoat: 0.75, clearcoatRoughness: 0.08,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTop: U.uTop, uFlow: U.uFlow, uSputter: U.uSputter, uTime: U.uTime });
      sh.vertexShader = "varying float vT;\n" + sh.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n vT = uv.x;");
      sh.fragmentShader = "varying float vT; uniform float uTop, uFlow, uSputter, uTime;\n" + sh.fragmentShader
        .replace("#include <clipping_planes_fragment>",
          "#include <clipping_planes_fragment>\n" +
          " if (uTop < 0.0) discard;\n" +
          " float top = uTop + 0.006 * sin(uTime * 24.0) * step(0.02, uTop);\n" +
          " if (vT > top) discard;\n" +
          " float bub = fract(vT * 10.0 - uTime * 3.0);\n" +
          " if (uSputter > 0.01 && bub < uSputter * 0.45 && vT > 0.22) discard;")
        .replace("#include <color_fragment>",
          "#include <color_fragment>\n" +
          " float streak = 0.5 + 0.5 * sin((vT * 46.0 - uTime * 9.0) * 6.2831);\n" +
          " float swirl = 0.5 + 0.5 * cos((vT * 22.0 - uTime * 5.0) * 6.2831);\n" +
          " diffuseColor.rgb *= 0.92 + (0.42 * streak + 0.16 * swirl) * (0.25 + 0.75 * uFlow);\n" +
          " diffuseColor.rgb += vec3(0.28, 0.15, 0.06) * smoothstep(top - 0.048, top, vT);\n" +
          " if (!gl_FrontFacing) diffuseColor.rgb *= 0.72;");
    };
    m.customProgramCacheKey = () => "liquid-v2";
    return m;
  }

  function cartoonGlassMaterial() {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xf4faff, roughness: 0.06, transparent: true, opacity: 0.16,
      depthWrite: false, clearcoat: 1.0, clearcoatRoughness: 0.03, side: THREE.FrontSide
    });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>",
        "float gfr = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.3);\n" +
        "diffuseColor.a = clamp(0.07 + 0.68 * gfr, 0.0, 0.78);\n" +
        "outgoingLight += vec3(0.32, 0.36, 0.40) * gfr;\n#include <opaque_fragment>");
    };
    m.customProgramCacheKey = () => "cartoon-glass-v1";
    return m;
  }

  function cartoonPlasticMaterial(key, colorHex, rimVec) {
    if (sharedPlasticMats.has(key)) return sharedPlasticMats.get(key);
    const m = new THREE.MeshPhysicalMaterial({
      color: colorHex, roughness: 0.07, transparent: true, opacity: 0.16,
      depthWrite: false, clearcoat: 1.0, clearcoatRoughness: 0.03, side: THREE.FrontSide
    });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>",
        `float pfr = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.15);\n` +
        `diffuseColor.a = clamp(0.08 + 0.66 * pfr, 0.0, 0.76);\n` +
        `outgoingLight += vec3(${rimVec}) * pfr;\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `cartoon-plastic-v1-${key}`;
    sharedPlasticMats.set(key, m);
    return m;
  }

  function cartoonCanAluminumMaterial() {
    if (sharedCanAluMat) return sharedCanAluMat;
    sharedCanAluMat = stylised(new THREE.MeshStandardMaterial({
      color: 0xe6ebf2, roughness: 0.24, metalness: 0.62,
    }), { wrap: 0.34, rim: 0.30, rimColor: 0xffffff });
    return sharedCanAluMat;
  }

  const SODA_STYLE = {
    projects: {
      kind: 'bottle',
      plasticColor: 0xc8ff70, plasticRim: '0.32, 0.50, 0.14',
      liquidColor: 0xc2ff28, liquidRim: 0xeaff8c,
      labelRim: 0xdfff8a, capColor: 0x1fc73a, capRim: 0xbaff94,
    },
    experience: {
      kind: 'bottle',
      plasticColor: 0xfffaf0, plasticRim: '0.42, 0.34, 0.24',
      liquidColor: 0xff7e12, liquidRim: 0xffdc8a,
      labelRim: 0xffe49e, capColor: 0xff6b00, capRim: 0xffd280,
    },
    security: { kind: 'can', labelRim: 0xc8ffdc },
    industry: { kind: 'can', labelRim: 0xffd0d4 },
    research_resume: { kind: 'can', labelRim: 0xffccd9 },
  };

  // The hidden library supplies served clones only. Preparing its materials once lets every
  // later drink share them, including after a graphics context is restored. Display stock
  // has separate meshes and keeps its original materials.
  function precompileServedDrinks() {
    const stock = vending.nodes?.DrinkLibrary;
    if (!stock || !state.ready || contextLost) return;
    styleServedDrink(stock);
    precompile(stock);
  }
  function styleServedDrink(drink) {
    if (!drink) return null;
    let strawLiquid = null;
    drink.traverse(node => {
      const data = node.userData?.drink;
      if (!data) return;
      if (data.sipStyle === 'straw' && data.strawNode) {
        const straw = node.getObjectByName(data.strawNode);
        if (straw?.isMesh && sharedStrawMat) {
          straw.material = sharedStrawMat;
          straw.renderOrder = 2;
          straw.traverse(child => {
            if (child.isMesh && child.userData?.strawLiquid && sharedLiquidMat) {
              child.material = sharedLiquidMat;
              child.renderOrder = 1;
              strawLiquid = child;
            }
          });
        }
        const body = data.bodyNode && node.getObjectByName(data.bodyNode);
        if (body?.isMesh && body.material?.transparent) {
          if (!sharedGlassMat) sharedGlassMat = cartoonGlassMaterial();
          body.material = sharedGlassMat;
          body.renderOrder = 3;
        }
        // Give the glass bottle's chocolate milk & sunny wrap the same cartoony wrap-lighting pop as the frog's box!
        const label = node.getObjectByName(`${node.name}_Label`);
        if (label?.isMesh && label.material?.map && !label.userData._stylisedLabel) {
          label.material = stylised(new THREE.MeshStandardMaterial({
            map: label.material.map, color: 0xffffff, roughness: 0.30, metalness: 0,
          }), { wrap: 0.44, rim: 0.20, rimColor: 0xfff6cf });
          label.userData._stylisedLabel = true;
        }
        const fill = node.getObjectByName(`${node.name}_Liquid`);
        if (fill?.isMesh && !fill.userData._stylisedFill) {
          fill.material = stylised(new THREE.MeshStandardMaterial({
            color: 0x82481c, roughness: 0.22, metalness: 0,
          }), { wrap: 0.38, rim: 0.26, rimColor: 0xffd7a8 });
          fill.userData._stylisedFill = true;
        }
        return;
      }

      const soda = SODA_STYLE[data.key];
      if (!soda) return;
      if (soda.kind === 'bottle') {
        const body = data.bodyNode && node.getObjectByName(data.bodyNode);
        if (body?.isMesh && body.material?.transparent) {
          body.material = cartoonPlasticMaterial(data.key, soda.plasticColor, soda.plasticRim);
          body.renderOrder = 3;
        }
        const fill = node.getObjectByName(`${node.name}_Liquid`);
        if (fill?.isMesh && !fill.userData._stylisedFill) {
          fill.material = stylised(new THREE.MeshStandardMaterial({
            color: soda.liquidColor, roughness: 0.18, metalness: 0,
          }), { wrap: 0.46, rim: 0.32, rimColor: soda.liquidRim });
          fill.userData._stylisedFill = true;
        }
        const label = node.getObjectByName(`${node.name}_Label`);
        if (label?.isMesh && label.material?.map && !label.userData._stylisedLabel) {
          label.material = stylised(new THREE.MeshStandardMaterial({
            map: label.material.map, color: 0xffffff, roughness: 0.26, metalness: 0,
          }), { wrap: 0.44, rim: 0.22, rimColor: soda.labelRim });
          label.userData._stylisedLabel = true;
        }
        for (const suffix of ['_Ring', '_Cap']) {
          const part = node.getObjectByName(`${node.name}${suffix}`);
          if (part?.isMesh && !part.userData._stylisedCap) {
            part.material = stylised(new THREE.MeshStandardMaterial({
              color: soda.capColor, roughness: 0.24, metalness: 0,
            }), { wrap: 0.38, rim: 0.22, rimColor: soda.capRim });
            part.userData._stylisedCap = true;
          }
        }
      } else if (soda.kind === 'can') {
        const alu = cartoonCanAluminumMaterial();
        node.traverse(child => {
          if (!child.isMesh || child.userData._stylisedCan) return;
          const restyle = mat => {
            if (!mat) return mat;
            if (mat.map && mat.name?.startsWith('Label_')) {
              return stylised(new THREE.MeshStandardMaterial({
                map: mat.map, color: 0xffffff, roughness: 0.24, metalness: 0.14,
              }), { wrap: 0.44, rim: 0.26, rimColor: soda.labelRim });
            }
            if (mat.name === 'CanSilver' || mat.name === 'BrushedSilver') return alu;
            return mat;
          };
          child.material = Array.isArray(child.material) ? child.material.map(restyle) : restyle(child.material);
          child.userData._stylisedCan = true;
        });
      }
    });
    return strawLiquid;
  }

  function strawMaterial() {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xf7fbff, roughness: 0.12, transparent: true, opacity: 0.32,
      depthWrite: false, clearcoat: 0.85, clearcoatRoughness: 0.05, side: THREE.FrontSide
    });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>",
        "float fr = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.1);\n" +
        "diffuseColor.a = clamp(0.14 + 0.76 * fr, 0.0, 0.90);\n" +
        "outgoingLight += vec3(0.14) * fr;\n#include <opaque_fragment>");
    };
    m.customProgramCacheKey = () => "straw-v2";
    return m;
  }

  // ---------------------------------------------------------------- framing
  // Bust bounds are in the original GLB's coordinates. The full-body route
  // uses its own grounded frog and cabinet placements.
  const MASCOT_BOX = { min: new THREE.Vector3(-1.29, -0.82, -0.9), max: new THREE.Vector3(1.32, 1.42, 1.28) };
  const FULL_BODY = FULL_BODY_LAYOUT;
  // Frame measured silhouettes with an off-axis lens. Moving a subject into a
  // column never turns the camera around it or changes a physical hand target.
  const frameCamera = new THREE.PerspectiveCamera();
  const homeShift = new THREE.Vector2();
  const FROG_EXTENT = { half: 1.27, top: 3.93, front: 1.19, back: 1.0 };
  const outfitRise = () => (outfitController?.headroom || 0) + (outfitController?.footLift || 0);

  function screenPoint(point, w, h, view = frameCamera) {
    const p = point.clone().project(view);
    return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h };
  }

  function boxCorners(x0, x1, y0, y1, z0, z1) {
    const points = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
      points.push(new THREE.Vector3(x, y, z));
    }
    return points;
  }

  function frogCorners(place, at, section) {
    const s = place.frog.scale, right = section && worldProps.activeEffect ? 2.8 : FROG_EXTENT.half;
    return boxCorners(at.x - FROG_EXTENT.half * s, at.x + right * s, 0, (FROG_EXTENT.top + outfitRise()) * s,
      at.z - FROG_EXTENT.back * s, at.z + FROG_EXTENT.front * s);
  }

  function frameHomeSubjects(w, h, area, corners) {
    const target = new THREE.Box3().setFromPoints(corners).getCenter(new THREE.Vector3());
    const width = Math.max(1, area.x1 - area.x0), height = Math.max(1, area.y1 - area.y0);
    frameCamera.fov = camera.fov; frameCamera.aspect = w / h; frameCamera.updateProjectionMatrix();
    let distance = 8, span;
    // Perspective makes the front corners larger than their back counterparts.
    // Iterating the distance fits both silhouettes against the same pixel rectangle.
    for (let i = 0; i < 12; i++) {
      frameCamera.position.set(target.x, target.y + .055 * distance, target.z + distance);
      frameCamera.lookAt(target); frameCamera.updateMatrixWorld(true);
      const projected = corners.map(point => screenPoint(point, w, h));
      span = { x0: Math.min(...projected.map(p => p.x)), x1: Math.max(...projected.map(p => p.x)),
        y0: Math.min(...projected.map(p => p.y)), y1: Math.max(...projected.map(p => p.y)) };
      const fit = Math.max((span.x1 - span.x0) / width, (span.y1 - span.y0) / height);
      if (Math.abs(fit - 1) < .001 || i === 11) break;
      distance = Math.max(2.4, distance * THREE.MathUtils.clamp(fit, .75, 5));
    }
    camera.position.copy(frameCamera.position); camera.quaternion.copy(frameCamera.quaternion);
    camera.far = Math.max(60, distance + 20);
    homeShift.set((span.x0 + span.x1 - area.x0 - area.x1) / w, (area.y0 + area.y1 - span.y0 - span.y1) / h);
    return distance;
  }

  const layout = { phone: false, physicalPhone: false };
  let physicalLayoutDeferred = false;
  function measureSpeech(slotWidth) {
    const answering = !!answerBridge?.active;
    if (!answering && readingSection()) return;
    const host = answering ? answerHost : noteHost;
    const card = bubble.currentCard;
    if (!answering && noteCard !== card) {
      noteText.innerHTML = renderBubbleNote(card);
      noteText.scrollTop = 0;
      noteCard = card;
    }
    if (!answering && !contextLost) noteHost.hidden = false;
    const model = !!mobileBubbleFace && !contextLost;
    const previous = speechLayout?.host === host ? speechLayout : null;
    const rect = sizeBubbleText(host, slotWidth, previous ? previous.left - previous.rim : 0, model, previous ? previous.top - previous.rim : 4);
    const height = Math.max(1, rect.minHeight, host.offsetHeight);
    return { ...rect, host, card, height, slotWidth, model };
  }

  function anchorSpeech(rect, slotLeft, slotTop) {
    if (!rect) return;
    const { host, card, height, model } = rect;
    rect.left = Math.round(slotLeft) + rect.rim;
    rect.top = Math.round(slotTop) + rect.rim;
    if (host.style.left !== rect.left + 'px') host.style.left = rect.left + 'px';
    if (host.style.top !== rect.top + 'px') host.style.top = rect.top + 'px';
    const previous = speechLayout;
    if (host === previous?.host && card === previous.card && height === previous.height &&
      rect.width === previous.width && rect.left === previous.left && rect.top === previous.top && model === previous.model) return;
    speechLayout = rect;
    const swap = !previous || previous.host !== host || previous.card !== card;
    bubbleMotion.retarget(speechLayout, model && !reduced && swap);
  }

  const speakerPoint = new THREE.Vector3();
  let lastTailSide;
  function aimAtSpeaker(current) {
    if (!state.speakerAnchor) return null;
    speakerPoint.copy(state.speakerAnchor);
    if (state.skeletal) state.nodes.Mascot.localToWorld(speakerPoint);
    camera.updateWorldMatrix(true, false);
    const point = screenPoint(speakerPoint, renderWidth, renderHeight, camera);
    const aim = aimBubbleTail(current, point, lastTailSide);
    lastTailSide = aim?.side;
    return aim;
  }
  function syncBubbleSurface() {
    const rig = state.nodes.MobileBubbleRig;
    const current = speechLayout;
    const answering = !!answerBridge?.active;
    const show = !contextLost && state.ready && !!current && (answering || !readingSection()) &&
      !vending.busy && !discard.active && machineFocus.amount < .01;
    const visibleNote = show && !answering;
    if (noteHost.hidden === visibleNote) noteHost.hidden = !visibleNote;
    const suspendAnswer = answering && !show && !contextLost;
    answerHost.classList.toggle('speech-suspended', suspendAnswer);
    if (answerHost.inert !== suspendAnswer) answerHost.inert = suspendAnswer;
    if (rig) rig.visible = !!(show && current.model);
    if (!rig?.visible) {
      textDrift.clear();
      drawnSpeech = null;
      return;
    }

    const sx = bubbleMotion.sx, sy = bubbleMotion.sy;
    const lift = textDrift.apply(reduced ? null : current.host, bubbleMotion.lift);
    const p = camera.projectionMatrix.elements;
    const sameLayout = drawnSpeech === current &&
      current.renderWidth === renderWidth && current.renderHeight === renderHeight &&
      current.px === p[0] && current.py === p[5] && current.ox === p[8] && current.oy === p[9];
    if (!sameLayout) {
      const faceHeight = current.height * BUBBLE_SHAPE.faceWidth / current.width;
      resizeModelBubble(rig, BUBBLE_SHAPE.width, faceHeight + BUBBLE_SHAPE.frameInset, aimAtSpeaker(current));
    } else if (sx === current.sx && sy === current.sy && lift === current.lift) return;
    const transform = sx === 1 && sy === 1 ? '' : 'scale(' + sx + ', ' + sy + ')';
    if (current.host.style.transform !== transform) current.host.style.transform = transform;
    placeBubbleFace(rig, mobileBubbleFace.geometry.boundingBox, camera, renderWidth, renderHeight, current, sx, sy, lift);
    Object.assign(current, { sx, sy, lift, renderWidth, renderHeight, px: p[0], py: p[5], ox: p[8], oy: p[9] });
    drawnSpeech = current;
  }
  // Wide home screens run the stage behind the composer column (index.html).
  // The bubble stays above the composer and the frog and machine to its right.
  function composerOverlap(stageRect) {
    const ask = askBar?.getBoundingClientRect();
    // Only a left-hand composer column across the lower part of the stage.
    if (!ask?.height || ask.top < stageRect.top + stageRect.height * .4 || ask.top >= stageRect.bottom - 1 ||
      ask.right > stageRect.left + stageRect.width * .6) return null;
    const foot = companionFooter?.getBoundingClientRect();
    return { top: ask.top - stageRect.top, height: stageRect.bottom - ask.top,
      right: Math.max(ask.right, foot?.height ? foot.right : 0) - stageRect.left };
  }
  // There the music dock floats over the stage's bottom right.
  function dockClearance(stageRect, right) {
    const box = root.parentElement?.querySelector(':scope > .spotify-player-dock')?.getBoundingClientRect();
    if (!box?.height || box.left >= stageRect.left + right || box.top >= stageRect.bottom) return 0;
    return Math.ceil(stageRect.bottom - box.top) + 26;
  }
  function resize(render = true) {
    worldProps.bustSpot = null; // the bust's collectible spot follows the cabinet's new layout
    // Layout lives in the unzoomed camera. Reflow/DPR changes during an action
    // must not resize the machine against its temporary cinematic framing.
    const presentationZoom = camera.zoom;
    camera.zoom = 1;
    layout.phone = window.matchMedia('(max-width: 600px), (pointer: coarse) and (max-height: 500px)').matches;
    const section = readingSection();
    // Routes, hand targets and a released drink share these world coordinates.
    // Resize the lens now; move/scale physical objects only after the action.
    const preservePhysical = vending.busy || discard.active;
    physicalLayoutDeferred = preservePhysical;
    if (!preservePhysical) layout.physicalPhone = window.matchMedia('(max-width: 600px)').matches;
    const initial = stage.getBoundingClientRect();
    const touchControls = layout.phone || window.matchMedia('(pointer: coarse)').matches;
    layout.focusAvailable = touchControls && !section && initial.height >= 180;
    if (!layout.focusAvailable && machineFocus.active) setMachineFocus(false, true);
    focusButton.hidden = !layout.focusAvailable || !state.ready || !vending.ready || contextLost;
    stage.classList.toggle('has-machine-focus', !focusButton.hidden);
    const w = Math.max(1, Math.round(initial.width));
    const vh = Math.max(1, window.innerHeight);
    const sideBySide = !section && w >= 715 && (w >= 920 || w >= vh * .9);
    const composer = sideBySide ? composerOverlap(initial) : null;
    const gutter = Math.max(6, Math.min(40, w * .024));
    const slotWidth = Math.max(1, Math.round(section ? w * .94 : sideBySide
      ? THREE.MathUtils.clamp(w * .32, 255, 565) : Math.min(w * .96, 555)));
    const model = !!mobileBubbleFace && !contextLost;
    const speech = measureSpeech(slotWidth);
    const rim = speech?.rim || 0;
    const panelHeight = speech ? speech.height + rim * 2 : 0;
    const tailRoom = model ? Math.ceil(slotWidth * BUBBLE_SHAPE.tail / BUBBLE_SHAPE.width) + 4 : 20;
    const focusClear = !focusButton.hidden ? 55 : section ? 9 : 24;
    // On stacked layouts, card changes use one stable speech band. A longer
    // reply can extend the document without borrowing pixels from either model.
    const homeNotes = BUBBLE_INDEX.tabs[bubble.tabKey] || BUBBLE_INDEX.about;
    const idleHeight = !section && !sideBySide && vending.ready && !machineFocus.active
      ? measureIdle(homeNotes, slotWidth, model, fontRevision) + rim * 2 : 0;
    const reserved = machineFocus.active ? 0 : Math.max(panelHeight, idleHeight);
    // A composer inside the stage adds its own height to the model area.
    const modelHeight = sideBySide ? Math.max(265, vh - 219 + (composer?.height || 0)) : THREE.MathUtils.clamp(w * .77, 195, 455);
    const sectionExtra = section && panelHeight ? Math.ceil(panelHeight + tailRoom + 8) : 0;
    const minimum = sideBySide ? Math.ceil(Math.max(Math.min(modelHeight, 370) + focusClear, reserved + 12 + (composer ? composer.height + 8 : 0)))
      : Math.ceil(reserved + tailRoom + modelHeight + focusClear + 12);
    const setLength = (name, length) => {
      const value = length + 'px';
      if (stage.style.getPropertyValue(name) !== value) stage.style.setProperty(name, value);
    };
    setLength('--answer-extra-height', sectionExtra);
    if (!section) setLength('--home-stage-min', minimum);
    const h = Math.max(1, Math.round(stage.getBoundingClientRect().height));
    updateResolution(w, h); renderWidth = w; renderHeight = h;
    camera.aspect = w / h;
    // Document growth changes the canvas height. Keep the focal length in CSS
    // pixels tied to the model area so an answer never changes perspective.
    const framingHeight = section ? Math.max(1, h - sectionExtra) : modelHeight;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(baseFov) / 2) * h / framingHeight));
    const fullBodyPlace = FULL_BODY[layout.physicalPhone ? 'phone' : 'desktop'];
    const y0 = section ? sectionExtra + 8 : sideBySide ? 5 : reserved + tailRoom + 6;
    const placed = composer && stage.getBoundingClientRect();
    const overlay = composer && (composerOverlap(placed) || composer);
    const subjectsX0 = sideBySide ? Math.max(gutter + slotWidth + Math.max(18, tailRoom), overlay ? overlay.right + 12 : 0) : gutter;
    const subjectsX1 = Math.max(gutter + 10, w - gutter);
    const bottomClear = overlay ? Math.max(focusClear, dockClearance(placed, subjectsX1)) : focusClear;
    const available = Math.max(8, h - y0 - bottomClear);
    const subjectsHeight = section ? available : Math.min(available, modelHeight);
    const top = y0 + (section || sideBySide ? 0 : Math.max(0, (available - subjectsHeight) / 2));
    const subjects = { x0: subjectsX0, x1: subjectsX1, y0: top, y1: top + subjectsHeight };
    const bubbleLeft = sideBySide ? gutter : (w - slotWidth) / 2;
    const bubbleRoom = Math.min(h, modelHeight, overlay ? overlay.top - 8 : Infinity);
    const bubbleTop = sideBySide ? Math.max(4, (bubbleRoom - panelHeight) * .43) : 4;
    stage.classList.toggle('composer-overlay', !!overlay);
    if (overlay) {
      setLength('--subjects-left', Math.round(subjects.x0));
      setLength('--subjects-width', Math.round(subjects.x1 - subjects.x0));
      setLength('--subjects-clear', Math.round(h - subjects.y1));
    }
    const split = subjects.x0 + (subjects.x1 - subjects.x0) * .49;
    let distance;
    if (state.skeletal) {
      const place = fullBodyPlace;
      if (!preservePhysical) state.skeletal.setHome({ x: place.frog.x, z: place.frog.z, scale: place.frog.scale });
      const at = section ? state.skeletal.station : place.frog;
      const corners = frogCorners(place, at, section);
      if (!section) {
        const cabinet = vending.groundedCorners(place.cabinet);
        corners.push(...cabinet);
        if (worldProps.activeEffect && cabinet.length) {
          const roof = Math.max(...cabinet.map(p => p.y));
          const top = new THREE.Vector3(place.cabinet.x, roof + .65, place.cabinet.z);
          if (worldProps.activeEffect === 'castle-baile') {
            // Fit the nearest, highest tip even during the collectible's arrival.
            const scale = place.cabinet.scale * WORLD_PROP_LAYOUT['castle-baile'].homeScale * 1.07;
            top.y = roof + (powerStar.roofHover + powerStar.bob + powerStar.radius) * scale;
            top.z += powerStar.radius * scale;
          }
          corners.push(top);
        }
      }
      distance = frameHomeSubjects(w, h, subjects, corners);
    } else {
      const { min, max } = MASCOT_BOX;
      const corners = boxCorners(min.x, max.x, min.y, max.y + outfitRise(), min.z, max.z);
      const frogArea = section || !vending.ready ? subjects : {
        x0: subjects.x0, x1: split - 4, y0: top + subjectsHeight * .30, y1: subjects.y1 - subjectsHeight * .04,
      };
      distance = frameHomeSubjects(w, h, frogArea, corners);
    }
    layout.outfitRise = outfitRise();
    layout.focusBottom = focusClear;
    anchorSpeech(speech, bubbleLeft, bubbleTop);
    setLength('--speech-left', bubbleLeft); setLength('--speech-width', slotWidth); setLength('--speech-top', bubbleTop);
    camera.updateMatrixWorld(true);
    state.cameraShift.copy(homeShift);
    applyCameraPresentation(true);
    if (!preservePhysical) {
      if (state.skeletal) vending.layoutGrounded(fullBodyPlace.cabinet);
      else if (!section) vending.layout({
        x0: (split + 4) / w, x1: subjects.x1 / w, y0: top / h, y1: subjects.y1 / h,
      }, distance + 2);
    }

    vending.setVisible(!readingSection());
    if (!state.skeletal && vending.busy && !vending.preparing && state.vendKey) state.actionFrame = actionFraming(state.vendKey);
    camera.zoom = presentationZoom;
    applyCameraPresentation(true);
    drawnSpeech = null; // The camera or the speaker's station may have moved at the same viewport size.
    if (section && state.skeletal) {
      const at = state.skeletal.station;
      const floor = screenPoint(new THREE.Vector3(at.x, 0, at.z + .18 * fullBodyPlace.frog.scale), w, h, camera);
      const companion = stage.parentElement;
      companion.style.setProperty('--companion-floor-y', (initial.top - companion.getBoundingClientRect().top + floor.y) + 'px');
    }
    if (vending.ready && !readingSection()) vending.projectControls();
    // The DOM reservation must settle synchronously so the section stack can
    // preserve its scroll anchor. GPU storage/rendering waits for one frame,
    // after site-ui has supplied the answer's final measured height.
    resizePending = false;
    cancelAnimationFrame(resizeRequest); resizeRequest = 0;
    if (render) sizeRenderBuffer();
    // Any immediate reallocation must be drawn in this call. Callers that
    // can wait (Back, observers, answer layout) pass false and leave both
    // allocation and drawing to the next frame, retaining the old pixels.
    if (render && state.ready && !contextLost && (!state.running || bufferBlank)) draw();
  }
  new ResizeObserver(([entry]) => {
    // Our own reservation writes also notify ResizeObserver. Their projection
    // is already current, so avoid resetting the dock and remapping the mesh.
    if (Math.round(entry.contentRect.width) !== renderWidth || Math.round(entry.contentRect.height) !== renderHeight) requestResize();
  }).observe(stage);
  // The music dock arrives, collapses and leaves after boot (spotify-player.js);
  // wide stages keep the frog and machine above it.
  if (typeof MutationObserver === 'function' && root.parentElement) {
    const dockSize = new ResizeObserver(() => requestResize());
    let watchedDock = null;
    new MutationObserver(() => {
      const dock = root.parentElement.querySelector(':scope > .spotify-player-dock');
      if (dock === watchedDock) return;
      dockSize.disconnect();
      if (dock) dockSize.observe(dock); else requestResize();
      watchedDock = dock;
    }).observe(root.parentElement, { childList: true });
  }
  stage.addEventListener('mascot-answer-layout', () => { resize(false); start(); });

  answerBridge = createBubbleAnswerBridge({ host: answerHost,
    onChange(card, starting) {
      setMachineFocus(false, true);
      if (starting) suspendedBubble = { card: bubble.currentCard, mode: bubble.mode };
      bubble.mode = 'qa';
      setBubbleCard(card);
      if (state.ready && !contextLost) {
        // site-ui measures the new answer immediately to preserve its scroll
        // anchor. Set the native text's final width before that measurement.
        resize(false);
        start();
      }
    },
    onClose() {
      const previous = suspendedBubble;
      suspendedBubble = null;
      bubble.mode = previous?.mode || 'about';
      setBubbleCard(previous?.card || BUBBLE_INDEX.about[bubble.aboutIdx]);
      if (state.ready) start();
    },
  });
  stage.addEventListener('mascot-answer-change', () => answerBridge.refresh());
  answerBridge.refresh();
  document.fonts?.ready.then(() => { fontRevision++; requestResize(); });
  canvas.addEventListener('webglcontextlost', event => {
    scenePresented = false;
    bootShaders.clear();
    showSceneFallback();
    setMachineFocus(false, true); focusButton.hidden = true;
    stage.classList.remove('has-machine-focus'); vending.setFallback(true);
    event.preventDefault(); contextLost = true; stop();
    noteHost.hidden = true;
    answerHost.classList.remove('model-bubble-ready');
    answerHost.classList.remove('speech-suspended');
    answerHost.inert = false;
    answerHost.style.removeProperty('transform');
    textDrift.clear();
    drawnSpeech = null;
    // Native section navigation awaits the CPU-owned handoff. It must finish
    // even when no further animation frames or restored GPU context arrive.
    try { vending.settle(); }
    finally { discard.finish(true); }
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    scene.environment?.dispose?.();
    scene.environment = makeStudioEnv(renderer);
    answerBridge.refresh(); revealScene();
  });

  // ---------------------------------------------------------------- input & 3D bubble interaction
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const lookPlaneZ = 2.4;

  function onPointer(e) {
    state.pointer.x = e.clientX; state.pointer.y = e.clientY;
    state.pointer.has = true; state.pointer.last = performance.now();
    state.pointer.touch = e.pointerType === "touch";
  }
  addEventListener("pointermove", onPointer, { passive: true });
  addEventListener("pointerdown", onPointer, { passive: true });
  document.addEventListener("pointerleave", () => { state.pointer.has = false; });
  addEventListener("blur", () => { state.pointer.has = false; });

  function moveBubbleCard(direction = 1) {
    const tabCards = bubble.mode === 'tab' && BUBBLE_INDEX.tabs[bubble.tabKey];
    const cards = tabCards || BUBBLE_INDEX.about;
    const cursor = tabCards ? 'tabIdx' : 'aboutIdx';
    if (!tabCards) bubble.mode = 'about';
    bubble[cursor] = (bubble[cursor] + direction + cards.length) % cards.length;
    setBubbleCard(cards[bubble[cursor]]);
    return bubble.currentCard;
  }

  function showTabTopic(tabKey) {
    const list = BUBBLE_INDEX.tabs[tabKey];
    if (!list || !list.length) return;
    bubble.mode = "tab";
    bubble.tabKey = tabKey;
    bubble.tabIdx = 0;
    setBubbleCard(list[0], 3);
    state.rig.event({ name: "kickVisor", amount: 0.55 });
  }

  function clearTabTopic() {
    bubble.mode = "about";
    bubble.tabKey = null;
    setBubbleCard(BUBBLE_INDEX.about[bubble.aboutIdx]);
  }

  // Debug/API questions go through the same form as typed questions.
  function askChatbot(query) {
    const q = String(query || '').trim();
    if (!q) return null;
    root.querySelector('#mascotAskInput').value = q;
    root.querySelector('#mascotAskForm').requestSubmit();
    return answerBridge.active ? answerHost.bubbleCard : null;
  }

  stage.addEventListener("click", (e) => {
    if (e.target.closest("a, button, input, form, [data-ask-bar], .mascot-speech")) return;
    if (vending.consumeDrag() || hasBubbleSelection(noteHost) || hasBubbleSelection(answerHost)) return;
    if (!state.ready || vending.busy || discard.active) return;
    const selection = vending.pick(e.clientX, e.clientY);
    if (selection) {
      root.querySelector(`nav.tabs [data-tab="${selection}"]`)?.click();
      return;
    }

    // The outline is part of the speech bubble; a tap there should not trigger a sip.
    setNDC(e.clientX, e.clientY);
    ray.setFromCamera(ndc, camera);
    if (bubbleIsVisible() && ray.intersectObjects(bubbleMeshes, false).length) return;

    if (reduced) return;
    const now = performance.now();
    state.clicks = state.clicks.filter((t) => now - t < 1800);
    state.clicks.push(now);
    sound.unlock();
    if (state.empty) { refill(); return; }
    if (state.clicks.length >= 4) { state.clicks = []; requestSip("empty"); return; }
    requestSip("normal");
  });

  soundBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const on = sound.toggle();
    soundBtn.setAttribute("aria-pressed", String(on));
    soundBtn.querySelector("span").textContent = on ? "Sound on" : "Sound off";
    if (on) {
      if (state.ready && !state.sip && !state.empty && !reduced) requestSip("normal");
      else sound.playDrinkClip(1.1);
    }
  });

  const hoverTargetsScratch = [];
  let cachedCanvasRect = null, canvasRectDirty = true;
  const invalidateCanvasRect = () => { canvasRectDirty = true; };
  addEventListener("scroll", invalidateCanvasRect, { passive: true });
  addEventListener("resize", invalidateCanvasRect, { passive: true });
  function getCanvasRect() {
    if (canvasRectDirty || !cachedCanvasRect) {
      cachedCanvasRect = canvas.getBoundingClientRect();
      canvasRectDirty = false;
    }
    return cachedCanvasRect;
  }

  function hoverCheck() {
    if (!state.ready || !state.pointer.has || state.pointer.touch) return;
    const N = state.nodes;
    if (!N.Box) return;
    const r = getCanvasRect();
    const px = state.pointer.x, py = state.pointer.y;
    const inside = r.width > 0 && r.height > 0 && px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
    let bubbleHit = false, boxHit = false;
    if (inside) {
      setNDC(px, py);
      ray.setFromCamera(ndc, camera);
      bubbleHit = bubbleIsVisible() && ray.intersectObjects(bubbleMeshes, false).length > 0;
      if (!bubbleHit) {
        hoverTargetsScratch.length = 0;
        if (state.skeletal?.fastPacing) {
          if (N.Box.visible) hoverTargetsScratch.push(N.Box);
        } else {
          if (N.Box) hoverTargetsScratch.push(N.Box);
          if (N.Hand) hoverTargetsScratch.push(N.Hand);
        }
        boxHit = hoverTargetsScratch.length > 0 && ray.intersectObjects(hoverTargetsScratch, false).length > 0;
      }
    }
    const hoverChanged = boxHit !== state.hoverBox || bubbleHit !== state.hoverBubble;
    state.hoverBubble = bubbleHit;
    if (hoverChanged) {
      state.hoverBox = boxHit;
      canvas.style.cursor = boxHit ? "pointer" : "";
      if (boxHit && !reduced && !state.sip && !state.empty && state.t - state.lastSipEnd > 2.5) requestSip("normal");
    }
  }

  function bubbleIsVisible() {
    return !!state.nodes.MobileBubbleRig?.visible && (!readingSection() || answerBridge?.active) && !vending.busy && !discard.active;
  }

  function setNDC(cx, cy) {
    const r = getCanvasRect();
    if (!r.width || !r.height) return;
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  }

  // ---------------------------------------------------------------- sips (decoupled from chat bubble)
  function requestSip(kind, forceGulps) {
    if (vending.busy || discard.active) return;
    if (state.empty && kind !== "empty") return;
    if (state.sip) { if (kind === "empty") state.queued = "empty"; return; }
    if (kind === "normal" && state.level <= 0.2) kind = "empty";
    const clipKey = sound.pickNextChoice();
    let gulps;
    if (clipKey === "fortnite_shield") {
      gulps = kind === "empty" ? 11 : 9;
    } else if (clipKey === "roblox_drink") {
      gulps = kind === "empty" ? 5 : 4;
    } else if (clipKey === "minecraft_drink") {
      gulps = 3;
    } else {
      gulps = 2; // roblox_nom
    }
    if (forceGulps != null) gulps = forceGulps;
    state.sip = planSip({ gulps, kind, strength: 0.85 + Math.random() * 0.3 });
    state.sipT = 0; state.ei = 0;
    sound.sipStart(state.sip, clipKey);
  }

  function refill() {
    state.empty = false; state.level = 1;
    state.rig.sagTarget = 0;
    state.rig.squeeze.x = Math.max(state.rig.squeeze.x, 0.85);
    state.rig.squeeze.kick(-6);
    sound.pop(1);
    state.rig.event({ name: "kickSquash", amount: 0.7 });
    state.rig.event({ name: "kickVisor", amount: 1.0 });
  }

  function freshDrink() {
    state.level = 1; state.empty = false;
    state.queued = null; state.clicks.length = 0;
    state.rig.sagTarget = 0;
    for (const spring of [state.rig.sag, state.rig.squeeze]) {
      spring.x = spring.v = spring.target = 0;
    }
  }

  function settleMotion() {
    if (!state.ready) return;
    setMachineFocus(false, true);
    state.sip = null; state.queued = null;
    sound.stopActive();
    vending.settle();
    discard.finish(true);
    endCartonArrival();
    for (const spring of [state.rig.squash, state.rig.visor, state.track.yaw, state.track.pitch, state.track.roll]) {
      spring.x = spring.v = 0;
    }
    state.gripBlend = state.drinkProfile?.grip || 0;
    camera.zoom = 1;
    state.cameraShift.set(0, 0);
    tick(0, performance.now());
  }

  function finishSip() {
    const kind = state.sip.kind;
    state.sip = null;
    state.lastSipEnd = state.t;
    state.nextIdleSip = state.t + 6 + Math.random() * 4;
    if (kind === "empty") { state.level = 0; state.empty = true; state.rig.sagTarget = 1; }
    else if (kind === "normal") { state.level = Math.max(0, state.level - 0.13); state.rig.sagTarget = (1 - state.level) * 0.55; }
    if (state.queued) { const q = state.queued; state.queued = null; requestSip(q); }
  }

  // ---------------------------------------------------------------- springs
  function crit(s, target, w, dt) {
    dt = Math.max(0, dt);
    const x0 = s.x - target, e = Math.exp(-w * dt);
    const x = (x0 + (s.v + w * x0) * dt) * e;
    s.v = (s.v - w * (s.v + w * x0) * dt) * e;
    s.x = target + x;
  }
  const softClamp = (x, m) => m * Math.tanh(x / m);

  // ---------------------------------------------------------------- frame loop
  const clock = { last: 0 };
  const perf = { acc: 0, n: 0, fps: 60, ft: 0 };
  const quality = { holdUntil: 0, elapsed: 0, frames: 0, slow: 0, fast: 0, slowWindows: 0, fastWindows: 0, triedRecovery: false };
  let raf = 0;
  function start() {
    if (state.running || state.frozen || contextLost || !state.ready || !scenePresented || !state.visible || !state.inView) return;
    state.running = true;
    clock.last = -1;
    raf = requestAnimationFrame(frame);
  }
  function stop() { state.running = false; cancelAnimationFrame(raf); }

  const tmpV = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -lookPlaneZ);
  const scratchLeanQ = new THREE.Quaternion(), scratchLeanE = new THREE.Euler();
  const scratchHandM = new THREE.Matrix4(), scratchHandP = new THREE.Vector3(), scratchHandQ = new THREE.Quaternion(), scratchHandS = new THREE.Vector3();
  const lipSmooth = { smile: 0, smirk: 0, effort: 0 };
  const pressGaze = { active: false, yaw: 0, pitch: 0 };
  const emptySipTargets = { squeeze: 0.88 };
  const focusCorners = [], focusFrame = { zoom: 1, shift: new THREE.Vector2() };

  function frame(now) {
    if (!state.running) return;
    raf = requestAnimationFrame(frame);
    if (clock.last < 0) clock.last = now;
    // Choreography follows elapsed time, including on slower phones. Capping
    // each frame at 50 ms stretches a selection whenever rendering drops below
    // 20 fps. Springs and tracking integrate time safely; start() resets the
    // clock after a hidden/offscreen pause so returning never skips a sequence.
    const dt = Math.max(0, (now - clock.last) / 1000);
    clock.last = Math.max(clock.last, now);
    tick(dt, now);
  }

  function tick(dt, now) {
    if (contextLost) return;
    if (resizePending || (physicalLayoutDeferred && !vending.busy && !discard.active)) resize(false);
    state.t += dt;
    U.uTime.value = state.t;
    // Playlist outfit: garment fade, accessory pop, and the full-body frog's
    // footwear lift (applied by its next placement this frame).
    outfitController?.update(dt);
    state.skeletal?.setSoleLift?.(outfitController?.soleLift || 0);
    // A new outfit's headwear or footwear changes the frog's silhouette: reframe
    // once (not during a selection, whose routes share the current layout).
    const rise = outfitRise();
    if (Math.abs(layout.outfitRise - rise) > 1e-6 && !vending.busy && !discard.active) {
      layout.outfitRise = rise;
      requestResize();
    }
    const t0 = DEBUG ? performance.now() : 0;

    // ---- where to look
    const idle = !state.pointer.has || now - state.pointer.last > (state.pointer.touch ? 2500 : 3200);
    let tyaw = 0, tpitch = 0;
    const MAXY = reduced ? 0.20 : 0.34, MAXP_UP = reduced ? 0.07 : 0.14, MAXP_DN = reduced ? 0.04 : 0.07;
    if (state.eyeLocal) state.eye.copy(state.eyeLocal).applyMatrix4(state.nodes.HeadBone.matrixWorld);
    if (!idle) {
      setNDC(state.pointer.x, state.pointer.y);
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(plane, tmpV)) {
        tmpV.sub(state.eye);
        tyaw = Math.atan2(tmpV.x, tmpV.z);
        tpitch = -Math.atan2(tmpV.y, Math.hypot(tmpV.x, tmpV.z));
      }
    } else if (!reduced) {
      const s = state.t;
      tyaw = 0.26 * Math.sin(s / 2.3) + 0.08 * Math.sin(s / 1.27 + 1.3);
      tpitch = -0.03 + 0.05 * Math.sin(s / 2.9 + 0.4);
    }
    if (vending.busy) {
      if (state.skeletal && pressGaze.active) { tyaw = pressGaze.yaw; tpitch = pressGaze.pitch; }
      else { tyaw = state.skeletal ? 0 : -.20; tpitch = 0; }
    } else {
      pressGaze.active = false;
    }
    tyaw = softClamp(tyaw, MAXY);
    tpitch = tpitch < 0 ? softClamp(tpitch, MAXP_UP) : softClamp(tpitch, MAXP_DN);
    const w = reduced ? 4.2 : 7.6;
    const T = state.track;
    crit(T.yaw, tyaw, w, dt);
    crit(T.pitch, tpitch, w, dt);
    crit(T.roll, -0.13 * tyaw, w * 0.85, dt);

    // Avoid replacing a note someone is reading or selecting.
    const autoNotes = !reduced && !state.frozen && !machineFocus.active && !readingSection() &&
      !vending.busy && !discard.active && !answerBridge?.active;
    const noteHeld = noteInteraction.held;
    if (autoNotes && !noteHeld) {
      bubble.timer += dt;
      if (bubble.timer >= bubble.showDur) moveBubbleCard();
    }
    noteInteraction.progress(bubble.timer / bubble.showDur, !autoNotes || noteHeld);
    const holdBubble = !state.nodes.MobileBubbleRig?.visible || (answerBridge?.active
      ? answerHost.matches(':hover, :focus-within') || hasBubbleSelection(answerHost)
      : noteHeld || noteInteraction.steady);
    bubbleMotion.step(dt, reduced, holdBubble);

    // ---- sip
    if (!reduced && !vending.busy && !state.sip && !state.empty && state.t > state.nextIdleSip && !document.hidden) requestSip("normal");
    let tg = null;
    if (state.sip) {
      state.sipT += dt;
      const P = state.sip;
      while (state.ei < P.events.length && P.events[state.ei].t <= state.sipT) {
        const ev = P.events[state.ei++];
        state.rig.event(ev);
        sound.event(ev, P);
      }
      tg = sipTargets(P, Math.min(state.sipT, P.duration));
      if (state.sipT >= P.duration) finishSip();
    }
    const r = state.rig.update(dt, tg ?? (state.empty ? emptySipTargets : null));
    if (!state.skeletal) relaxSipHead(state.nodes, dt, reduced);
    applyRig(tg, r, dt);
    if (state.skeletal && !discard.active && !vending.busy) {
      const release = state.sip?.release ?? 0;
      const lift = tg ? THREE.MathUtils.smootherstep(state.sipT, 0, .45) * (1 - THREE.MathUtils.smootherstep(state.sipT, release, release + .45)) : 0;
      state.skeletal.idle(state.t, lift, state.drinkProfile);
    }
    discard.updateFlying?.(dt);
    vending.update(dt);
    const animating = vending.busy || discard.active;
    const framing = !reduced && vending.busy ? state.actionFrame : null;
    // The same zero-velocity envelope brings both the stance and framing home
    // before the section opens. No exponential tail gets cut off at handoff.
    const framingAmount = framing ? vending.stanceAmount : 0;
    // Let a freely spun cabinet face the viewer before enlarging its keys.
    // Projecting an edge-on bank during that turn would whip the camera sideways.
    if (machineFocus.active && machineFocus.amount === 0 && !vending.orbit?.settled) machineFocus.time = 0;
    else machineFocus.time += dt;
    machineFocus.amount = THREE.MathUtils.lerp(machineFocus.from, machineFocus.active ? 1 : 0,
      reduced ? 1 : THREE.MathUtils.smootherstep(machineFocus.time, 0, .45));
    vending.setControlFocus(machineFocus.active || machineFocus.amount > 0);
    const keyFrame = machineFocus.amount > 0
      ? frameMachineControls(vending.controlCorners(focusCorners), camera, renderWidth, renderHeight, focusFrame, layout.focusBottom)
      : null;
    camera.zoom = keyFrame ? THREE.MathUtils.lerp(1, keyFrame.zoom, machineFocus.amount)
      : framing ? THREE.MathUtils.lerp(1, framing.zoom, framingAmount) : 1;
    state.cameraShift.copy(homeShift);
    if (keyFrame) state.cameraShift.lerp(keyFrame.shift, machineFocus.amount);
    else if (framing) state.cameraShift.lerp(framing.shift, framingAmount);
    const hideFocusButton = !layout.focusAvailable || !vending.ready || animating;
    if (focusButton.hidden !== hideFocusButton) {
      focusButton.hidden = hideFocusButton;
      stage.classList.toggle('has-machine-focus', !hideFocusButton);
    }
    applyCameraPresentation();
    if (vending.ready && !readingSection()) vending.projectControls();
    if (discard.active && !vending.busy) {
      // Full body: Back's throw keeps the selection's brisk pace; the run home
      // that follows it plays in real time.
      const rate = state.skeletal ? (state.skeletal.discardRate ?? PACE.discardRate) : 1, hurried = Math.min(dt, discard.throwRemaining / rate);
      discard.update(hurried * rate + (dt - hurried));
    }
    if (state.cartonArrival !== null && state.cartonArrival !== undefined) {
      state.cartonArrival += dt;
      if (reduced || state.cartonArrival >= .22) endCartonArrival();
      else state.nodes.DrinkRig.scale.setScalar(THREE.MathUtils.lerp(.55, 1, THREE.MathUtils.smootherstep(state.cartonArrival, 0, .22)));
    }
    updateShoulders(state.heldDrink, reduced ? 1 : dt);
    buttonReach?.update();
    state.groundShadows?.();
    if (!state.inView) stop();

    if ((state.frameNo = (state.frameNo || 0) + 1) % 6 === 0) hoverCheck();

    draw();
    adapt(now, dt, DEBUG ? performance.now() - t0 : 0);
  }

  function setMorph(name, value) {
    const targets = state.morphs[name];
    if (!targets) return;
    for (const [mesh, index] of targets) mesh.morphTargetInfluences[index] = value;
  }

  function applyRig(tg, r, dt) {
    const N = state.nodes, R = state.rest, T = state.track;
    const s = r.squash;
    const breathe = reduced ? 0 : Math.sin(state.t * 2.1);
    if (!state.skeletal && N.Mascot && R.Mascot) {
      const sipLean = tg ? tg.leanPitch * 0.42 : 0;
      N.Mascot.rotation.set(T.pitch.x * 0.42 + sipLean, T.yaw.x * 0.46, T.roll.x * 0.44, "YXZ");
      N.Mascot.position.copy(R.Mascot.p);
      N.Mascot.position.y += 0.006 * breathe + 0.010 * s;
      N.Mascot.scale.set(1 - 0.012 * s, 1 + 0.020 * s, 1 - 0.012 * s);
    }
    if (N.HeadTrack && R.HeadTrack) {
      N.HeadTrack.rotation.set(T.pitch.x * 0.58, T.yaw.x * 0.54, T.roll.x * 0.56, "YXZ");
    }
    if (N.HeadSquash && R.HeadSquash) {
      scratchLeanE.set(tg ? tg.leanPitch * .75 : 0, tg ? tg.leanYaw : 0, 0);
      scratchLeanQ.setFromEuler(scratchLeanE);
      N.HeadSquash.quaternion.slerp(scratchLeanQ, reduced ? 1 : 1 - Math.exp(-dt * 18));
      N.HeadSquash.scale.set(1 - 0.028 * s, 1 + 0.056 * s, 1 - 0.028 * s);
    }
    if (!state.skeletal && N.DrinkRig && R.DrinkRig) {
      N.DrinkRig.position.copy(R.DrinkRig.p);
      N.DrinkRig.quaternion.copy(R.DrinkRig.q);
      const profile = state.drinkProfile;
      if (profile && tg && profile.kind !== 'carton') {
        const release = state.sip?.release ?? 0;
        const lift = THREE.MathUtils.smootherstep(state.sipT, 0, .45) * (1 - THREE.MathUtils.smootherstep(state.sipT, release, release + .45));
        poseDrink(N, state.heldDrink, profile, lift);
      }
    }
    if (N.Visor && R.Visor) {
      N.Visor.position.copy(R.Visor.p);
      N.Visor.position.y += 0.011 * r.visor;
      N.Visor.position.z += 0.005 * Math.abs(r.visor);
      N.Visor.quaternion.copy(R.Visor.q);
      N.Visor.rotateX(0.022 * r.visor);
    }
    setMorph("CheekPuff", tg ? tg.cheek : 0);
    setMorph("Pucker", tg ? tg.pucker : 0);
    if (state.morphs.Smile || state.morphs.Smirk || state.morphs.Effort) {
      const src = !tg && !reduced && state.skeletal?.lipExpr ? state.skeletal.lipExpr : null;
      const alpha = reduced ? 1 : 1 - Math.exp(-dt * 14);
      lipSmooth.smile += ((src?.smile || 0) - lipSmooth.smile) * alpha;
      lipSmooth.smirk += ((src?.smirk || 0) - lipSmooth.smirk) * alpha;
      lipSmooth.effort += ((src?.effort || 0) - lipSmooth.effort) * alpha;
      setMorph("Smile", lipSmooth.smile < 1e-4 ? 0 : lipSmooth.smile);
      setMorph("Smirk", lipSmooth.smirk < 1e-4 ? 0 : lipSmooth.smirk);
      setMorph("Effort", lipSmooth.effort < 1e-4 ? 0 : lipSmooth.effort);
    }
    setMorph("SwallowHigh", tg ? tg.swallowHi : 0);
    setMorph("SwallowLow", tg ? tg.swallowLo : 0);
    setMorph("Squeeze", r.squeeze);
    setMorph("Sag", r.sag);
    const grip = tg ? Math.min(1, Math.max(0, tg.grip + 0.7 * (r.squeeze - tg.squeeze))) : Math.max(0, 0.7 * r.squeeze);
    const gripTarget = state.drinkProfile?.grip || 0;
    state.gripBlend += (gripTarget - state.gripBlend) * (1 - Math.exp(-dt * 14));
    setMorph("Grip", vending.busy ? 0 : Math.max(grip, state.gripBlend));
    const fill = tg ? tg.fill : 0;
    setMorph("Fill", fill);
    const strawLiq = state.heldStrawLiquid;
    const tBox = strawLiq ? (strawLiq.userData?.t_box ?? state.tBox) : state.tBox;
    const tMouth = strawLiq ? (strawLiq.userData?.t_mouth ?? state.tMouth) : state.tMouth;
    U.uTop.value = fill > 0.001 ? THREE.MathUtils.lerp(Math.max(0.04, tBox - 0.14), tMouth + 0.01, fill) : -1;
    U.uFlow.value = tg ? tg.flow : 0;
    U.uSputter.value = tg ? tg.sputter : 0;
    U.uBlush.value = tg ? tg.blush : 0;
    if (musicLightTarget.dirty) {
      const k = reduced ? 1 : 1 - Math.exp(-dt * 4.5);
      rim.color.lerp(musicLightTarget.rim, k);
      rimL.color.lerp(musicLightTarget.rimL, k);
      fillLight.color.lerp(musicLightTarget.fill, k);
      U.uRimColor.value.lerp(musicLightTarget.fresnel, k);
      const err = Math.abs(rim.color.r - musicLightTarget.rim.r) + Math.abs(rim.color.g - musicLightTarget.rim.g) +
        Math.abs(rim.color.b - musicLightTarget.rim.b) + Math.abs(U.uRimColor.value.r - musicLightTarget.fresnel.r) +
        Math.abs(U.uRimColor.value.g - musicLightTarget.fresnel.g) + Math.abs(U.uRimColor.value.b - musicLightTarget.fresnel.b);
      if (k >= 1 || err < 0.002) {
        rim.color.copy(musicLightTarget.rim);
        rimL.color.copy(musicLightTarget.rimL);
        fillLight.color.copy(musicLightTarget.fill);
        U.uRimColor.value.copy(musicLightTarget.fresnel);
        musicLightTarget.dirty = false;
      }
    }
    if (U.uDamaskMix.value !== worldProps.damaskTarget) {
      const step = reduced ? 1 : 1 - Math.exp(-dt * 6.5);
      const remaining = worldProps.damaskTarget - U.uDamaskMix.value;
      U.uDamaskMix.value += remaining * step;
      if (Math.abs(worldProps.damaskTarget - U.uDamaskMix.value) < 0.002) U.uDamaskMix.value = worldProps.damaskTarget;
    }
    // Keep the pattern fixed to the viewport as the model moves.
    if (U.uDamaskMix.value > 0.001 || outfitController?.needsDamask) {
      const cRect = getCanvasRect();
      if (cRect.width > 0 && cRect.height > 0) {
        const sx = (canvas.width || (cRect.width * dpr)) / cRect.width;
        const sy = (canvas.height || (cRect.height * dpr)) / cRect.height;
        U.uDamaskTile.value.set(172 * sx, 134.8 * sy);
        U.uDamaskOffset.value.set(cRect.left * sx, -(cRect.bottom - window.innerHeight) * sy);
      }
    }

    const vm = vending.nodes?.VendingMachine;
    const ef = worldProps.activeEffect;
    const activeProp = worldProps.loaded && ef ? worldProps.items.get(ef) : null;
    const spec = ef ? (WORLD_PROP_LAYOUT[ef] || WORLD_PROP_LAYOUT['castle-baile']) : null;
    const inSection = readingSection();
    const showHomeProp = Boolean(activeProp && !inSection && vm?.visible && !vending.busy && !discard.active && machineFocus.amount < 0.05);
    const showSectionProp = Boolean(activeProp && inSection && !vending.busy && !discard.active);
    const showProp = showHomeProp || showSectionProp;
    worldProps.anchor.visible = showProp;
    if (showProp && spec) {
      if (reduced) worldProps.popScale = 1;
      else worldProps.popScale = Math.min(1, worldProps.popScale + dt * 3.4);
      const tPop = worldProps.popScale;
      const springPop = tPop < 1 ? 1 - Math.pow(1 - tPop, 3) + Math.sin(tPop * Math.PI) * 0.07 : 1;

      if (showSectionProp) {
        if (state.skeletal) {
          const place = FULL_BODY[layout.physicalPhone ? 'phone' : 'desktop'];
          const frogScale = place.frog.scale;
          const st = state.skeletal.station;
          worldProps.anchor.position.set(
            st.x + 1.62 * frogScale,
            spec.sectionY * frogScale,
            st.z + 0.18 * frogScale,
          );
          worldProps.anchor.rotation.set(0, -0.26, 0);
          worldProps.anchor.scale.setScalar(frogScale * spec.sectionScale * springPop);
        } else {
          worldProps.anchor.position.set(1.48, -0.68 + Math.min(spec.sectionY, 1.8) * 0.22, 0.18);
          worldProps.anchor.rotation.set(0, -0.24, 0);
          worldProps.anchor.scale.setScalar(0.68 * spec.sectionScale * springPop);
        }
      } else if (!state.skeletal) {
        // Use the floor corner with room beside the bust on this viewport.
        if (!worldProps.bustSpot) {
          vm.updateMatrixWorld(true);
          const box = new THREE.Box3();
          vm.traverseVisible(ch => { if (ch.isMesh && !/Shadow/.test(ch.name)) box.expandByObject(ch); });
          const s = (box.max.y - box.min.y) * 0.2, right = !layout.physicalPhone;
          worldProps.bustSpot = { x: right ? box.max.x + s * 0.45 : box.min.x + s * 0.7, y: box.min.y, z: box.max.z - s * 0.3, s };
        }
        const b = worldProps.bustSpot;
        worldProps.anchor.position.set(b.x, b.y + Math.min(spec.sectionY, 1.0) * 0.45 * b.s, b.z);
        worldProps.anchor.rotation.set(0, spec.homeRotY + (layout.physicalPhone ? 0.3 : -0.3), 0);
        worldProps.anchor.scale.setScalar(b.s * springPop);
      } else {
        const place = FULL_BODY[layout.physicalPhone ? 'phone' : 'desktop'];
        const frogScale = place.frog.scale;
        let spot = spec.home;
        // The cabinet roof keeps floor-left props inside narrow viewports.
        if (layout.physicalPhone && (spot === 'frog-left' || spot === 'frog-left-air')) spot = 'roof';
        if (spot === 'roof') {
          if (!worldProps.boxMeasured) {
            vm.updateMatrixWorld(true);
            const inv = vm.matrixWorld.clone().invert();
            const box = new THREE.Box3();
            vm.traverseVisible(ch => {
              if (!ch.isMesh || /Shadow/.test(ch.name)) return;
              if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
              const m = inv.clone().multiply(ch.matrixWorld);
              box.union(ch.geometry.boundingBox.clone().applyMatrix4(m));
            });
            if (Number.isFinite(box.max.y) && box.max.y > 1) worldProps.cabinetTopY = box.max.y;
            worldProps.boxMeasured = true;
          }
          vm.updateWorldMatrix(true, false);
          const prop = worldProps.anchor;
          vm.matrixWorld.decompose(cabinetWorldPosition, prop.quaternion, cabinetWorldScale);
          prop.position.set(0, worldProps.cabinetTopY - 0.04, -0.18).applyMatrix4(vm.matrixWorld);
          prop.scale.setScalar(cabinetWorldScale.x * spec.homeScale * springPop);
        } else {
          const airborne = spot === 'frog-left-air';
          const offset = spec.homeOffset ?? (airborne ? 1.84 : 1.72);
          worldProps.anchor.position.set(place.frog.x - offset * frogScale,
            airborne ? (spec.homeY ?? 1.85) : 0, place.frog.z + (airborne ? 0.04 : -0.06));
          worldProps.anchor.rotation.set(0, spec.homeRotY, 0);
          worldProps.anchor.scale.setScalar(frogScale * spec.homeScale * springPop);
        }
      }

      const cached = worldProps.parts.get(ef);
      if (ef === 'castle-baile' && cached?.star) {
        const hover = showHomeProp && state.skeletal ? powerStar.roofHover : .72;
        cached.star.position.y = hover + (reduced ? 0 : Math.sin(state.t * 2.1) * powerStar.bob);
        if (!reduced) cached.star.rotation.y = Math.sin(state.t * 0.9) * 0.45 + state.t * 0.55;
      } else if (!reduced && cached) {
        if (ef === 'flat-sunshine') {
          if (cached.bb) cached.bb.position.y = 0.44 + Math.sin(state.t * 1.9) * 0.035;
          if (cached.lh) {
            cached.lh.position.y = 0.58 + Math.sin(state.t * 1.5 + 1.2) * 0.04;
            cached.lh.rotation.y = state.t * 0.35;
          }
        } else if (ef === 'ooo-dusk') {
          activeProp.position.y = Math.sin(state.t * 1.3) * 0.045;
        } else if (ef === 'chowder-swirl') {
          if (cached.fork) {
            cached.fork.position.y = 0.02 + Math.sin(state.t * 1.9) * 0.045;
            cached.fork.rotation.z = 0.24 + Math.sin(state.t * 1.6) * 0.07;
          }
          if (cached.knife) {
            cached.knife.position.y = 0.04 + Math.sin(state.t * 1.9 + 1.4) * 0.045;
            cached.knife.rotation.z = -0.26 - Math.sin(state.t * 1.6 + 1.1) * 0.07;
          }
        } else if (ef === 'tv-left-on') {
          activeProp.rotation.z = Math.sin(state.t * 2.1) * 0.025;
        }
      }
    }
  }

  // ---------------------------------------------------------------- adaptive resolution
  function holdQuality(now = performance.now()) {
    quality.holdUntil = now + 2400;
    quality.elapsed = quality.frames = quality.slow = quality.fast = 0;
    quality.slowWindows = quality.fastWindows = 0;
  }

  function updateResolution(width, height) {
    const nativeRatio = Math.max(1, window.devicePixelRatio || 1);
    // Bound fill cost on large or HiDPI screens, while honoring native phone
    // ratios (including fractional ratios) when the canvas fits the budget.
    const budgetRatio = Math.sqrt(4_500_000 / (width * height));
    const ceiling = Math.min(nativeRatio, Math.max(.25, Math.floor(budgetRatio * 4) / 4));
    if (width !== renderWidth || height !== renderHeight) holdQuality();
    if (ceiling === dprCeiling) return;
    dpr = dpr >= dprCeiling ? ceiling : Math.min(dpr, ceiling);
    dprCeiling = ceiling;
    quality.triedRecovery = false;
  }

  function adapt(now, dt, cpuMs) {
    if (dt <= 0) return;
    if (DEBUG) {
      perf.acc += dt; perf.n++;
    }
    if (perf.acc >= 1) {
      perf.fps = perf.n / perf.acc; perf.ft = (perf.acc / perf.n) * 1000;
      debugPanel(cpuMs);
      perf.acc = 0; perf.n = 0;
    }
    if (now < quality.holdUntil || vending.busy || discard.active || worldProps.loading) return;
    // One long pause counts as one sample, and cannot use up the window.
    quality.elapsed += Math.min(dt, .05);
    quality.frames++;
    if (dt > .019) quality.slow++;
    if (dt <= .0175) quality.fast++;
    if (quality.elapsed < 1.2) return;
    quality.slowWindows = quality.slow / quality.frames >= .15 ? quality.slowWindows + 1 : 0;
    quality.fastWindows = quality.fast / quality.frames >= .94 ? quality.fastWindows + 1 : 0;
    quality.elapsed = quality.frames = quality.slow = quality.fast = 0;
    const minimum = Math.min(1, dprCeiling);
    if (quality.slowWindows >= 2 && dpr > minimum) {
      dpr = Math.max(minimum, dpr - .25);
      holdQuality(now);
    } else if (quality.fastWindows >= 5 && dpr < dprCeiling && !quality.triedRecovery) {
      // Retry once after a sustained recovery. A slow retry steps down again
      // and stays there without repeatedly reallocating the framebuffer.
      dpr = dprCeiling;
      quality.triedRecovery = true;
      holdQuality(now);
    }
  }
  let dbg, debugGpu;
  function debugPanel(cpuMs) {
    if (!dbg) { dbg = document.createElement("pre"); dbg.className = "mascot-debug"; root.appendChild(dbg); }
    const info = renderer.info.render;
    if (!debugGpu) {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      debugGpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "n/a";
    }
    dbg.textContent = `fps ${perf.fps.toFixed(1)}  frame ${perf.ft.toFixed(1)} ms  cpu ${cpuMs.toFixed(2)} ms\n` +
      `dpr ${appliedDPR}  draws ${info.calls}  tris ${info.triangles}\n${debugGpu}`;
    window.__mascotPerf = { fps: perf.fps, ft: perf.ft, cpuMs, dpr: appliedDPR, draws: info.calls, tris: info.triangles, gpu: debugGpu };
  }

  // ---------------------------------------------------------------- pause when hidden / offscreen
  document.addEventListener("visibilitychange", () => {
    state.visible = !document.hidden;
    state.visible ? start() : stop();
  });
  new IntersectionObserver((entries) => {
    state.inView = entries[0].isIntersecting;
    state.inView ? start() : stop();
  }, { threshold: 0 }).observe(root);

  // The served drink as the cabinet placed it, for planning the visible catch:
  // its world matrix, its lowest point, and the tray floor straight under its
  // centre (the first visible cabinet surface below it, the drink excluded).
  function servedInTray(drink, tray) {
    drink.updateWorldMatrix(true, true);
    const meshes = [];
    vending.nodes.VendingMachine.traverseVisible(node => {
      if (!node.isMesh || /Shadow/.test(node.name)) return;
      for (let owner = node; owner; owner = owner.parent) if (owner === drink) return;
      meshes.push(node);
    });
    const down = new THREE.Raycaster(tray.clone().add(new THREE.Vector3(0, .05, 0)), new THREE.Vector3(0, -1, 0), 0, 3);
    const floor = down.intersectObjects(meshes, false)[0]?.point.y;
    return { matrix: drink.matrixWorld.clone(), bottom: new THREE.Box3().setFromObject(drink).min.y, floor };
  }

  function scheduleViewSip(view) {
    state.nextIdleSip = state.t + (view !== 'home' && state.justVended ? .35 : 6);
    state.justVended = false;
  }

  // test & UI hooks
  window.__mascot = {
    state, sound, sip: (k = "normal", g) => requestSip(k, g), refill,
    look: (x, y) => onPointer({ clientX: x, clientY: y, pointerType: "mouse" }),
    showTabTopic, clearTabTopic, ask: askChatbot, nextBubbleCard: () => moveBubbleCard(),
    showAnswer: (card) => { bubble.mode = "qa"; setBubbleCard(card, 4); },
    renderer, camera, scene, vending, discard,
    bubbleSurface: {
      get rig() { return state.nodes.MobileBubbleRig; },
      get face() { return state.nodes.MobileBubbleFace; },
      get answerActive() { return !!answerBridge?.active; },
      get controls() { return bubbleControls(answerBridge?.active ? answerHost : noteHost); },
      get rect() { return speechLayout; },
    },
    get buttonReach() { return buttonReach; },
    setView(view) {
      if (view !== 'home') acknowledgeMachineFocus();
      holdQuality();
      setMachineFocus(false, true);
      camera.zoom = 1;
      state.cameraShift.set(0, 0);
      root.dataset.view = view === 'home' ? 'home' : 'section';
      root.dataset.section = view === 'home' ? '' : view;
      state.sip = null;
      sound.stopActive();
      state.queued = null; state.clicks.length = 0;
      scheduleViewSip(view);
      if (view === 'home') vending.resetOrientation();
      invalidateCanvasRect();
      resize(view !== 'home');
      if (view === 'home' && state.heldDrink) {
        discard.begin(true);
        if (reduced || contextLost) discard.finish();
      }
      state.frozen = false;
      start();
    },
    vend(key, { immediate = false } = {}) {
      if ((!scenePresented && !contextLost) || !state.ready || !vending.ready || vending.busy || !vending.nodes[`Selection_${key}`]) return null;
      setMachineFocus(false);
      state.actionFrame = null;
      state.vendKey = key;
      endCartonArrival();
      discard.begin(false);
      state.sip = null;
      sound.stopActive();
      state.queued = null; state.clicks.length = 0;
      state.nextIdleSip = state.t + 12;
      state.frozen = false;
      start();
      let gripPose, prepared = false, secure, kickedPress = false, kickedCatch = false;
      const secured = new Promise(resolve => { secure = resolve; });
      // Back's run home (if it already started) plays at its own pace; only
      // the throw itself is hurried before the run to the cabinet.
      const throwRate = state.skeletal ? (state.skeletal.discardRate ?? PACE.discardRate) : 1.6;
      const selection = vending.select(key, {
        reduced: reduced || contextLost || immediate,
        // The section opens once the drink is out of the tray; the turn toward
        // the viewer finishes inside it.
        onSecured: () => secure(),
        onMotion: (motion, contactTarget) => {
          if (!reduced && state.skeletal?.fastPacing) {
            if (!kickedPress && motion.press > 0.55) {
              kickedPress = true;
              state.rig.event({ name: "kickVisor", amount: 0.42 });
              state.rig.event({ name: "kickSquash", amount: 0.22 });
            }
            if (!kickedCatch && motion.flight >= 1) {
              kickedCatch = true;
              state.rig.event({ name: "kickVisor", amount: 0.52 });
              state.rig.event({ name: "kickSquash", amount: 0.30 });
            }
            if (motion.phase === 'press' && contactTarget?.point && state.nodes.HeadBone) {
              const eyeY = state.eye.y;
              pressGaze.active = true;
              pressGaze.yaw = -0.10;
              pressGaze.pitch = THREE.MathUtils.clamp((eyeY - contactTarget.point.y) * 0.12, -0.09, 0.08);
            } else {
              pressGaze.active = false;
            }
          }
        },
        choreography: state.skeletal ? (point, normal, tray, drink, profile) => {
          styleServedDrink(drink);
          const fitted = drink.clone(true), grip = fitDrink(fitted, profile, state.nodes.Box, state.nodes.Straw); fitted.updateMatrix();
          gripPose = fitted.matrix.clone();
          const sequence = state.skeletal.makeSequence(point, normal, tray, gripPose, grip.bodyRadius * fitted.scale.x, servedInTray(drink, tray));
          // The served drink lands already turned, sized and standing on the
          // tray floor exactly as the hands will hold it: the catch is now in
          // view, and a snap there (it flipped 180 degrees and changed size
          // behind the frog's back before) would read as a glitch.
          if (sequence.servedMatrix && drink.parent) {
            drink.parent.updateWorldMatrix(true, false);
            drink.parent.matrixWorld.clone().invert().multiply(sequence.servedMatrix).decompose(drink.position, drink.quaternion, drink.scale);
            drink.updateMatrixWorld(true);
          }
          return sequence;
        } : null,
        // The throw before a new selection runs faster than Back's: the user
        // asked for a shorter wait, and the arms then lower for the run.
        preparation: { duration: discard.throwRemaining / throwRate + (discard.remaining - discard.throwRemaining), update(dt) {
          const hurried = Math.min(dt, discard.throwRemaining / throwRate);
          discard.update(hurried * throwRate + (dt - hurried), false);
        }, finish(carryDt = 0) {
          if (prepared) return;
          prepared = true; discard.finish(false, carryDt); freshDrink();
          if (!state.skeletal) state.actionFrame = actionFraming(key);
        } },
        approach(amount) {
          if (!amount || !state.actionFrame) return;
          const N = state.nodes;
          N.Mascot.position.addScaledVector(state.actionFrame.stance.delta, amount);
          for (const name of ['Mascot', 'HeadTrack', 'HeadSquash']) {
            N[name].quaternion.slerp(state.rest[name].q, amount);
            N[name].scale.lerp(state.rest[name].s, amount);
          }
          // Remove breathing only once settled, so the shoulder stays still
          // throughout contact while the hand performs the complete press.
          N.Mascot.position.y -= (0.006 * (reduced ? 0 : Math.sin(state.t * 2.1)) + .010 * state.rig.squash.x) * amount;
          N.Mascot.updateWorldMatrix(true, true);
        },
        getHandPose(drink, profile) {
          const N = state.nodes;
          styleServedDrink(drink);
          if (!gripPose) {
            const fitted = drink.clone(true);
            fitDrink(fitted, profile, N.Box, N.Straw);
            fitted.updateMatrix();
            gripPose = fitted.matrix.clone();
          }
          N.DrinkRig.updateWorldMatrix(true, false);
          scratchHandM.multiplyMatrices(N.DrinkRig.matrixWorld, gripPose);
          scratchHandM.decompose(scratchHandP, scratchHandQ, scratchHandS);
          return { p: scratchHandP, q: scratchHandQ, s: scratchHandS };
        },
        reach(amount, worldTarget, normal) {
          buttonReach?.set(amount, worldTarget, normal);
        },
        receive(drink, profile) {
          const N = state.nodes;
          state.heldDrink?.removeFromParent();
          const held = drink.clone(true);
          held.userData.grip = fitDrink(held, profile, N.Box, N.Straw);
          state.heldStrawLiquid = styleServedDrink(held);
          N.DrinkRig.add(held);
          held.visible = true;
          drink.visible = false;
          state.heldDrink = held;
          state.drinkProfile = { ...profile, kind: held.userData.grip.kind };
          state.skeletal?.setDrink(held);
          N.Box.visible = false;
          N.Straw.visible = N.Liquid.visible = state.drinkProfile.kind === 'carton';
          freshDrink();
        },
      });
      if (!selection) return null;
      return Promise.race([selection, secured]).then(() => {
        state.justVended = true;
        // A section opened before WebGL arrived already completed its view
        // change. Start its first sip without opening the same section again.
        if (immediate && currentSectionDrink() === key) scheduleViewSip('section');
      });
    },
    freeze() { stop(); state.frozen = true; },
    resume() { state.frozen = false; start(); },
    advance(sec, fps = 60) {
      let now = state.fakeNow || performance.now();
      const n = Math.max(1, Math.round(sec * fps));
      for (let i = 0; i < n; i++) { now += 1000 / fps; state.pointer.last = state.pointer.has ? now : state.pointer.last; tick(1 / fps, now); }
      state.fakeNow = now;
    },
    snapshot(type = "image/png") { draw(); return canvas.toDataURL(type); },
  };

  const initialTheme = getPlaylistTheme(document.documentElement.dataset.musicTheme);
  if (initialTheme) syncMusicLighting(initialTheme, true);
}

// ---------------------------------------------------------------- studio environment (round soft boxes)
function makeStudioEnv(renderer) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 vP; void main(){ float h = vP.y; vec3 top = vec3(0.95, 0.97, 1.0); vec3 hor = vec3(0.62, 0.66, 0.62); vec3 bot = vec3(0.24, 0.27, 0.22);" +
      " vec3 c = h > 0.0 ? mix(hor, top, pow(h, 0.55)) : mix(hor, bot, pow(-h, 0.45)); gl_FragColor = vec4(c, 1.0); }",
  }));
  env.add(dome);
  const disk = (r, x, y, z, I, sx = 1) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(I, I, I * 0.97), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.scale.x = sx; m.lookAt(0, 0, 0); env.add(m);
  };
  disk(2.6, -6, 7.5, 8, 7.5);        // key softbox (upper-left, front)
  disk(4.0, 2, 9, 2, 1.6);           // soft top light
  disk(1.8, 4, 5, -8, 5);            // rim
  disk(1.5, -5, 4, -7, 3);           // rim left
  const pmrem = new THREE.PMREMGenerator(renderer);
  let tex;
  try {
    tex = pmrem.fromScene(env, 0.035).texture;
  } finally {
    pmrem.dispose();
    env.traverse(node => {
      if (node.isMesh) {
        node.geometry?.dispose?.();
        node.material?.dispose?.();
      }
    });
  }
  return tex;
}
