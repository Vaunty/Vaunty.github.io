import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {sanitizeFinals,sanitizeSpotify,sanitizeSteam,getProvider} from '../worker/index.js';

const spotifyId = letter => letter.repeat(22);
const spotifyList = (letter, extra = {}) => ({id:spotifyId(letter),name:`Mix ${letter}`,public:true,owner:{id:'review-owner'},...extra});
const spotifyConfig = (...letters) => ({SPOTIFY_OWNER_ID:'review-owner',SPOTIFY_PLAYLIST_IDS:letters.map(spotifyId).join(',')});
const spotifyCredentials = {SPOTIFY_CLIENT_ID:'dummy-client',SPOTIFY_CLIENT_SECRET:'dummy-secret',SPOTIFY_REFRESH_TOKEN:'dummy-refresh'};
async function runSpotify(t, config, fetcher) {
 const previous=globalThis.fetch, calls=[], jobs=[];
 let cachedResponse;
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});return fetcher(url,options,calls.length);};
 t.after(()=>{globalThis.fetch=previous;});
 const data=await getProvider('spotify',new Request('https://test/v1/activity'),{...spotifyCredentials,...config},{waitUntil:p=>jobs.push(p)},{match:async()=>null,put:async(_key,response)=>{cachedResponse=response;}});
 await Promise.all(jobs);
 return {data,calls,cachedResponse};
}

test('Spotify requires an approved ID, verified owner and explicitly public status',()=>{
 const result=sanitizeSpotify([{items:[
  spotifyList('A',{external_urls:{spotify:'javascript:bad'},owner:{id:'review-owner',email:'private@example.test'},description:'DO_NOT_PUBLISH'}),
  spotifyList('B',{public:false}),spotifyList('C',{public:null}),spotifyList('D',{public:'true'}),
  spotifyList('E',{owner:{id:'another-owner'}}),spotifyList('F',{owner:null}),spotifyList('G'),
  spotifyList('H',{id:'bad'}),null,
 ]}],spotifyConfig('A','B','C','D','E','F','H'));
 assert.deepEqual(result,{playlists:[{id:spotifyId('A'),name:'Mix A',url:`https://open.spotify.com/playlist/${spotifyId('A')}`,image:null}]});
 assert(!JSON.stringify(result).includes('private@example'));assert(!JSON.stringify(result).includes('review-owner'));
});

test('Spotify curation preserves approved order, deduplicates and caps at twelve unique valid IDs',()=>{
 const config=spotifyConfig('C','A','C','B');config.SPOTIFY_PLAYLIST_IDS=`invalid, ${config.SPOTIFY_PLAYLIST_IDS} ,`;
 const result=sanitizeSpotify([{items:[spotifyList('B'),spotifyList('A'),spotifyList('C')]},{items:[spotifyList('A',{name:'Repeated'})]}],config);
 assert.deepEqual(result.playlists.map(p=>p.id),['C','A','B'].map(spotifyId));
 assert.equal(result.playlists[1].name,'Mix A');
 const letters='ABCDEFGHIJKLMNOP'.split('');
 const capped=sanitizeSpotify([{items:letters.map(letter=>spotifyList(letter))}],spotifyConfig(...letters));
 assert.deepEqual(capped.playlists.map(p=>p.id),letters.slice(0,12).map(spotifyId));
});

test('Spotify missing or malformed curation fails closed and malformed pages are ignored',()=>{
 const pages=[null,{items:null},{items:{}},{items:[spotifyList('A')]}];
 for(const config of [{}, {SPOTIFY_OWNER_ID:'review-owner'}, {SPOTIFY_PLAYLIST_IDS:spotifyId('A')},
  {...spotifyConfig('A'),SPOTIFY_OWNER_ID:'  '}, {...spotifyConfig('A'),SPOTIFY_PLAYLIST_IDS:['A']},
  {...spotifyConfig('A'),SPOTIFY_PLAYLIST_IDS:'invalid'}, {...spotifyConfig('A'),SPOTIFY_OWNER_ID:123}]) {
  assert.deepEqual(sanitizeSpotify(pages,config),{playlists:[]});
 }
 assert.deepEqual(sanitizeSpotify(pages),{playlists:[]});
 assert.equal(sanitizeSpotify(pages,spotifyConfig('A')).playlists.length,1);
 assert.deepEqual(sanitizeSpotify({},spotifyConfig('A')),{playlists:[]});
});

