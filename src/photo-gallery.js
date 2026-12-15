export function closePhotoGalleryForRoute(doc) {
  const dialog = doc.getElementById('photoAlbum');
  if (dialog?.open && typeof dialog.close === 'function') dialog.close();
}

// Keep the photo collection and its image requests off the home loading path.
export function bindPhotoGallery(doc, loadPhotos) {
  const trigger = doc.getElementById('photoGalleryTrigger');
  const dialog = doc.getElementById('photoAlbum');
  if (!trigger || typeof dialog?.showModal !== 'function') return;

  const part = name => dialog.querySelector(`[data-photo-${name}]`);
  const frame = part('frame'), strip = part('strip'), status = part('status');
  const view = part('view'), retry = part('retry'), link = part('link');
  let photos = null, pending = false, current = 0;
  let opener = trigger, requestedImage = null;

  const sameDestination = (first, second) => {
    if (!first || !second) return false;
    try {
      return new URL(first, doc.baseURI).href === new URL(second, doc.baseURI).href;
    } catch {
      return first === second;
    }
  };
  // The #/tab/card route of the card a photo was opened from (cards use id="card-<tab>-<card>").
  const openerRoute = () => {
    const card = opener?.closest?.('[id^="card-"][data-card-id]');
    const cardId = card?.dataset.cardId;
    if (!cardId || !card.id.endsWith(`-${cardId}`)) return '';
    const tab = card.id.slice('card-'.length, -(cardId.length + 1));
    return tab ? `#/${tab}/${cardId}` : '';
  };

  const camera = doc.createElement('img');
  camera.sizes = '(max-width: 440px) 32px, 48px';
  camera.srcset = 'assets/gallery-camera-small.webp 192w, assets/gallery-camera.webp 640w';
  camera.src = 'assets/gallery-camera.webp';
  camera.alt = '';
  camera.decoding = 'async';
  camera.fetchPriority = 'low';
  const cameraArt = trigger.querySelector('[data-gallery-camera]');
  camera.addEventListener('error', () => { camera.remove(); });
  cameraArt.append(camera);
  trigger.hidden = false;

  function select(index) {
    if (!photos?.length) return;
    const fromStrip = strip.contains(doc.activeElement);
    current = (index + photos.length) % photos.length;
    const photo = photos[current];
    const image = doc.createElement('img');
    image.alt = photo.alt;
    image.decoding = 'async';
    image.addEventListener('error', () => {
      if (!frame.contains(image)) return;
      frame.textContent = 'This image could not be loaded.';
    }, { once: true });
    frame.replaceChildren(image);
    if (photo.widths) {
      const [preview, native] = photo.widths;
      // The caption sits beside the picture on desktop. Portrait photos also
      // hit the frame's height limit well before they fill its column.
      image.sizes = photo.portrait
        ? '(max-width: 640px) min(19.7dvh, 10rem), min(27.6dvh, 15.75rem)'
        : '(max-width: 640px) calc(100vw - 3rem), min(64vw, 36rem)';
      image.srcset = `${photo.src} ${preview}w, ${photo.original} ${native}w`;
    }
    image.src = photo.src;
    const original = part('original');
    const originalHref = photo.original || photo.src;
    original.href = originalHref;
    const label = photo.original?.endsWith('.pdf') ? 'Open excerpt (PDF)' : 'Full-size image';
    original.textContent = label + ' ↗';
    original.setAttribute('aria-label', label + ' (opens in a new tab)');
    part('title').textContent = photo.title;
    part('caption').textContent = photo.caption;
    const contextualHref = photo.href || '';
    // A photo opened from a card shouldn't offer a link straight back to that card.
    const showContextualLink = Boolean(contextualHref) && !sameDestination(contextualHref, originalHref)
      && !sameDestination(contextualHref, openerRoute());
    link.hidden = !showContextualLink;
    if (showContextualLink) {
      link.textContent = photo.linkLabel || 'Read more';
      link.href = contextualHref;
    } else {
      link.textContent = '';
      link.removeAttribute('href');
    }
    if (showContextualLink && !contextualHref.startsWith('#/')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', `${link.textContent} (opens in a new tab)`);
    } else {
      link.removeAttribute('target');
      link.removeAttribute('rel');
      link.removeAttribute('aria-label');
    }
    const count = `${current + 1} / ${photos.length}`;
    part('count').textContent = count;
    part('announcement').textContent = `Photo ${current + 1} of ${photos.length}. ${photo.title}`;
    for (const [i, button] of Array.from(strip.children).entries()) {
      button.tabIndex = i === current ? 0 : -1;
      if (i === current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    const button = strip.children[current];
    if (fromStrip) button.focus({ preventScroll: true });
    // Only scroll the thumbnail strip. Arrowing through photos should leave
    // both the caption and the page behind the dialog where the visitor put them.
    const difference = button.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    if (difference < 0) strip.scrollLeft += difference - 4;
    else if (difference + button.offsetWidth > strip.clientWidth) {
      strip.scrollLeft += difference + button.offsetWidth - strip.clientWidth + 4;
    }
  }

  async function populate() {
    if (photos || pending) return;
    pending = true;
    retry.hidden = true;
    status.hidden = false;
    status.textContent = 'Loading photos…';
    try {
      const items = await loadPhotos();
      if (!dialog.open) return;
      if (!items.length) {
        status.textContent = 'There are no photos in this gallery yet.';
        return;
      }
      photos = items;
      const buttons = items.map((photo, index) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.dataset.photoIndex = String(index);
        button.setAttribute('aria-label', `Photo ${index + 1}: ${photo.title}`);
        button.textContent = String(index + 1).padStart(2, '0');
        if (photo.thumb) {
          const image = doc.createElement('img');
          image.alt = '';
          image.decoding = 'async';
          image.loading = 'lazy';
          image.addEventListener('error', () => { button.textContent = String(index + 1); }, { once: true });
          image.src = photo.thumb;
          button.replaceChildren(image);
        }
        return button;
      });
      strip.replaceChildren(...buttons);
      status.hidden = true;
      view.hidden = false;
      part('navigation').hidden = items.length === 1;
      showRequestedPhoto();
    } catch {
      status.textContent = 'The photo collection could not be loaded.';
      retry.hidden = false;
    } finally {
      pending = false;
    }
  }

  function showRequestedPhoto() {
    const index = requestedImage ? photos.findIndex(photo => photo.src === requestedImage) : current;
    select(index < 0 ? 0 : index);
  }

  function openAlbum(from, imageSrc) {
    if (dialog.open) return;
    opener = from;
    requestedImage = imageSrc;
    dialog.showModal();
    if (photos) showRequestedPhoto();
    else void populate();
  }

  trigger.addEventListener('click', () => openAlbum(trigger, null));
  doc.addEventListener('click', event => {
    const source = event.target.closest?.('a[data-gallery-photo]');
    if (!source || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openAlbum(source, source.getAttribute('href'));
  });
  retry.addEventListener('click', populate);
  function closeAlbum() {
    dialog.close();
    (opener.isConnected ? opener : trigger).focus({ preventScroll: true });
  }
  part('close').addEventListener('click', closeAlbum);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeAlbum();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) closeAlbum();
  });
  // A milestone link is real navigation. Let the site's existing hash router
  // put keyboard focus on the linked card once the modal is out of the way.
  link.addEventListener('click', event => {
    if (!link.target && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) dialog.close();
  });
  // Invalid or otherwise unhandled hash edits still dismiss the modal. Valid
  // section routes close it in the router callback before restoring focus.
  doc.defaultView.addEventListener('hashchange', () => closePhotoGalleryForRoute(doc));
  part('prev').addEventListener('click', () => select(current - 1));
  part('next').addEventListener('click', () => select(current + 1));
  strip.addEventListener('click', event => {
    const button = event.target.closest('[data-photo-index]');
    if (button) select(Number(button.dataset.photoIndex));
  });
  dialog.addEventListener('keydown', event => {
    if (!photos?.length || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: photos.length - 1 }[event.key];
    if (typeof target === 'number') {
      event.preventDefault();
      select(target);
    }
  });
}
