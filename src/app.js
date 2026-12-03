// Bind native navigation, the guide and music controls before requesting WebGL.
import './site-ui.js';
import { bindPhotoGallery } from './photo-gallery.js';

bindPhotoGallery(document, async () => (await import('./gallery-photos.js')).GALLERY_PHOTOS);

import('./hero.js').catch(() => {
  const root = document.querySelector('[data-mascot]');
  if (!root) return;
  root.classList.add('mascot-fallback');
  const status = root.querySelector('.mascot-loading');
  if (status) status.textContent = 'The 3D scene is unavailable. You can still browse the portfolio.';
});
