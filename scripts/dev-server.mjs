import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const activityURL = 'https://matthew-portfolio-activity.matthew-portfolio.workers.dev/v1/activity';
const unavailable = { steam: { status: 'unavailable' }, finals: { status: 'unavailable' }, spotify: { status: 'unavailable' } };
const types = {
  '.mp4': 'video/mp4',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.woff2': 'font/woff2',
};
const within = (root, target) => {
  const path = relative(root, target);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
};

function notModified(headers, etag, modified) {
  // GET and HEAD use weak comparison. Presence of If-None-Match takes
  // precedence even when none of its tags match the current representation.
  const candidates = headers['if-none-match'];
  if (candidates !== undefined) {
    const value = (Array.isArray(candidates) ? candidates.join(',') : candidates).trim();
    if (value === '*') return true;
    if (!/^(?:W\/)?"[\x21\x23-\x7e\x80-\xff]*"(?:[ \t]*,[ \t]*(?:W\/)?"[\x21\x23-\x7e\x80-\xff]*")*$/.test(value)) return false;
    const current = etag.replace(/^W\//, '');
    const tags = value.match(/(?:W\/)?"[^"]*"/g) || [];
    return tags.some(tag => tag.replace(/^W\//, '') === current);
  }
  const since = headers['if-modified-since'];
  if (typeof since !== 'string') return false;
  const time = Date.parse(since);
  return Number.isFinite(time) && modified <= time;
}

export function createPreviewServer({ directory = join(projectRoot, 'dist'), fetchImpl = fetch } = {}) {
  let cache, pending;
  async function activity() {
    if (cache && cache.until > Date.now()) return cache.body;
    if (!pending) pending = (async () => {
      try {
        // This is the public read-only endpoint. Do not forward browser headers,
        // cookies or Origin, or accept a caller-supplied proxy destination.
        const response = await fetchImpl(activityURL, {
          headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error('upstream unavailable');
        const data = await response.json();
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid response');
        const body = JSON.stringify(data);
        cache = { body, until: Date.now() + 60000 };
        return body;
      } catch {
        // Keep the local UI usable and honest when the public service is down.
        const body = JSON.stringify(unavailable);
        cache = { body, until: Date.now() + 5000 };
        return body;
      } finally { pending = null; }
    })();
    return pending;
  }
  return createServer(async (request, response) => {
    const send = (status, body, headers = {}) => {
      response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
      response.end(body);
    };
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(request.headers.host || '')) return send(403, 'Local preview only');
    let url, pathname;
    try {
      url = new URL(request.url, 'http://localhost');
      pathname = decodeURIComponent(url.pathname);
    } catch { return send(400, 'Invalid path'); }
    if (pathname === '/v1/activity') {
      if (request.method !== 'GET') return send(405, 'Method not allowed', { Allow: 'GET' });
      if (url.search) return send(400, 'Unexpected query');
      return send(200, await activity(), { 'Content-Type': 'application/json; charset=utf-8' });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, 'Method not allowed', { Allow: 'GET, HEAD' });
    if (pathname.includes('\0') || pathname.split(/[\\/]/).some(part => part.startsWith('.'))) return send(403, 'Forbidden');
    try {
      const base = await realpath(directory).catch(() => null);
      if (!base) return send(404, 'Preview is not built');
      let target = resolve(base, `.${pathname}`);
      if (!within(base, target)) return send(403, 'Forbidden');
      let info = await stat(target);
      if (info.isDirectory()) { target = join(target, 'index.html'); info = await stat(target); }
      if (!info.isFile()) return send(404, 'Not found');
      target = await realpath(target);
      if (!within(base, target)) return send(403, 'Forbidden');
      // Metadata validators avoid re-reading/hashing multi-megabyte GLBs on
      // every reload. ctime catches replacements whose size/mtime are retained.
      const etag = `W/"${info.size.toString(16)}-${info.mtimeMs.toString(16)}-${info.ctimeMs.toString(16)}"`;
      const modified = Math.floor(info.mtimeMs / 1000) * 1000;
      const headers = {
        'Content-Type': types[extname(target).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache', 'ETag': etag, 'Last-Modified': new Date(modified).toUTCString(),
        'X-Content-Type-Options': 'nosniff',
      };
      if (notModified(request.headers, etag, modified)) {
        response.writeHead(304, headers);
        return response.end();
      }
      // Video players probe and seek with single byte ranges.
      if (headers['Content-Type'] === 'video/mp4') {
        headers['Accept-Ranges'] = 'bytes';
        const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
        if (range && request.method === 'GET' && !request.headers['if-range']) {
          const start = Number(range[1]);
          const end = Math.min(Number(range[2] || info.size), info.size - 1);
          if (start > end) return send(416, '', { 'Content-Range': `bytes */${info.size}` });
          response.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${info.size}` });
          createReadStream(target, { start, end }).on('error', () => response.destroy()).pipe(response);
          return;
        }
      }
      response.writeHead(200, { ...headers, 'Content-Length': info.size });
      if (request.method === 'HEAD') return response.end();
      const stream = createReadStream(target);
      stream.on('error', () => response.destroy());
      stream.pipe(response);
    } catch {
      if (!response.headersSent) send(404, 'Not found'); else response.destroy();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be a valid local port');
  const server = createPreviewServer();
  server.on('error', error => { console.error(`Preview server: ${error.message}`); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`Local preview: http://localhost:${server.address().port}/`));
}
