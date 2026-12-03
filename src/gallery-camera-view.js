import * as THREE from 'three';

// The rendered poster is the first paint. The same camera becomes a live object
// on interaction, without adding a model request to the home scene's startup.
export function bindGalleryCamera(trigger, loader, reduceMotion) {
  const mount = trigger?.querySelector('[data-gallery-camera]');
  if (!mount) return;
  let loading, renderer, frame = 0, contextLost = false;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  const model = new THREE.Group();
  const key = new THREE.DirectionalLight(0xfff1da, 1.2);
  key.position.set(2, 2.6, 3);
  const fill = new THREE.DirectionalLight(0xd8f2ff, 0.38);
  fill.position.set(-2, 1.2, 2);
  const rim = new THREE.DirectionalLight(0xffffff, 1.25);
  rim.position.set(0.4, 1.8, -1.7);
  scene.add(model, key, fill, rim, new THREE.HemisphereLight(0xffffff, 0xbdb5a6, 1.55));
  let target = 0, view = 0;

  function draw() {
    frame = 0;
    if (!renderer || contextLost || !mount.clientWidth || !mount.clientHeight) return;
    view = reduceMotion() ? 0 : view + (target - view) * 0.23;
    const width = mount.clientWidth, height = mount.clientHeight;
    const density = Math.min(4, window.devicePixelRatio || 1);
    if (renderer.domElement.width !== Math.floor(width * density) || renderer.domElement.height !== Math.floor(height * density)) {
      renderer.setDrawingBufferSize(width, height, density);
      // Fit the same 4:3 composition as the still in wide and narrow controls.
      const aspect = width / height;
      const halfWidth = Math.max(1.24, 0.93 * aspect);
      camera.left = -halfWidth;
      camera.right = halfWidth;
      camera.top = halfWidth / aspect;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
    }
    const yaw = Math.atan2(0.44, 1) + view;
    camera.position.set(Math.sin(yaw) * 4, 1.17, Math.cos(yaw) * 4);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    mount.dataset.cameraLive = '';
    if (!reduceMotion() && Math.abs(target - view) > 0.004) schedule();
  }
  function schedule() {
    if (!frame && renderer && !contextLost) frame = requestAnimationFrame(draw);
  }
  function load() {
    if (loading) return;
    loading = loader.loadAsync('assets/gallery-camera.glb').then(({scene: asset}) => {
      const bounds = new THREE.Box3().setFromObject(asset);
      const size = bounds.getSize(new THREE.Vector3());
      const extent = Math.max(size.x, size.y, size.z);
      if (!(extent > 0 && Number.isFinite(extent))) return;
      const center = bounds.getCenter(new THREE.Vector3());
      model.add(asset);
      asset.position.sub(center);
      model.scale.setScalar(2.25 / extent);
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      renderer = new THREE.WebGLRenderer({canvas, alpha: true, antialias: true, powerPreference: 'low-power'});
      renderer.setClearColor(0, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.84;
      canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        contextLost = true;
        delete mount.dataset.cameraLive;
      });
      canvas.addEventListener('webglcontextrestored', () => {
        contextLost = false;
        schedule();
      });
      mount.append(canvas);
      new ResizeObserver(schedule).observe(mount);
      schedule();
    }).catch(() => { /* The poster and the native gallery button remain usable. */ });
  }
  trigger.addEventListener('focus', load, {once: true});
  trigger.addEventListener('pointerenter', load, {once: true});
  trigger.addEventListener('pointerdown', load, {once: true});
  trigger.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reduceMotion()) return;
    const rect = trigger.getBoundingClientRect();
    target = ((event.clientX - rect.left) / rect.width - 0.5) * 0.44;
    schedule();
  });
  trigger.addEventListener('pointerleave', () => { target = 0; schedule(); });
}
