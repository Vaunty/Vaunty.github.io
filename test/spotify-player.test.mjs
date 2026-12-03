import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { curatedPlaylists, getSpotifyPlayer, normalizePlaylists, paletteFromPixels, spotifyImage } from '../src/spotify-player.js';
import { playlistCover } from '../src/playlist-covers.js';

const A = { id:'A'.repeat(22), name:'Quiet hours', url:'https://open.spotify.com/playlist/'+'A'.repeat(22) };
const B = { id:'B'.repeat(22), name:'On the move', url:'https://open.spotify.com/playlist/'+'B'.repeat(22) };
const settle = () => new Promise(resolve => setImmediate(resolve));
function setup(t) {
  const dom = new JSDOM(`<main id="activity"><article class="spotify-playlist"><button data-playlist="${A.id}">A</button></article><article class="spotify-playlist"><button data-playlist="${B.id}">B</button></article></main>`, {url:'http://localhost:4173'});
  const doc = dom.window.document, player = getSpotifyPlayer(doc), controllers = [], callbacks = [];
  let deferController = false;
  const api = {createController(element, options, callback) {
    const frame = doc.createElement('iframe'); frame.src = `https://open.spotify.com/embed/playlist/${options.uri.split(':').at(-1)}`;
    element.replaceWith(frame);
    const listeners = new Map();
    const controller = {frame, loads:[], pauses:0, destroys:0,
      addListener(name, handler) {listeners.set(name, handler);},
      emit(name, data) {listeners.get(name)?.({data});},
      pause() {this.pauses++;}, destroy() {this.destroys++; frame.remove();},
      play() {assert.fail('Selecting a card must not pretend autoplay or issue play commands');},
      loadEntity(uri) {this.loads.push(uri); frame.src=`https://open.spotify.com/embed/playlist/${uri.split(':').at(-1)}`;},
    };
    controllers.push(controller);
    const finish=()=>{callback(controller);controller.emit('ready',{});};
    if (deferController) callbacks.push(finish); else finish();
  }};
  t.after(()=>{ player.close(); dom.window.close(); });
  return {dom, doc, player, controllers, callbacks, ready() {dom.window.onSpotifyIframeApiReady(api);}, defer() {deferController=true;} };
}

test('Playlist data stays ordered and canonical while rejecting invalid IDs, duplicate entries and unsafe artwork', () => {
  const list=normalizePlaylists({playlists:[{...A,name:' A ',image:{url:'https://i.scdn.co/image/example'}},
    {...B,url:'javascript:alert(1)',image:{url:'https://i.scdn.co.attacker.test/cover'}},A,{id:'not-a-playlist'}]});
  assert.deepEqual(list.map(item=>item.id),[A.id,B.id]);
  assert.equal(list[0].name,'A'); assert.equal(list[0].image,'https://i.scdn.co/image/example');
  assert.equal(list[1].image,null); assert.equal(list[1].url,B.url);
  for (const input of ['http://i.scdn.co/image/a','https://user:password@i.scdn.co/a','https://i.scdn.co:1234/a','javascript:alert(1)','https://example.com/a']) assert.equal(spotifyImage(input),null);
  assert.equal(spotifyImage('https://mosaic.scdn.co/640/a'),'https://mosaic.scdn.co/640/a');
  assert.equal(spotifyImage('https://image-cdn-ak.spotifycdn.com/image/a'),'https://image-cdn-ak.spotifycdn.com/image/a');
  assert.deepEqual(normalizePlaylists({playlists:null}),[]);
});

test('Palette sampling ignores transparent padding and black/white borders', () => {
  const sample = new Uint8ClampedArray([255,255,255,255, 0,0,0,255, 0,255,0,0, 180,60,90,255]);
  assert.deepEqual(paletteFromPixels(sample),[180,60,90]);
  assert.equal(paletteFromPixels(new Uint8ClampedArray(16)),null);
});

test('The eight curated links, order and matching local thumbnails survive partial or unavailable metadata', () => {
  const local=curatedPlaylists(), first=local[0], last=local.at(-1);
  assert.equal(local.length,8);
  assert.deepEqual(local.map(p=>p.name),['Matthew','Mood Junkie','Meticulous Discordance','People Who Make Good Impressions Usually Suck','Truth','Shinshu','Music To Rot To','Tune In']);
  const items=[{...last,ownerName:'Artist'},A,{...first,name:'New title',image:'https://evil.test/art'},last];
  assert.deepEqual(curatedPlaylists({status:'unavailable',playlists:items}),local);
  const updated=curatedPlaylists({status:'ok',playlists:items});
  assert.deepEqual(updated.map(p=>p.url),local.map(p=>p.url));
  assert.deepEqual(updated.map(p=>p.image),local.map(p=>playlistCover(p.id)));
  assert.equal(updated[0].name,'New title'); assert.equal(updated.at(-1).ownerName,'Artist');
  assert.deepEqual(normalizePlaylists({playlists:[first,last]}).map(p=>p.image),[first.image,last.image]);
  assert.equal(normalizePlaylists({playlists:[{...first,image:last.image}]})[0].image,null);
  assert.equal(normalizePlaylists({playlists:[{...A,image:first.image}]})[0].image,null);
});

