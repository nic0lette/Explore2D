import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIST_DIR = path.resolve(__dirname, 'dist');
const SUBPATH_PREFIX = '/Explore2D';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function safeResolve(relPath) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(relPath.split('?')[0]);
  } catch {
    return null;
  }
  const normalized = path.posix.normalize('/' + decoded);
  const parts = normalized.split('/').filter(Boolean);
  if (parts.some((seg) => seg.startsWith('.') || seg === '..')) {
    return null;
  }
  const target = parts.length === 0 ? 'index.html' : parts.join('/');
  const resolved = path.resolve(DIST_DIR, target);
  if (!resolved.startsWith(DIST_DIR + path.sep) && resolved !== DIST_DIR) {
    return null;
  }
  return { resolved, relTarget: target };
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let urlPath = '/';
  try {
    urlPath = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (urlPath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // Mirror GitHub Pages project subpath (/Explore2D/) locally for realistic testing
  if (urlPath === SUBPATH_PREFIX) {
    res.writeHead(302, { Location: `${SUBPATH_PREFIX}/` });
    res.end();
    return;
  }
  if (urlPath.startsWith(`${SUBPATH_PREFIX}/`)) {
    urlPath = urlPath.slice(SUBPATH_PREFIX.length);
  }

  const found = safeResolve(urlPath);
  if (!found) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const { resolved: filePath, relTarget } = found;
  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isHashedAsset = relTarget.startsWith('assets/');
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    };

    res.writeHead(200, headers);
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

server.listen(port, host, () => {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.warn('Warning: dist/index.html is missing. Run "npm run build" before starting server.js.');
  }
  console.log(`Explore2D server listening at http://localhost:${port}`);
  console.log(`GitHub Pages subpath mirror at http://localhost:${port}${SUBPATH_PREFIX}/`);
});
