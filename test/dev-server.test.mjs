import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { request } from 'node:http';
import { createPreviewServer } from '../scripts/dev-server.mjs';

async function fixture(t, fetchImpl) {
  const folder = await mkdtemp(join(tmpdir(), 'portfolio-preview-'));
  const directory = join(folder, 'dist');
  await mkdir(directory);
  await writeFile(join(directory, 'index.html'), '<h1>Local preview</h1>');
  await writeFile(join(directory, 'model.glb'), new Uint8Array([103, 108, 84, 70]));
  await writeFile(join(folder, 'secret.txt'), 'outside static root');
  await symlink(folder, join(directory, 'outside'), process.platform === 'win32' ? 'junction' : 'dir');
  const server = createPreviewServer({ directory, fetchImpl });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(folder, { recursive: true, force: true });
  });
  return { base: `http://127.0.0.1:${server.address().port}`, directory };
}

test('The trailer supports byte probes and seeking', async t => {
  const { base, directory } = await fixture(t);
  await writeFile(join(directory, 'clip.mp4'), '012345');
  const read = range => fetch(base + '/clip.mp4', { headers: { Range: range } });
  const probe = await read('bytes=0-1');
  assert.equal(probe.status, 206);
  assert.equal(probe.headers.get('content-type'), 'video/mp4');
  assert.equal(probe.headers.get('content-range'), 'bytes 0-1/6');
  assert.equal(await probe.text(), '01');
  assert.equal(await (await read('bytes=4-')).text(), '45');
  assert.equal((await read('bytes=6-')).status, 416);
});

test('A running preview begins serving the site as soon as its first build appears', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'portfolio-first-build-'));
  const directory = join(folder, 'dist');
  const server = createPreviewServer({ directory });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(folder, { recursive: true, force: true });
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  assert.equal((await fetch(url)).status, 404);
  await mkdir(directory);
  await writeFile(join(directory, 'index.html'), 'First build');
  const published = await fetch(url);
  assert.equal(published.status, 200);
  assert.equal(await published.text(), 'First build');
});

test('Local preview serves static assets without exposing files outside dist', async t => {
  const { base } = await fixture(t, () => { throw new Error('Static requests must not proxy'); });
  const html = await fetch(base);
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type'), /text\/html/);
  assert.match(await html.text(), /Local preview/);
  const model = await fetch(`${base}/model.glb`, { method: 'HEAD' });
  assert.equal(model.status, 200);
  assert.equal(model.headers.get('content-type'), 'model/gltf-binary');
  assert.equal((await model.arrayBuffer()).byteLength, 0);
  for (const path of ['/%2e%2e%5csecret.txt', '/.env', '/outside/secret.txt']) {
    const response = await fetch(base + path, { headers: { 'If-None-Match': '*' } });
    assert.equal(response.status, 403, path);
    assert.doesNotMatch(await response.text(), /outside static root/);
  }
  const foreignHost = await new Promise((resolve, reject) => {
    const call = request(base, { headers: { Host: 'unrelated.example' } }, response => {
      response.resume(); resolve(response.statusCode);
    });
    call.on('error', reject); call.end();
  });
  assert.equal(foreignHost, 403);
});

