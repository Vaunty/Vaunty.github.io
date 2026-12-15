import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { bindPhotoGallery } from '../src/photo-gallery.js';
import { TABS, TIMELINE } from '../src/content.js';
import { GALLERY_PHOTOS } from '../src/gallery-photos.js';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const sample = ['First gathering', 'Closing presentation'].map((title, i) => ({
  src: `assets/gallery/photo-${i}.webp`, alt: title, title, caption: 'From my time at Kean.',
  ...(i ? { original: 'assets/gallery/originals/closing-slide.pdf' } : {}),
  href: '#/timeline/well-program', linkLabel: 'Read about WELL',
}));

function setup(t, loadPhotos) {
  const { window } = new JSDOM(html, { url: 'http://localhost/' });
  t.after(() => window.close());
  const doc = window.document, dialog = doc.getElementById('photoAlbum');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  bindPhotoGallery(doc, loadPhotos);
  return { doc, dialog, trigger: doc.getElementById('photoGalleryTrigger'), window };
}

test('milestone links open the requested original and restore focus even if the first open was cancelled', async t => {
  let finishLoading;
  const { doc, dialog, window } = setup(t, () => new Promise(resolve => { finishLoading = resolve; }));
  const openers = sample.map(photo => {
    const source = doc.createElement('a');
    source.href = photo.src;
    source.setAttribute('data-gallery-photo', '');
    doc.body.append(source);
    return source;
  });
  openers[0].click();
  dialog.querySelector('[data-photo-close]').click();
  openers[1].click();
  finishLoading(sample);
  await Promise.resolve();
  const original = dialog.querySelector('[data-photo-original]');
  assert.equal(original.getAttribute('href'), sample[1].original);
  assert.match(original.textContent, /PDF/);
  assert.equal(dialog.querySelector('[data-photo-frame] img').getAttribute('src'), sample[1].src);
  assert.equal(original.target, '_blank');
  dialog.dispatchEvent(new window.Event('cancel', { cancelable: true }));
  assert.equal(doc.activeElement, openers[1]);
  openers[0].click();
  assert.equal(original.getAttribute('href'), sample[0].src);
  assert.doesNotMatch(original.textContent, /PDF/);
});

test('card and timeline gallery links open the intended photos', () => {
  const photos = new Set(GALLERY_PHOTOS.map(photo => photo.src));
  const cards = Object.values(TABS).flatMap(section => section.cards || []);
  const stories = [...cards, ...TIMELINE].filter(item => item.galleryPhoto);
  assert.equal(TABS.research.cards.find(card => card.id === 'debate-coach').galleryPhoto.file, 'debate-coach-poster-session');
  assert.ok([].concat(TIMELINE.find(event => event.id === 'ur2phd-showcase').galleryPhoto).some(photo => photo.file === 'new-orleans-showcase'));
  for (const galleryPhoto of stories.flatMap(story => [].concat(story.galleryPhoto))) {
    assert(photos.has(`assets/gallery/${galleryPhoto.file}.webp`), galleryPhoto.file);
    assert(galleryPhoto.label);
  }
});

test('each gallery record has a distinct preview, thumbnail and full-size destination on disk', async () => {
  for (const paths of [
    GALLERY_PHOTOS.map(photo => photo.src),
    GALLERY_PHOTOS.map(photo => photo.thumb),
    GALLERY_PHOTOS.map(photo => photo.original || photo.src),
  ]) {
    assert.equal(new Set(paths).size, paths.length);
    for (const path of paths) {
      await access(new URL(`../${path}`, import.meta.url));
    }
  }
});

test('gallery records pair contextual labels with distinct destinations', () => {
  const base = 'http://localhost/';
  for (const photo of GALLERY_PHOTOS) {
    assert.equal(Boolean(photo.href), Boolean(photo.linkLabel), photo.title);
    if (photo.href) {
      assert.notEqual(
        new URL(photo.href, base).href,
        new URL(photo.original || photo.src, base).href,
        `${photo.title} repeats its full-size destination`,
      );
    }
  }
  const excerpt = GALLERY_PHOTOS.find(photo => photo.title === 'Which page should the operating system remove?');
  assert.equal(excerpt.original, 'assets/gallery/os-page-replacement-excerpt.pdf');
  assert.equal(excerpt.href, undefined);
});