test('Spotify covers allow only trusted HTTPS image hosts and omit upstream fields',()=>{
 const badUrls=['javascript:alert(1)','http://i.scdn.co/image/a','https://i.scdn.co.evil.test/image/a',
  'https://evil.test/image/a','https://user:pass@i.scdn.co/image/a','https://i.scdn.co:444/image/a',
  '//i.scdn.co/image/a','https://i.scdn.co/im\nage/a','https://i.scdn.co/'+ 'a'.repeat(2048)];
 const accepted={url:'https://image-cdn-ak.spotifycdn.com/image/cover',width:640,height:640,secret:'DO_NOT_PUBLISH'};
 const data=sanitizeSpotify([{items:[spotifyList('A',{images:[...badUrls.map(url=>({url,width:640,height:640})),accepted]})]}],spotifyConfig('A'));
 assert.deepEqual(data.playlists[0].image,{url:accepted.url,width:640,height:640});
 for(const host of ['i.scdn.co','mosaic.scdn.co','image-cdn-ak.spotifycdn.com','image-cdn-fa.spotifycdn.com']) {
  const image=sanitizeSpotify([{items:[spotifyList('A',{images:[{url:`https://${host}/image/cover`,width:300,height:300}]})]}],spotifyConfig('A')).playlists[0].image;
  assert.equal(image.url,`https://${host}/image/cover`);
 }
 for(const images of [null,{},[],badUrls.map(url=>({url}))]) {
  assert.equal(sanitizeSpotify([{items:[spotifyList('A',{images})]}],spotifyConfig('A')).playlists[0].image,null);
 }
});

test('Spotify image dimensions are positive bounded integers or null, without dropping usable art',()=>{
 for(const [width,height,expected] of [[640,640,[640,640]],[1,8192,[1,8192]],[-1,0,[null,null]],
  ['640',Infinity,[null,null]],[8193,1.5,[null,null]],[undefined,null,[null,null]]]) {
  const result=sanitizeSpotify([{items:[spotifyList('A',{name:'x'.repeat(200),images:[{url:'https://i.scdn.co/image/cover',width,height}]})]}],spotifyConfig('A')).playlists[0];
  assert.deepEqual([result.image.width,result.image.height],expected);assert.equal(result.name.length,160);
 }
});

test('Spotify missing curation avoids token and playlist requests',async t=>{
 const {data,calls}=await runSpotify(t,{},()=>{throw new Error('Must fail closed without fetching');});
 assert.equal(data.status,'ok');assert.deepEqual(data.playlists,[]);assert.equal(calls.length,0);
});

test('Spotify fetches only approved IDs with metadata fields, without enumerating the library',async t=>{
 const config=spotifyConfig('D','A','B','C');
 const {data,calls,cachedResponse}=await runSpotify(t,config,(url,_options,n)=>{
  if(n===1)return Response.json({access_token:'dummy-access'});
  const letter=new URL(url).pathname.split('/').at(-1)[0];
  const extra=letter==='B'?{public:false}:letter==='C'?{owner:{id:'followed-owner'}}:{};
  return Response.json(spotifyList(letter,{...extra,next:'https://untrusted.test/steal',external_urls:{spotify:'javascript:bad'},tracks:{private:'DO_NOT_PUBLISH'}}));
 });
 assert.equal(data.status,'ok');assert.deepEqual(data.playlists.map(p=>p.id),['D','A'].map(spotifyId));assert.equal(calls.length,5);
 assert.deepEqual(calls.slice(1).map(c=>new URL(c.url).pathname),['D','A','B','C'].map(letter=>`/v1/playlists/${spotifyId(letter)}`));
 for(const call of calls.slice(1)) {
  const url=new URL(call.url);assert.equal(url.origin,'https://api.spotify.com');
  assert.deepEqual([...url.searchParams.keys()],['fields']);
  assert.equal(url.searchParams.get('fields'),'id,name,public,owner(id,display_name),images,external_urls');
  assert.equal(call.options.headers.Authorization,'Bearer dummy-access');
 }
 assert(calls.every(c=>c.options.redirect==='manual'));assert.equal(cachedResponse.headers.get('cache-control'),'public, max-age=600');
 assert(!JSON.stringify(data).includes('dummy-'));assert(!JSON.stringify(data).includes('review-owner'));assert(!JSON.stringify(data).includes('DO_NOT_PUBLISH'));
});

