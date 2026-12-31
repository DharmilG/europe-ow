#!/usr/bin/env node
// Minimal static file server for repo-root smoke tests (slice page +
// gitignored dist/ and packs/). No directory listing, no writes.
// Supports single-range HTTP 206 so the slice's planned pack fetches
// exercise partial responses end-to-end.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.wgsl', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
]);

// Returns an inclusive {start,end} window, 'unsatisfiable' (→416), or null
// when the header must be ignored (absent, malformed, or multi-range).
export function parseRangeHeader(header, size) {
  if (typeof header !== 'string' || header.trim() === '') return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  if (size === 0) return 'unsatisfiable';
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0) return 'unsatisfiable';
    return { start: suffix >= size ? 0 : size - suffix, end: size - 1 };
  }
  const start = Number(match[1]);
  if (start >= size) return 'unsatisfiable';
  if (match[2] === '') return { start, end: size - 1 };
  const end = Number(match[2]);
  if (end < start) return null;
  return { start, end: Math.min(end, size - 1) };
}

export function createStaticServer(rootDir) {
  const root = resolve(rootDir);
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      let path = decodeURIComponent(url.pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = resolve(join(root, path));
      if (file !== root && !file.startsWith(root + sep)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      const info = await stat(file).catch(() => null);
      if (!info || !info.isFile()) {
        res.writeHead(404).end('not found');
        return;
      }
      const body = await readFile(file);
      const type = MIME.get(extname(file).toLowerCase()) ?? 'application/octet-stream';
      const range = parseRangeHeader(req.headers.range, body.length);
      if (range === 'unsatisfiable') {
        res.writeHead(416, {
          'content-range': `bytes */${body.length}`,
          'content-length': 0,
          'accept-ranges': 'bytes',
        }).end();
        return;
      }
      if (range) {
        const slice = body.subarray(range.start, range.end + 1);
        res.writeHead(206, {
          'content-type': type,
          'content-range': `bytes ${range.start}-${range.end}/${body.length}`,
          'content-length': slice.length,
          'accept-ranges': 'bytes',
        }).end(slice);
        return;
      }
      res.writeHead(200, {
        'content-type': type,
        'content-length': body.length,
        'accept-ranges': 'bytes',
      }).end(body);
    } catch {
      res.writeHead(500).end('server error');
    }
  });
}

const isMain = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const root = resolve(join(fileURLToPath(import.meta.url), '..', '..', '..'));
  const port = Number(process.env.PORT ?? 8080);
  createStaticServer(root).listen(port, '127.0.0.1', () => {
    console.log(`serving ${root} at http://127.0.0.1:${port}/`);
  });
}
