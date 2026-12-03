import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { PLAYLIST_THEMES } from '../src/playlist-themes.js';
import { playlistCover } from '../src/playlist-covers.js';

const catalog = Object.values(PLAYLIST_THEMES);
const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise=new Promise(done=>{resolve=done;}); return {promise,resolve}; };
let caseId=0;
async function setup(t, fetcher) {
  const dom=new JSDOM('<main><div id="body"></div></main>',{url:'http://localhost:4173'});
  const previous=globalThis.fetch;
  globalThis.fetch=fetcher;
  t.after(()=>{ globalThis.fetch=previous; dom.window.close(); });
  const {renderActivity}=await import(`../src/activity.js?ui-case=${++caseId}`);
  const connectSpotify=async()=>{
    const listeners={};
    dom.window.onSpotifyIframeApiReady({createController(element,options,callback){
      const frame=dom.window.document.createElement('iframe');frame.src=`https://open.spotify.com/embed/playlist/${options.uri.split(':').at(-1)}`;
      frame.title='Spotify player';element.replaceWith(frame);
      callback({addListener(name,handler){listeners[name]=handler;},pause(){},destroy(){frame.remove();},loadEntity(uri){frame.src=`https://open.spotify.com/embed/playlist/${uri.split(':').at(-1)}`;}});
      listeners.ready?.();
    }});
    await settle();
    return listeners;
  };
  return {dom,body:dom.window.document.getElementById('body'),renderActivity,connectSpotify};
}
const payload = () => ({
  steam:{status:'ok',visible:true,profileUrl:'https://steamcommunity.com/id/TheBadAzzMatt/',gameCount:2,totalMinutes:180,recent:[{appId:620,name:'Portal 2',minutes:120,recentMinutes:60}],mostPlayed:[],fetchedAt:'2026-11-12T12:00:00Z'},
  finals:{
    status:'ok',
    profileUrl:'https://finals.id/player/Girbaud%238191',
    modes:[
      {mode:'casual',capturedAt:'2026-11-12T12:00:00Z',stats:{kills:1200,deaths:800,roundsWon:90,roundsPlayed:160,revivesDone:310}},
      {mode:'ranked',capturedAt:'2026-11-13T12:00:00Z',stats:{kills:400,deaths:200,roundsWon:30,roundsPlayed:40,revivesDone:90}},
    ],
    weapons:[
      {mode:'casual',items:[{name:'AKM',kills:500,damage:140000},{name:'FCAR',kills:220,damage:64000},{name:'XP-54',kills:190,damage:50000},{name:'M11',kills:40,damage:10000}]},
      {mode:'ranked',items:[{name:'AKM',kills:180,damage:52000},{name:'XP-54',kills:120,damage:31000}]},
    ],
  },
  spotify:{status:'ok',playlists:[{id:catalog[0].id,name:'A public mix'}]},
});
const response=data=>({ok:true,json:async()=>data});