test('Selection loads one lazy official player; switching reuses it and only playback events mark playing', async t => {
  const {doc,player,ready,controllers}=setup(t);
  assert.equal(getSpotifyPlayer(doc),player);
  assert.equal(doc.querySelectorAll('script,iframe,.spotify-player-dock').length,0);
  const first=player.select(A), second=player.select(B);
  assert.equal(doc.querySelectorAll('script[src="https://open.spotify.com/embed/iframe-api/v1"]').length,1);
  assert.equal(doc.querySelectorAll('iframe').length,0);
  assert.equal(player.state,'loading'); assert.equal(doc.documentElement.dataset.musicTheme,B.id);
  ready(); await Promise.all([first,second]);
  assert.equal(controllers.length,1); const controller=controllers[0], frame=controller.frame;
  assert.equal(doc.querySelectorAll('iframe').length,1); assert(frame.src.includes(B.id));
  assert.equal(player.state,'ready'); assert.match(doc.querySelector('[data-player-state]').textContent,/Press play/);
  controller.emit('playback_started',{playingURI:'spotify:track:real-track'});
  assert.equal(player.state,'playing');
  controller.emit('playback_update',{isPaused:false,isBuffering:true,position:0}); assert.equal(player.state,'buffering');
  controller.emit('playback_update',{isPaused:true,isBuffering:false,position:1200}); assert.equal(player.state,'paused');
  await player.select(A);
  assert.equal(player.state,'selected'); assert.equal(doc.querySelector('iframe'),frame);
  assert.deepEqual(controller.loads,[`spotify:playlist:${A.id}`]); assert.equal(controller.pauses,1);
  controller.emit('playback_started',{playingURI:'spotify:track:real-track'});
  controller.emit('playback_update',{playingURI:'spotify:track:real-track',isPaused:false,isBuffering:false,position:2000});
  assert.equal(player.state,'selected','Late previous-track events do not claim that the newly selected playlist is playing');
  controller.emit('playback_update',{isPaused:false,isBuffering:false});
  assert.equal(player.state,'selected','A switch needs an identifiable track event');
  controller.emit('playback_started',{playingURI:'spotify:track:new-track'});
  assert.equal(player.state,'playing');
  assert.equal(doc.querySelector(`[data-playlist="${A.id}"]`).getAttribute('aria-pressed'),'true');
  assert.equal(doc.querySelector(`[data-playlist="${B.id}"]`).getAttribute('aria-pressed'),'false');
  player.close(); assert.equal(doc.querySelectorAll('iframe,.spotify-player-dock').length,0);
  assert.equal(doc.documentElement.dataset.musicTheme,undefined);
  controller.emit('playback_started',{playingURI:'spotify:track:stale'});
  assert.equal(player.state,'idle'); assert.equal(doc.documentElement.dataset.musicPlayback,undefined);
});

test('Replacing activity content preserves the single player and theme; reset colors does not stop playback', async t => {
  const {doc,player,ready,controllers}=setup(t);
  const loading=player.select(A); ready(); await loading;
  controllers[0].emit('playback_started',{playingURI:'spotify:track:test'});
  const frame=doc.querySelector('iframe');
  doc.getElementById('activity').innerHTML='<h2>Projects</h2>';
  assert.equal(doc.querySelector('iframe'),frame); assert(frame.isConnected);
  assert.equal(doc.documentElement.dataset.musicTheme,A.id); assert.equal(player.state,'playing');
  doc.querySelector('[data-player-collapse]').click();
  assert(doc.querySelector('.spotify-player-dock').classList.contains('is-collapsed'));
  assert.equal(doc.querySelector('[data-player-collapse]').getAttribute('aria-expanded'),'false');
  assert.equal(doc.querySelector('.spotify-player-content').inert,true);
  assert.equal(doc.querySelector('.spotify-player-footer').hidden,true);
  assert.equal(doc.querySelector('.spotify-player-heading [data-player-name]'),null);
  doc.querySelector('[data-player-collapse]').click();
  assert.equal(doc.querySelector('[data-player-collapse]').getAttribute('aria-expanded'),'true');
  assert.equal(doc.querySelector('.spotify-player-content').inert,false);
  assert.equal(doc.querySelector('.spotify-player-footer').hidden,false);
  assert.equal(doc.querySelector('iframe'),frame);
  player.resetColors(); assert.equal(doc.documentElement.dataset.musicTheme,undefined);
  assert.equal(player.state,'playing'); assert.equal(controllers[0].pauses,0);
  doc.querySelector('[data-player-close]').click();
  assert.equal(controllers[0].destroys,1); assert.equal(controllers[0].pauses,1);
  assert.equal(frame.isConnected,false);
});

