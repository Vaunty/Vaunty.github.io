import { linkedinPostsFor } from './linkedin-posts.js';
import { esc } from './util.js';

function sourceLink({ href, label, gallery }) {
  const url = esc(href);
  const external = !gallery && !href.startsWith('#/');
  const attributes = gallery ? ' data-gallery-photo aria-haspopup="dialog" aria-controls="photoAlbum"'
    : external ? ' target="_blank" rel="noopener noreferrer"' : '';
  const newTab = external ? '<span class="sr-only"> (opens in a new tab)</span>' : '';
  const icon = gallery ? '⤢' : external ? '↗' : '→';
  return `<a class="source-link entry-source" href="${url}"${attributes}><span>${esc(label)}</span><span class="source-direction" aria-hidden="true">${icon}</span>${newTab}</a>`;
}

export function linkGroup(links, label = 'Links', className = 'entry-links') {
  const anchors = links.map(sourceLink);
  if (links.length < 2) return anchors.join('');
  return `<details class="entry-disclosure ${className}"><summary>${esc(label)} <span class="entry-count">(${links.length})</span></summary>
    <ul class="source-links">${anchors.map(anchor => `<li>${anchor}</li>`).join('')}</ul></details>`;
}

// LinkedIn can expose the same activity as a feed URL or a descriptive slug.
function postKey(href) {
  return href.match(/^https:\/\/(?:www\.)?linkedin\.com\/(?:feed\/update\/urn:li:(?:activity|share|ugcPost):|posts\/[^?#]*?-(?:activity|share|ugcPost)-)(\d+)/i)?.[1] || href;
}

export function entryLinks(tab, card) {
  const posts = linkedinPostsFor(tab, card.id);
  const postKeys = new Set(posts.map(post => postKey(post.href)));
  const sources = [...(card.link ? [{ href: card.link, label: card.linkLabel || 'Learn more' }] : []), ...(card.links || [])]
    .filter(link => !postKeys.has(postKey(link.href)));
  if (posts.length === 1) sources.push({ href: posts[0].href, label: 'LinkedIn · ' + posts[0].label });
  // A card may point at one gallery photo or a list of them. Several photos get
  // their own list so they don't bury the sources.
  const photos = [].concat(card.galleryPhoto || []).map(photo => ({ href: `assets/gallery/${photo.file}.webp`, label: photo.label, gallery: true }));
  if (photos.length < 2) sources.push(...photos);
  const references = linkGroup(sources) + (photos.length > 1 ? linkGroup(photos, 'Photos', 'entry-photos') : '');
  return posts.length > 1 ? references + linkGroup(posts, 'LinkedIn posts', 'linkedin-posts') : references;
}