test('the studio, GMiS and Cornell photos link their own named posts to the right milestones', () => {
  const album = new Map(GALLERY_PHOTOS.map(photo => [photo.src, photo]));
  const milestones = new Map(TIMELINE.map(event => [event.id, event]));
  for (const [event, file, post] of [
    ['radio-2026', 'wknj-radio-panel', 'sherwin-prince_people-say-radio-is-dead-but-share-7525590671500636161'],
    ['gmis-2025', 'gmis-adaptive-learning-poster', 'matthewngoy_gmis2025-edtech-ai-ugcPost-7382906084715413504'],
    ['ifwy-cornell', 'cornell-ifwy-dialogue', 'matthewngoy_earlier-this-month-i-had-the-incredible-ugcPost-7370186890311786496'],
  ]) {
    assert.ok([].concat(milestones.get(event).galleryPhoto).some(photo => photo.file === file), event);
    const photo = album.get(`assets/gallery/${file}.webp`);
    assert.equal(new URL(photo.href).hostname, 'www.linkedin.com');
    assert.ok(new URL(photo.href).pathname.startsWith(`/posts/${post}`));
  }
});

test('the poster session opens from the card with its mobile image, public credit and project link', async t => {
  const { doc, dialog } = setup(t, async () => GALLERY_PHOTOS);
  const { galleryPhoto } = TABS.research.cards.find(card => card.id === 'debate-coach');
  const source = doc.createElement('a');
  source.href = `assets/gallery/${galleryPhoto.file}.webp`;
  source.dataset.galleryPhoto = '';
  doc.body.append(source);
  source.click();
  await Promise.resolve();
  const frame = dialog.querySelector('[data-photo-frame] img');
  const original = dialog.querySelector('[data-photo-original]').getAttribute('href');
  assert.equal(frame.getAttribute('src'), source.getAttribute('href'));
  assert.equal(frame.srcset, `${source.getAttribute('href')} 750w, ${original} 1500w`);
  assert.match(frame.sizes, /max-width: 640px/);
  assert.match(frame.alt, /Three presenters.*poster naming/);
  assert.match(dialog.querySelector('[data-photo-caption]').textContent, /©2026 WiCyS Kean/);
  assert.equal(dialog.querySelector('[data-photo-link]').getAttribute('href'), '#/research/debate-coach');
});

test('the camera loads the album on demand and the linked photos work without WebGL', async t => {
  let calls = 0;
  const { doc, dialog, trigger, window } = setup(t, async () => { calls++; return sample; });
  assert(!trigger.hidden);
  assert.equal(calls, 0);
  assert.equal(dialog.querySelectorAll('img').length, 0);
  trigger.click();
  await Promise.resolve();
  assert.equal(calls, 1);
  assert(dialog.open);
  assert.equal(dialog.querySelector('[data-photo-frame] img').getAttribute('src'), sample[0].src);
  assert(!dialog.querySelector(`img[src="${sample[1].src}"]`));
  dialog.querySelector('[data-photo-next]').click();
  assert.equal(dialog.querySelector('[data-photo-title]').textContent, sample[1].title);
  const thumbnail = dialog.querySelector('[data-photo-index="1"]');
  thumbnail.focus();
  thumbnail.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  assert.equal(doc.activeElement.dataset.photoIndex, '0');
  dialog.dispatchEvent(new window.Event('cancel', { cancelable: true }));
  assert(!dialog.open);
  assert.equal(doc.activeElement, trigger);
  trigger.click();
  assert.equal(calls, 1);
  const link = dialog.querySelector('[data-photo-link]');
  assert.equal(link.hash, sample[0].href);
  link.click();
  assert(!dialog.open);
});

test('unhandled hash changes still dismiss the album', async t => {
  const { dialog, trigger, window } = setup(t, async () => sample);
  trigger.click();
  await Promise.resolve();
  assert(dialog.open);
  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
  assert(!dialog.open);
});

test('a failed collection can retry, and a missing image leaves the caption and milestone link usable', async t => {
  let calls = 0;
  const { dialog, trigger, window } = setup(t, async () => {
    if (++calls === 1) throw Error('collection unavailable');
    return [sample[0]];
  });
  trigger.click();
  await Promise.resolve();
  const retry = dialog.querySelector('[data-photo-retry]');
  assert(!retry.hidden);
  retry.click();
  await Promise.resolve();
  dialog.querySelector('[data-photo-frame] img').dispatchEvent(new window.Event('error'));
  assert.match(dialog.querySelector('[data-photo-frame]').textContent, /could not be loaded/);
  assert.equal(dialog.querySelector('[data-photo-caption]').textContent, sample[0].caption);
  assert(!dialog.querySelector('[data-photo-link]').hidden);
  assert(dialog.querySelector('[data-photo-navigation]').hidden);
});