test('Activity proxy uses only its fixed public URL, drops browser headers, and caches concurrent reads', async t => {
  const calls = [];
  const data = { steam: { status: 'ok', visible: false }, finals: { status: 'unavailable' }, spotify: { status: 'not_connected' } };
  const { base } = await fixture(t, async (url, options) => {
    calls.push({ url, options });
    return Response.json(data);
  });
  const responses = await Promise.all(Array.from({ length: 3 }, () => fetch(`${base}/v1/activity`, {
    headers: { Origin: 'http://localhost:4173', Cookie: 'private=do-not-forward', Authorization: 'do-not-forward', 'If-None-Match': '*' },
  })));
  for (const response of responses) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('etag'), null); assert.equal(response.headers.get('last-modified'), null);
    assert.deepEqual(await response.json(), data);
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://matthew-portfolio-activity.matthew-portfolio.workers.dev/v1/activity');
  assert.deepEqual(calls[0].options.headers, { Accept: 'application/json' });
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal((await fetch(`${base}/v1/activity?url=https://elsewhere.example`)).status, 400);
  assert.equal((await fetch(`${base}/v1/activity`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/v1/activity`, { method: 'HEAD' })).status, 405);
  assert.equal(calls.length, 1);
});

test('Activity failure returns the UI unavailable state without leaking upstream details', async t => {
  const { base } = await fixture(t, async () => { throw new Error('Sensitive upstream details'); });
  const response = await fetch(`${base}/v1/activity`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    steam: { status: 'unavailable' }, finals: { status: 'unavailable' }, spotify: { status: 'unavailable' },
  });
});

test('Unchanged static GET and HEAD use validators without returning the asset again', async t => {
  const { base } = await fixture(t, () => { throw new Error('Static requests must not proxy'); });
  const first = await fetch(`${base}/model.glb`);
  assert.equal(first.status, 200); assert.equal((await first.arrayBuffer()).byteLength, 4);
  const etag = first.headers.get('etag'), modified = first.headers.get('last-modified');
  assert.match(etag, /^W\/"[^"]+"$/); assert(Number.isFinite(Date.parse(modified)));
  assert.equal(first.headers.get('cache-control'), 'no-cache');
  for (const condition of [etag, etag.slice(2), `"unrelated", ${etag}`, '*']) {
    const cached = await fetch(`${base}/model.glb`, { headers: { 'If-None-Match': condition } });
    assert.equal(cached.status, 304, condition); assert.equal((await cached.arrayBuffer()).byteLength, 0);
    assert.equal(cached.headers.get('etag'), etag); assert.equal(cached.headers.get('last-modified'), modified);
    assert.equal(cached.headers.get('cache-control'), 'no-cache'); assert.equal(cached.headers.get('content-length'), null);
  }
  const head = await fetch(`${base}/model.glb`, { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.headers.get('content-length'), '4');
  assert.equal(head.headers.get('etag'), etag); assert.equal((await head.arrayBuffer()).byteLength, 0);
  const cachedHead = await fetch(`${base}/model.glb`, { method: 'HEAD', headers: { 'If-None-Match': etag } });
  assert.equal(cachedHead.status, 304); assert.equal((await cachedHead.arrayBuffer()).byteLength, 0);
});

test('If-None-Match takes precedence over dates and date-only reloads use HTTP second precision', async t => {
  const { base, directory } = await fixture(t, () => { throw new Error('Static requests must not proxy'); });
  const date = new Date('2026-01-02T03:04:05.678Z');
  await utimes(join(directory, 'model.glb'), date, date);
  const initial = await fetch(`${base}/model.glb`); await initial.arrayBuffer();
  const etag = initial.headers.get('etag'), modified = initial.headers.get('last-modified');
  assert.equal(modified, 'Fri, 02 Jan 2026 03:04:05 GMT');
  for (const [headers, status] of [
    [{ 'If-Modified-Since': modified }, 304],
    [{ 'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT' }, 200],
    [{ 'If-Modified-Since': 'not a date' }, 200],
    [{ 'If-None-Match': '"different"', 'If-Modified-Since': modified }, 200],
    [{ 'If-None-Match': '', 'If-Modified-Since': modified }, 200],
    [{ 'If-None-Match': 'invalid *', 'If-Modified-Since': modified }, 200],
    [{ 'If-None-Match': `invalid ${etag}`, 'If-Modified-Since': modified }, 200],
    [{ 'If-None-Match': etag, 'If-Modified-Since': 'Thu, 01 Jan 2026 00:00:00 GMT' }, 304],
  ]) {
    const response = await fetch(`${base}/model.glb`, { headers });
    assert.equal(response.status, status, JSON.stringify(headers));
    assert.equal((await response.arrayBuffer()).byteLength, status === 304 ? 0 : 4);
  }
});

test('A changed same-size asset invalidates its ETag even when its original mtime is preserved', async t => {
  const { base, directory } = await fixture(t, () => { throw new Error('Static requests must not proxy'); });
  const file = join(directory, 'model.glb'), date = new Date('2026-01-02T03:04:05.000Z');
  await utimes(file, date, date);
  const initial = await fetch(`${base}/model.glb`); await initial.arrayBuffer();
  const etag = initial.headers.get('etag'), modified = initial.headers.get('last-modified');
  await writeFile(file, new Uint8Array([1, 2, 3, 4]));
  await utimes(file, date, date);
  const updated = await fetch(`${base}/model.glb`, { headers: { 'If-None-Match': etag, 'If-Modified-Since': modified } });
  assert.equal(updated.status, 200); assert.notEqual(updated.headers.get('etag'), etag);
  assert.equal(updated.headers.get('last-modified'), modified);
  assert.deepEqual([...new Uint8Array(await updated.arrayBuffer())], [1, 2, 3, 4]);
  const staleHead = await fetch(`${base}/model.glb`, { method: 'HEAD', headers: { 'If-None-Match': etag } });
  assert.equal(staleHead.status, 200); assert.equal(staleHead.headers.get('content-length'), '4');
  assert.equal((await staleHead.arrayBuffer()).byteLength, 0);
  const freshHead = await fetch(`${base}/model.glb`, { method: 'HEAD', headers: { 'If-None-Match': updated.headers.get('etag') } });
  assert.equal(freshHead.status, 304); assert.equal((await freshHead.arrayBuffer()).byteLength, 0);
});

test('Only loopback pages use the local activity route', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  try {
    for (const hostname of ['localhost', '127.0.0.1', 'vaunty.github.io', 'localhost.example']) {
      Object.defineProperty(globalThis, 'location', { configurable: true, value: { hostname } });
      const { ACTIVITY } = await import(`../src/activity-config.js?host=${hostname}`);
      assert.equal(ACTIVITY.endpoint, ['localhost', '127.0.0.1'].includes(hostname)
        ? '/v1/activity' : 'https://matthew-portfolio-activity.matthew-portfolio.workers.dev/v1/activity');
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'location', original); else delete globalThis.location;
  }
});