test('Off duty hides Steam, consolidates THE FINALS highlights, and keeps Spotify players opt-in',async t=>{
  const request=deferred();let calls=0;
  const {dom,body,renderActivity,connectSpotify}=await setup(t,()=>{calls++;return request.promise;});
  const ready=renderActivity(body);
  assert.equal(body.querySelector('[data-service="steam"]'),null,'Steam card is hidden on Off duty');
  assert.equal(body.querySelector('a[href*="steamcommunity"]'),null,'Steam profile link is hidden');
  assert.match(body.querySelector('[data-service="finals"] a').href,/finals.id/);
  assert.equal(body.querySelectorAll('iframe').length,0);
  await settle();assert.equal(calls,1);
  request.resolve(response(payload()));await ready;
  assert.equal(body.querySelector('[data-service="steam"]'),null);
  assert.equal(body.querySelector('a[href*="steamcommunity"]'),null);
  const finalsText = body.querySelector('[data-service="finals"]').textContent;
  assert.match(finalsText,/Eliminations1,600/);
  assert.match(finalsText,/K\/D ratio1\.6/);
  assert.match(finalsText,/Rounds won120 \(60%\)/);
  assert.match(finalsText,/Revives400/);
  assert.doesNotMatch(finalsText,/Deaths|Rounds played/,'Cluttered raw losses/deaths are omitted from highlights');
  const weaponItems = [...body.querySelectorAll('[data-service="finals"] .activity-list li')];
  assert.equal(weaponItems.length,3,'Consolidates to top 3 weapons across modes');
  assert.match(weaponItems[0].textContent,/AKM.*680 eliminations/);
  assert.match(weaponItems[1].textContent,/XP-54.*310 eliminations/);
  assert.match(weaponItems[2].textContent,/FCAR.*220 eliminations/);
  assert.equal(body.querySelectorAll('iframe').length,0);
  for (const anchor of body.querySelectorAll('a[target="_blank"]')) {
    assert.match(anchor.getAttribute('aria-label') || anchor.textContent,/opens in a new tab/);
    assert.match(anchor.rel,/noopener/);
  }
  body.querySelector('[data-playlist]').click();
  assert.equal(dom.window.document.querySelectorAll('script[src*="spotify"]').length,1);
  await connectSpotify();
  assert.match(dom.window.document.querySelector('iframe').src,/open.spotify.com\/embed\/playlist\//);
  assert.equal(dom.window.document.querySelector('[data-player-name]').textContent,'A public mix');
  assert.equal(dom.window.document.querySelector('[data-player-state]').textContent,'Press play in Spotify.');
});

test('Roblox features three games, reveals the other credits and gives each destination one link',async t=>{
  const {body,renderActivity}=await setup(t,()=>Promise.resolve(response(payload())));
  await renderActivity(body);
  const card=body.querySelector('.activity-playtesting');
  const titles=list=>[...list.querySelectorAll('.playtest-name')].map(name=>name.textContent);
  assert.deepEqual(titles(card.querySelector(':scope > .playtest-games')),['Cursed Gear','Towerbound','K Piece']);
  const more=card.querySelector('.playtest-others');
  assert.equal(more.open,false);
  more.querySelector('summary').click();
  assert.equal(more.open,true);
  assert.equal(titles(more).length,11);
  assert.match(more.querySelector('summary').textContent,/\(11\)/);
  assert.match(card.querySelector('header img').src,/roblox-classic-wordmark\.webp$/);
  const prose=[...card.querySelectorAll('.playtest-description a')].map(a=>[a.textContent,new URL(a.href).pathname.split('/')[2]]);
  assert.deepEqual(prose,[['Deepwoken','4111023553'],['Rogue Lineage','3016661674'],['Anime Battle Arena (ABA)','1458767429']]);
  assert.match(card.querySelector('.playtest-description').textContent,/Deepwoken won Best New Experience.*2022 Roblox Innovation Awards.*Rogue Lineage earned a Sleeper Hit nomination.*7th Annual Bloxy Awards/);
  const urls=[...card.querySelectorAll('a[href]')].map(a=>a.href);
  assert.equal(new Set(urls).size,urls.length);
  assert.equal(urls.filter(url=>url.includes('/games/5566910963/')).length,1);
});

test('Curated covers stay intact, linked and safely labeled without loading a player or API script',async t=>{
  const data=payload();
  data.spotify.playlists=[{id:catalog[1].id,image:{url:'https://untrusted.example/cover'}},
    {id:catalog[0].id,name:'<img src=x onerror=alert(1)>',url:'javascript:bad()',ownerName:'Test owner',image:{url:'https://i.scdn.co/image/complete-cover',width:640,height:640}}];
  const {dom,body,renderActivity}=await setup(t,()=>Promise.resolve(response(data)));
  await renderActivity(body);
  const cards=[...body.querySelectorAll('.spotify-playlist')];
  assert.equal(cards.length,8);
  assert.deepEqual(cards.map(card=>card.querySelector('.spotify-artwork img').getAttribute('src')),catalog.map(p=>playlistCover(p.id)));
  assert.equal(cards[0].querySelector('.spotify-playlist-name').textContent,'<img src=x onerror=alert(1)>');
  assert.equal(cards[0].querySelector('a').href,`https://open.spotify.com/playlist/${catalog[0].id}`);
  assert.match(cards[0].textContent,/Test owner/); assert.equal(cards[0].querySelector('.spotify-logo').alt,'Spotify');
  assert.equal(cards[0].querySelector('.spotify-playlist-name img'),null);
  assert.equal(dom.window.document.querySelectorAll('iframe,script').length,0);
  cards[0].querySelector('.spotify-artwork img').dispatchEvent(new dom.window.Event('error'));
  assert.equal(cards[0].querySelector('.spotify-artwork img'),null); assert.match(cards[0].textContent,/Artwork unavailable/);
});

test('non-Roblox activity cards avoid duplicate links while Spotify keeps local and external actions distinct',async t=>{
  const {body,renderActivity}=await setup(t,()=>Promise.resolve(response(payload())));
  await renderActivity(body);
  for(const card of body.querySelectorAll('.activity-card:not(.activity-playtesting)')){
    const hrefs=[...card.querySelectorAll('a[href]')].map(anchor=>anchor.href);
    assert.equal(new Set(hrefs).size,hrefs.length,`${card.querySelector('h3')?.textContent} repeats a destination`);
  }
  for(const slide of body.querySelectorAll('.spotify-playlist')){
    const localControl=slide.querySelector('button[data-playlist]');
    const externalLinks=slide.querySelectorAll('a[href]');
    assert(localControl,'each playlist has a local player control');
    assert.equal(externalLinks.length,1,'each playlist has one external destination');
    assert.match(externalLinks[0].href,/^https:\/\/open\.spotify\.com\/playlist\//);
    assert.match(localControl.getAttribute('aria-label'),/load its Spotify player/);
  }
});

test('Spotify carousel navigates with buttons, dots and arrow keys without selecting a playlist',async t=>{
  const data=payload();
  data.spotify.playlists=['A','B','C'].map(letter=>({id:letter.repeat(22),name:`Mix ${letter}`}));
  const {dom,body,renderActivity}=await setup(t,()=>Promise.resolve(response(data)));
  await renderActivity(body);
  const track=body.querySelector('.spotify-playlist-grid');
  Object.defineProperty(track,'clientWidth',{value:300});
  track.scrollTo=({left})=>{track.scrollLeft=left;};
  const counter=body.querySelector('[data-gallery-counter]');
  assert.equal(counter.textContent,'1 / 8');
  assert.equal(body.querySelector('[data-gallery-prev]').disabled,true);
  body.querySelector('[data-gallery-next]').click();
  assert.equal(counter.textContent,'2 / 8'); assert.equal(track.scrollLeft,300);
  assert.equal(body.querySelector('[data-gallery-dot="1"]').getAttribute('aria-current'),'true');
  track.children[1].querySelector('.spotify-cover-button').focus();
  dom.window.document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.equal(dom.window.document.activeElement,track.children[2].querySelector('.spotify-cover-button'));
  assert.equal(counter.textContent,'3 / 8'); assert.equal(body.querySelector('[data-gallery-next]').disabled,false);
  body.querySelector('[data-gallery-dot="7"]').click();
  assert.equal(counter.textContent,'8 / 8'); assert.equal(body.querySelector('[data-gallery-next]').disabled,true);
  body.querySelector('[data-gallery-dot="0"]').click();
  assert.equal(counter.textContent,'1 / 8'); assert.equal(track.scrollLeft,0);
  assert.equal(dom.window.document.querySelector('.spotify-player-dock'),null);
});

test('Partial retries share one request and preserve successful cards and an open Spotify player',async t=>{
  const second=deferred();let calls=0;
  const partial=payload();partial.finals={status:'unavailable'};
  const {dom,body,renderActivity,connectSpotify}=await setup(t,()=>++calls===1?Promise.resolve(response(partial)):second.promise);
  await renderActivity(body);
  const retry=body.querySelector('[data-activity-retry]');
  assert.equal(retry.hidden,false);assert.equal(retry.disabled,false);
  body.querySelector('[data-playlist]').click();
  await connectSpotify();
  const player=dom.window.document.querySelector('iframe'),spotifyCell=body.querySelector('[data-service="spotify"]');
  const spotifyContent=spotifyCell.firstElementChild;
  retry.focus();retry.click();retry.click();
  assert.equal(retry.disabled,true);assert.equal(retry.textContent,'Retrying…');
  await settle();assert.equal(calls,2);
  const another=dom.window.document.createElement('div');dom.window.document.body.appendChild(another);
  const anotherReady=renderActivity(another);
  await settle();assert.equal(calls,2,'Re-entry shares the in-flight retry');
  second.resolve(response(payload()));await anotherReady;await settle();
  assert.equal(dom.window.document.querySelector('iframe'),player,'Retry does not stop the loaded playlist');
  assert.equal(spotifyCell.firstElementChild,spotifyContent,'Fresh successful cards are not rebuilt');
  assert.equal(retry.hidden,true);
  assert.equal(body.querySelector('[data-activity-status]').textContent,'Activity updated.');
  assert.equal(dom.window.document.activeElement,body.querySelector('[data-activity-status]'),'Successful retry has a stable focus destination');
  assert.match(another.querySelector('[data-service="finals"]').textContent,/Casual, Ranked/);
  await renderActivity(another);
  assert.equal(calls,2,'Successes remain cached across visits');
});

test('All eight covers work before the feed responds; enrichment preserves focus, slide and player',async t=>{
  const request=deferred();
  const {dom,body,renderActivity,connectSpotify}=await setup(t,()=>request.promise);
  const ready=renderActivity(body);
  const doc=dom.window.document, track=body.querySelector('.spotify-playlist-grid');
  const buttons=[...track.querySelectorAll('[data-playlist]')];
  assert.deepEqual(buttons.map(b=>b.dataset.playlist),catalog.map(p=>p.id));
  assert.equal(track.closest('[data-service]').getAttribute('aria-busy'),'false');
  assert.equal(doc.querySelector('script,iframe'),null);
  Object.defineProperty(track,'clientWidth',{value:300});
  track.scrollTo=({left})=>{track.scrollLeft=left;};
  body.querySelector('[data-gallery-dot="1"]').click();
  buttons[1].click();
  const events=await connectSpotify();
  events.playback_started({data:{playingURI:'spotify:track:test'}});
  buttons[1].focus();
  const frame=doc.querySelector('iframe'), art=buttons[1].querySelector('img');
  const data=payload();
  data.spotify.playlists=[{id:catalog[1].id,name:'New title',ownerName:'Playlist curator'},{id:catalog[0].id,name:'First title'}];
  request.resolve(response(data)); await ready;
  assert.equal(doc.activeElement,buttons[1]); assert.equal(doc.querySelector('iframe'),frame);
  assert.equal(buttons[1].querySelector('img'),art); assert.equal(buttons[1].getAttribute('aria-pressed'),'true');
  assert.equal(buttons[1].getAttribute('aria-label'),'Select New title and load its Spotify player');
  assert.equal(body.querySelector('[data-gallery-counter]').textContent,'2 / 8');
  assert.equal(doc.querySelector('[data-player-state]').textContent,'Playing on Spotify');
});

test('Network and decoding failures leave a usable retry, while disconnected services do not suggest retrying',async t=>{
  let calls=0;
  const {body,renderActivity}=await setup(t,async()=>{
    calls++;
    if (calls===1) throw new Error('network');
    if (calls===2) return {ok:true,json:async()=>{throw new Error('bad JSON');}};
    return response({finals:{status:'not_connected'},spotify:{status:'not_connected'}});
  });
  await renderActivity(body);
  const retry=body.querySelector('[data-activity-retry]');
  assert.equal(retry.hidden,false);assert.match(body.textContent,/temporarily unavailable/);
  assert.equal(body.querySelectorAll('.activity-card:not(.activity-playtesting) a[target="_blank"]').length,9);
  const games=[...body.querySelectorAll('.activity-playtesting .playtest-games a')];
  assert(games.length>=10&&games.every(a=>/^https:\/\/www\.roblox\.com\//.test(a.href)),'playtest tiles link to Roblox');
  assert.deepEqual([...body.querySelectorAll('.spotify-playlist a')].map(a=>a.href),catalog.map(p=>'https://open.spotify.com/playlist/'+p.id));
  retry.click();await settle();
  assert.equal(calls,2);assert.equal(retry.disabled,false);assert.equal(retry.hidden,false);
  retry.click();await settle();
  assert.equal(calls,3);assert.equal(retry.hidden,true);
  assert.equal(body.querySelectorAll('[data-service] .activity-note').length,2);
  assert.match(body.textContent,/Not connected yet/);
});

test('A late activity response cannot replace another section',async t=>{
  const request=deferred();let calls=0;
  const {body,renderActivity}=await setup(t,()=>{calls++;return request.promise;});
  const ready=renderActivity(body);
  await settle();assert.equal(calls,1);
  body.innerHTML='<h2>Research</h2><p>Keep this section.</p>';
  request.resolve(response(payload()));await ready;
  assert.equal(body.innerHTML,'<h2>Research</h2><p>Keep this section.</p>');
  assert.equal(body.querySelector('.activity-grid'),null);
});

test('Retry remains visible after its short failure cache expires',async t=>{
  const request=deferred();let calls=0;
  const {body,renderActivity}=await setup(t,()=>++calls===1?Promise.resolve({ok:false}):request.promise);
  await renderActivity(body);
  const retry=body.querySelector('[data-activity-retry]');
  const originalNow=Date.now;Date.now=()=>originalNow()+31000;
  t.after(()=>{Date.now=originalNow;});
  retry.click();await settle();
  assert.equal(calls,2);assert.equal(retry.hidden,false);assert.equal(retry.disabled,true);
  request.resolve({ok:false});await settle();
  assert.equal(retry.hidden,false);assert.equal(retry.disabled,false);
});

for (const outcome of ['load','error']) {
  test('A changed cover keeps its local image until the CDN reports '+outcome,async t=>{
    const request=deferred(), created=[];
    const {dom,body,renderActivity}=await setup(t,()=>request.promise);
    const ready=renderActivity(body);
    const buttons=[...body.querySelectorAll('[data-playlist]')], old=buttons.map(button=>button.querySelector('img'));
    const doc=dom.window.document, create=doc.createElement.bind(doc);
    doc.createElement=(type,...args)=>{const el=create(type,...args);if(type==='img')created.push(el);return el;};
    const changed='https://i.scdn.co/image/ab67706c0000da84aaaaaaaaaaaaaaaaaaaaaaaa';
    const data=payload(); data.spotify.playlists=[{id:catalog[1].id,image:changed}];
    buttons[1].focus(); request.resolve(response(data)); await ready;
    const images=()=>buttons.map(button=>button.querySelector('img'));
    assert.deepEqual(images(),old,'Every original stays visible while the changed cover is pending');
    assert.deepEqual(created.map(img=>img.src),[changed],'Only the one changed ID starts a download');
    created[0].dispatchEvent(new dom.window.Event(outcome));
    const expected=old.slice(); if(outcome==='load') expected[1]=created[0];
    assert.deepEqual(images(),expected); assert.equal(doc.activeElement,buttons[1]);
  });
}
