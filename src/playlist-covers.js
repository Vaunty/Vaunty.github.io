import { getPlaylistTheme } from './playlist-themes.js';

// The public Spotify embed lists three renditions of each artwork, sharing
// the same identity suffix. Widths below come from the actual JPEGs.
const savedArtwork = new Map([
  ['1jnMkCPD1snqvxCpGg1LmK', { key: 'a58367c4f983cd78522ae041', width: 299, maxWidth: 639 }],
  ['4uWz0EbBaX2JYr0WZuSZIO', { key: 'b78cb844f6ef51020f3b789d', width: 300, maxWidth: 640 }],
  ['1Q61vcCiQXKx8ISI06V2tU', { key: '3942740ece09b23512fd99fd', width: 300, maxWidth: 640 }],
  ['7pXG6CGuoCmuZJzPFSjakI', { key: '1f3e0626c8418d2b9f40706a', width: 300, maxWidth: 640 }],
  ['66Dxmsf5mrsMl40Ti46Bdq', { key: '63901f363cd441f69546d1b0', width: 299, maxWidth: 500 }],
  ['79X9r55BVhpq6hMDFHEgdu', { key: '89a362b4b9a438b1a22db2db', width: 300, maxWidth: 300 }],
  ['2PzK0gNvZSTBCIQA2YCAM7', { key: 'b3c4743ca29f4371a7a9a057', width: 300, maxWidth: 640 }],
  ['6KBdW7kmx06LRLIoZqwTsf', { key: '8e55567edd5ee5210a77123b', width: 300, maxWidth: 640 }],
]);

// These original thumbnails match the eight hand-picked playlists. Only the
// catalog supplies filenames, including when Spotify metadata is unavailable.
export function playlistCover(id) {
  const theme = getPlaylistTheme(id);
  return theme ? `assets/playlist-covers/${theme.slug}.jpg` : null;
}

export function playlistCoverSources(id) {
  const art = savedArtwork.get(id);
  const theme = getPlaylistTheme(id);
  if (!art || !theme) return '';
  const folder = 'assets/playlist-covers';
  const file = theme.slug + '.jpg';
  const variants = [`${folder}/thumbs/${file} 64w`, `${folder}/${file} ${art.width}w`];
  if (art.maxWidth > art.width) variants.push(`${folder}/hires/${file} ${art.maxWidth}w`);
  return variants.join(', ');
}

// The caller passes a normalized local path or a validated Spotify CDN URL.
export function curatedCover(id, image) {
  const local = playlistCover(id);
  if (!local || !image || image === local) return local;
  const match = new URL(image).pathname.match(/^\/image\/ab67706c0000(?:6c11|da84|bebb)([a-f0-9]{24})$/);
  return match && match[1] === savedArtwork.get(id)?.key ? local : image;
}