test('equivalent or missing contextual links stay hidden across gallery navigation', async t => {
  const items = [
    sample[0],
    {
      src: 'assets/gallery/page-removal.webp',
      original: 'assets/gallery/page-removal.pdf',
      alt: 'A page replacement slide.',
      title: 'Page replacement',
      caption: 'A three-slide excerpt.',
    },
    {
      src: 'assets/gallery/same-document.webp',
      original: 'assets/gallery/same-document.pdf',
      alt: 'Another document preview.',
      title: 'Same document',
      caption: 'The contextual URL resolves to the same document.',
      href: 'http://localhost/assets/gallery/same-document.pdf',
      linkLabel: 'Open the same document',
    },
    {
      ...sample[1],
      src: 'assets/gallery/external-document.webp',
      original: 'assets/gallery/external-document.pdf',
      href: 'https://example.com/source',
      linkLabel: 'Read the external source',
    },
  ];
  const { dialog, trigger, window } = setup(t, async () => items);
  trigger.click();
  await Promise.resolve();
  const link = dialog.querySelector('[data-photo-link]');
  const original = dialog.querySelector('[data-photo-original]');

  assert(!link.hidden);
  assert.equal(link.getAttribute('href'), sample[0].href);
  dialog.querySelector('[data-photo-next]').click();
  assert(link.hidden);
  assert.equal(link.textContent, '');
  assert(!link.hasAttribute('href'));
  assert(!link.hasAttribute('target'));
  assert(!link.hasAttribute('rel'));
  assert(!link.hasAttribute('aria-label'));
  assert.equal(original.getAttribute('href'), items[1].original);
  assert.match(original.textContent, /PDF/);
  assert.equal(dialog.querySelectorAll('.photo-album-links a:not([hidden])[href]').length, 1);

  dialog.querySelector('[data-photo-frame] img').dispatchEvent(new window.Event('error'));
  assert.match(dialog.querySelector('[data-photo-frame]').textContent, /could not be loaded/);
  assert.equal(original.getAttribute('href'), items[1].original);
  assert(!original.hidden);

  dialog.querySelector('[data-photo-next]').click();
  assert(link.hidden, 'absolute and relative versions of one URL are equivalent');
  dialog.querySelector('[data-photo-next]').click();
  assert(!link.hidden);
  assert.equal(link.getAttribute('href'), items[3].href);
  assert.equal(link.target, '_blank');
  assert.match(link.rel, /noopener/);
  dialog.querySelector('[data-photo-prev]').click();
  assert(link.hidden, 'previous navigation clears the stale external action');
  dialog.querySelector('[data-photo-prev]').click();
  assert(link.hidden);
  dialog.querySelector('[data-photo-prev]').click();
  assert(!link.hidden);
  assert.equal(link.getAttribute('href'), sample[0].href);
  assert.equal(link.target, '');
});

test('local slide excerpts and external documents open separately and preserve the active photo', async t => {
  const documents = ['assets/gallery/slides.pdf', 'https://www.coursera.org/learn/foundations-of-cybersecurity'];
  const items = [sample[0], ...documents.map(href => ({ ...sample[1], href }))];
  const { dialog, trigger } = setup(t, async () => items);
  trigger.click();
  await Promise.resolve();
  const link = dialog.querySelector('[data-photo-link]');
  for (const href of documents) {
    dialog.querySelector('[data-photo-next]').click();
    assert.equal(link.getAttribute('href'), href);
    assert.equal(link.target, '_blank');
    assert.match(link.rel, /noopener/);
    assert.match(link.getAttribute('aria-label'), /opens in a new tab/);
    link.click();
    assert(dialog.open);
  }
  dialog.querySelector('[data-photo-next]').click();
  assert.equal(link.target, '');
  assert(!link.hasAttribute('aria-label'));
  link.click();
  assert(!dialog.open);
});

test('a photo opened from its own card does not link straight back to that card', async t => {
  const photos = [...sample, {
    src: 'assets/gallery/photo-2.webp', alt: 'Seoul', title: 'Seoul', caption: 'From IFWY.',
    href: '#/timeline/ifwy-seoul', linkLabel: 'Read about IFWY Seoul',
  }];
  const { doc, dialog, trigger } = setup(t, async () => photos);
  const card = doc.createElement('article');
  card.id = 'card-timeline-well-program';
  card.dataset.cardId = 'well-program';
  const source = doc.createElement('a');
  source.href = photos[0].src;
  source.dataset.galleryPhoto = '';
  card.append(source);
  doc.body.append(card);
  const link = dialog.querySelector('[data-photo-link]');
  const next = () => dialog.querySelector('[data-photo-next]').click();
  source.click();
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(dialog.querySelector('[data-photo-frame] img').getAttribute('src'), photos[0].src);
  assert.equal(link.hidden, true);
  next();
  assert.equal(link.hidden, true, 'every photo of the opening milestone skips the loop');
  next();
  assert.equal(link.hidden, false, 'another milestone is still one click away');
  assert.equal(link.getAttribute('href'), '#/timeline/ifwy-seoul');
  dialog.querySelector('[data-photo-close]').click();
  // From the camera there is no card to return to, so the milestone link is useful.
  trigger.click();
  dialog.querySelector('[data-photo-prev]').click();
  assert.equal(link.hidden, false);
  assert.equal(link.getAttribute('href'), '#/timeline/well-program');
});