test('Confirming a preview reuses the iframe and continues to report playback for that playlist', async t => {
  const {doc,player,ready,controllers}=setup(t);
  const initial=player.select(A); ready(); await initial;
  player.collapse();
  player.previewTheme(B);
  assert.equal(doc.querySelector('[data-player-collapse]').getAttribute('aria-expanded'),'false');
  await player.select(B);
  assert.equal(doc.querySelector('[data-player-collapse]').getAttribute('aria-expanded'),'true');
  assert.equal(doc.querySelector('iframe'),controllers[0].frame);
  assert.deepEqual(controllers[0].loads,[`spotify:playlist:${B.id}`]);
  controllers[0].emit('playback_started',{playingURI:'spotify:track:new-track'});
  assert.equal(player.state,'playing');
});

test('Closing during initialization destroys late controllers and a subsequent selection creates just one live frame', async t => {
  const {doc,player,ready,controllers,callbacks,defer}=setup(t); defer();
  const first=player.select(A); ready(); await settle();
  assert.equal(callbacks.length,1); player.close();
  const second=player.select(B); await settle();
  assert.equal(callbacks.length,2);
  callbacks[0](); callbacks[1](); await Promise.all([first,second]);
  assert.equal(controllers[0].destroys,1);
  assert.equal(doc.querySelectorAll('iframe').length,1); assert.equal(doc.querySelector('iframe'),controllers[1].frame);
  assert.equal(player.selectedId,B.id);
});

test('API failures stay honest and allow a fresh explicit retry without retaining a broken player', async t => {
  const {doc,player,ready,controllers}=setup(t);
  const failed=player.select(A); doc.querySelector('script').dispatchEvent(new doc.defaultView.Event('error')); await failed;
  assert.equal(player.state,'error'); assert.equal(doc.querySelectorAll('iframe').length,0);
  assert.match(doc.querySelector('[data-player-state]').textContent,/unavailable/);
  const retry=player.select(A); ready(); await retry;
  assert.equal(controllers.length,1); assert.equal(player.state,'ready');
  controllers[0].loadEntity=()=>{throw new Error('controller disconnected');};
  await player.select(B); assert.equal(player.state,'error'); assert.equal(doc.querySelectorAll('iframe').length,0);
  await player.select(B); assert.equal(controllers.length,2); assert.equal(doc.querySelectorAll('iframe').length,1);
});

test('A cover is sampled once and stale palette results cannot override reset colors or a newer choice', async t => {
  const {dom,doc,player,ready}=setup(t); const images=[];
  dom.window.Image=class { constructor(){images.push(this);} set src(value){this.url=value;} };
  t.mock.method(dom.window.HTMLCanvasElement.prototype,'getContext',function(){
    assert.equal(this.width,24); assert.equal(this.height,24);
    return {drawImage(){},getImageData(){return {data:new Uint8ClampedArray([180,60,90,255])};}};
  });
  const art={...A,image:{url:'https://i.scdn.co/image/test-palette-reset'}};
  const first=player.select(art); ready(); await first; assert.equal(images.length,1);
  player.resetColors(); images[0].onload(); await settle();
  assert.equal(doc.documentElement.dataset.musicTheme,undefined, 'Late extraction respects Reset colors');
  await player.select(art); await settle(); assert.equal(images.length,1,'A cached palette does not reread pixels');
  assert.equal(doc.documentElement.dataset.musicTheme,A.id);
  const other={...B,image:{url:'https://i.scdn.co/image/test-palette-stale'}};
  await player.select(other); await player.select(A);
  const before=doc.documentElement.style.getPropertyValue('--music-page');
  images[1].onload(); await settle();
  assert.equal(doc.documentElement.dataset.musicTheme,A.id);
  assert.equal(doc.documentElement.style.getPropertyValue('--music-page'),before);
});

test('CORS-blocked color extraction retains a safe fallback and does not break the player', async t => {
  const {dom,doc,player,ready}=setup(t);
  dom.window.Image=class {set src(value){queueMicrotask(()=>this.onload?.());}};
  t.mock.method(dom.window.HTMLCanvasElement.prototype,'getContext',()=>({drawImage(){},getImageData(){throw new Error('tainted canvas');}}));
  const selection=player.select({...A,image:{url:'https://image-cdn-fa.spotifycdn.com/image/cors-test'}}); ready(); await selection; await settle();
  assert.equal(player.state,'ready'); assert.equal(doc.documentElement.dataset.musicTheme,A.id);
  assert.match(doc.documentElement.style.getPropertyValue('--music-page'),/^rgb\(/);
  assert.equal(doc.querySelectorAll('iframe').length,1);
});

test('Bundled cover identities survive CDN and query changes; a changed ID updates only its own playlist', () => {
  const local=curatedPlaylists(), first=local[0];
  const original='ab67706c0000da84a58367c4f983cd78522ae041';
  const changed='https://i.scdn.co/image/ab67706c0000da84aaaaaaaaaaaaaaaaaaaaaaaa';
  const live=image=>curatedPlaylists({status:'ok',playlists:[{id:first.id,image}]});
  assert.deepEqual(curatedPlaylists({status:'unavailable',playlists:[{id:first.id,image:changed}]}),local);
  assert.deepEqual(live('https://image-cdn-ak.spotifycdn.com/image/'+original+'?v=1'),local);
  assert.deepEqual(live('https://example.com/image/'+original),local);
  assert.deepEqual(live(changed).map(p=>p.image),[changed,...local.slice(1).map(p=>p.image)]);
});