test('Spotify deduplicates requests, caps twelve approved IDs and limits concurrency to four',async t=>{
 const letters='ABCDEFGHIJKLMNOP'.split('');let active=0,peak=0;
 const config=spotifyConfig('A',...letters);config.SPOTIFY_PLAYLIST_IDS+=',invalid,https://untrusted.test';
 const {data,calls}=await runSpotify(t,config,async(url,_options,n)=>{
  if(n===1)return Response.json({access_token:'dummy-access'});
  active++;peak=Math.max(peak,active);
  await new Promise(resolve=>setImmediate(resolve));
  active--;
  return Response.json(spotifyList(new URL(url).pathname.split('/').at(-1)[0]));
 });
 assert.equal(data.status,'ok');assert.equal(calls.length,13);assert.equal(peak,4);assert.equal(active,0);
 assert.deepEqual(data.playlists.map(p=>p.id),letters.slice(0,12).map(spotifyId));
 assert.equal(new Set(calls.slice(1).map(c=>c.url)).size,12);
});

test('Spotify reports upstream failure rather than publishing a partial curated shelf',async t=>{
 const {data,calls,cachedResponse}=await runSpotify(t,spotifyConfig('A','B'),(url,_options,n)=>{
  if(n===1)return Response.json({access_token:'dummy-access'});
  return new URL(url).pathname.endsWith(spotifyId('A'))?Response.json(spotifyList('A')):Response.json({error:'DO_NOT_PUBLISH'},{status:503});
 });
 assert.deepEqual(data,{status:'unavailable'});assert.equal(calls.length,3);
 assert.equal(cachedResponse.headers.get('cache-control'),'public, max-age=60');
});

test('Spotify rejects metadata whose identity does not match the requested ID',async t=>{
 const {data}=await runSpotify(t,spotifyConfig('A'),(_url,_options,n)=>Response.json(n===1?{access_token:'dummy-access'}:spotifyList('B')));
 assert.deepEqual(data,{status:'unavailable'});
});

test('Spotify cache keys isolate owner, approved selection and order; other provider keys stay unchanged',async()=>{
 const keys=[];
 const cache={match:async key=>{keys.push(key.url);return Response.json({status:'ok',playlists:[]});}};
 const request=new Request('https://test/v1/activity');
 const variants=[spotifyConfig('A','B'),spotifyConfig('B','A'),spotifyConfig('A'),{...spotifyConfig('A','B'),SPOTIFY_OWNER_ID:'other-owner'},
  {...spotifyConfig('A','B'),SPOTIFY_PLAYLIST_IDS:` ${spotifyId('A')},${spotifyId('B')},${spotifyId('A')} `}];
 for(const env of variants)await getProvider('spotify',request,env,{},cache);
 assert.equal(new Set(keys.slice(0,4)).size,4);assert.equal(keys[0],keys[4]);
 assert(keys.every(key=>/^https:\/\/test\/cache\/v3\/spotify\/[a-f0-9]{64}$/.test(key)));
 for(const name of ['steam','finals'])await getProvider(name,request,{}, {},cache);
 assert.deepEqual(keys.slice(-2),['https://test/cache/v2/steam','https://test/cache/v2/finals']);
});
test('Finals allowlist removes hidden/session fields and preserves mode boundaries',()=>{
 const data=sanitizeFinals({season:'lifetime',modes:[{mode:'casual',capturedAt:'2026-11-06',stats:{kills:12,deaths:6,token:'secret',friends:['private'],wins:-1}},{mode:'ranked',stats:{kills:3}}]},{modes:[{mode:'casual',weapons:[{name:'AKM',kills:2,damage:42,sessionToken:'private'}]}]},'Name#1234');
 assert.deepEqual(data.modes[0].stats,{kills:12,deaths:6});assert.equal(data.modes[1].stats.kills,3);assert(!JSON.stringify(data).includes('private'));assert(!JSON.stringify(data).includes('secret'));assert(data.profileUrl.includes('%23'));
});
test('Private Steam library is unavailable rather than fabricated zero hours',()=>{
 const data=sanitizeSteam({response:{}},{response:{}},'12345678901234567');assert.equal(data.visible,false);assert.equal(data.totalMinutes,null);assert.equal(data.gameCount,null);
});

