import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { primePlaylistArtwork } from '../src/activity.js';

test('Spotify carousel primes the selected and adjacent lazy artwork before scrolling', () => {
  const dom = new JSDOM(`<div id="track">${Array.from({ length: 5 }, (_, index) =>
    `<article><span class="spotify-artwork"><img src="${index}.jpg" loading="lazy"></span></article>`).join('')}</div>`);
  const track = dom.window.document.getElementById('track');
  const images = () => [...track.querySelectorAll('img')].map(image => image.loading || image.getAttribute('loading'));

  primePlaylistArtwork(track, 2);
  assert.deepEqual(images(), ['lazy', 'eager', 'eager', 'eager', 'lazy']);

  for (const image of track.querySelectorAll('img')) image.loading = 'lazy';
  primePlaylistArtwork(track, 0);
  assert.deepEqual(images(), ['eager', 'eager', 'lazy', 'lazy', 'lazy']);
  dom.window.close();
});
