import { esc } from './util.js';

export const BREAKBRICKS_GALLERY_PHOTO = Object.freeze({
  src: 'assets/gallery/breakbricks-scoring-playtest.webp',
  original: 'assets/gallery/originals/breakbricks-scoring-playtest.jpg',
  widths: [960, 1483],
  thumb: 'assets/gallery/thumbs/breakbricks-scoring-playtest.webp',
  alt: 'BreakBricks gameplay after a Red-team score, with a glowing blue goal ring, a 1–0 scoreboard, YOU SCORED feedback, and the ball reset to center.',
  title: 'Scoring in BreakBricks',
  caption: 'Frankie and I playtested BreakBricks together over Discord. Here a throw lands in the ring: Red goes up 1–0, and the game confirms the goal and resets the gold ball to center.',
  href: '#/projects/breakbricks-roblox',
  linkLabel: 'Explore the BreakBricks project',
});

export function breakbricksFigure(variant = 'project') {
  const photo = BREAKBRICKS_GALLERY_PHOTO;
  const timeline = variant === 'timeline';
  const sizes = timeline
    ? 'auto, (max-width: 550px) calc(100vw - 3rem), min(34vw, 28rem)'
    : 'auto, (max-width: 600px) calc(100vw - 3.2rem), (max-width: 1099px) 42vw, 34rem';
  return `<figure class="breakbricks-gameplay breakbricks-gameplay--${timeline ? 'timeline' : 'project'}">
    <a href="${esc(photo.src)}" data-gallery-photo aria-haspopup="dialog" aria-controls="photoAlbum" aria-label="Open the BreakBricks scoring playtest in the photo gallery">
      <img src="${esc(photo.src)}" srcset="${esc(photo.src)} ${photo.widths[0]}w, ${esc(photo.original)} ${photo.widths[1]}w" sizes="${esc(sizes)}" width="1483" height="780" loading="lazy" decoding="async" alt="${esc(photo.alt)}">
      <span aria-hidden="true">View playtest ↗</span>
    </a>
    <figcaption>${esc(photo.caption)}</figcaption>
  </figure>`;
}