test('Finals uses verified API fields without treating rounds won as match wins',()=>{
 const result=sanitizeFinals({modes:[{mode:'casual',stats:{kills:36809,deaths:27604,revivesDone:8692,roundsWon:2603,roundsPlayed:5103,scorecards:{},timePlayed:2863640614}}]},{modes:[]},'Name#1234');
 assert.deepEqual(result.modes[0].stats,{kills:36809,deaths:27604,revivesDone:8692,roundsWon:2603,roundsPlayed:5103});
});
test('Steam reports correct recent playtime and lifetime totals without leaking raw fields',()=>{
 const g={appid:123,name:'Game',playtime_forever:120,playtime_2weeks:30,private:'secret'};
 const data=sanitizeSteam({response:{game_count:1,games:[g]}},{response:{games:[g]}},'12345678901234567');assert.equal(data.totalMinutes,120);assert.equal(data.recent[0].recentMinutes,30);assert(!JSON.stringify(data).includes('secret'));
});
test('Upstream errors cannot leak credentials and failed requests are briefly cached',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('SECRET_STEAM_KEY');};
 const jobs=[];let stored;const cache={match:async()=>null,put:async(k,v)=>{stored=v;}};
 try {const data=await getProvider('steam',new Request('https://test/v1/activity'),{STEAM_API_KEY:'SECRET_STEAM_KEY',STEAM_ID:'12345678901234567'},{waitUntil:p=>jobs.push(p)},cache);await Promise.all(jobs);assert.deepEqual(data,{status:'unavailable'});assert.equal(stored.headers.get('cache-control'),'public, max-age=60');} finally {globalThis.fetch=original;}
});
test('Cache hit performs no upstream request',async()=>{
 const data=await getProvider('steam',new Request('https://test/v1/activity'),{}, {},{match:async()=>Response.json({status:'ok',fetchedAt:'older'})});assert.equal(data.fetchedAt,'older');
});

test('Provider redirects are rejected without forwarding the Steam credential',async()=>{
 const original=globalThis.fetch;const jobs=[];
 globalThis.fetch=async(url,options)=>{
  assert.equal(options.redirect,'manual');
  return new Response(null,{status:302,headers:{Location:'https://untrusted.test'}});
 };
 try {
  const data=await getProvider('steam',new Request('https://test/v1/activity'),{STEAM_API_KEY:'private-key',STEAM_ID:'12345678901234567'},{waitUntil:p=>jobs.push(p)},{match:async()=>null,put:async()=>{}});
  await Promise.all(jobs);assert.deepEqual(data,{status:'unavailable'});
 } finally {globalThis.fetch=original;}
});
test('Public route rejects mutations, unrelated origins and unknown paths',async()=>{
 const env={ALLOWED_ORIGIN:'https://vaunty.github.io'};
 for(const [url,init,status] of [['https://test/v1/activity',{method:'POST'},405],['https://test/v1/activity',{headers:{Origin:'https://evil.test'}},403],['https://test/v1/me/privacy',{},404]])assert.equal((await worker.fetch(new Request(url,init),env,{})).status,status);
});

test('Production and preview preflights return the requesting allowed origin',async()=>{
 const env={ALLOWED_ORIGIN:'https://vaunty.github.io',PREVIEW_ORIGIN:'https://preview.example'};
 for(const origin of Object.values(env)) {
  const response=await worker.fetch(new Request('https://test/v1/activity',{method:'OPTIONS',headers:{Origin:origin}}),env,{});
  assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);assert.equal(response.headers.get('Vary'),'Origin');
 }
});
