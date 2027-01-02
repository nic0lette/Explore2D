import fs from 'node:fs';
import http from 'node:http';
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

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'"
};

export function safeResolve(relPath, distDir = DIST_DIR) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(relPath.split('?')[0]);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) {
    return null;
  }
  const normalized = path.posix.normalize('/' + decoded);
  const parts = normalized.split('/').filter(Boolean);
  if (parts.some((seg) => seg.startsWith('.') || seg === '..')) {
    return null;
  }
  const baseDir = path.resolve(distDir);
  const target = parts.length === 0 ? 'index.html' : parts.join('/');
  const resolved = path.resolve(baseDir, target);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    return null;
  }
  return { resolved, relTarget: target };
}

export function createStaticServer(distDir = DIST_DIR) {
  const baseDir = path.resolve(distDir);
  let realBaseDir = baseDir;
  try {
    realBaseDir = fs.realpathSync(baseDir);
  } catch {}

  return http.createServer((req, res) => {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || '/', 'http://localhost');
    } catch {
      res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    let urlPath = parsedUrl.pathname;

    if (urlPath === '/healthz') {
      const body = JSON.stringify({ ok: true });
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body)
      });
      res.end(method === 'HEAD' ? undefined : body);
      return;
    }

    // Mirror GitHub Pages project subpath (/Explore2D/) locally for realistic testing
    if (urlPath === SUBPATH_PREFIX) {
      res.writeHead(302, {
        ...SECURITY_HEADERS,
        Location: `${SUBPATH_PREFIX}/${parsedUrl.search}`
      });
      res.end();
      return;
    }
    if (urlPath.startsWith(`${SUBPATH_PREFIX}/`)) {
      urlPath = urlPath.slice(SUBPATH_PREFIX.length);
    }

    const found = safeResolve(urlPath, baseDir);
    if (!found) {
      res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const { resolved: filePath, relTarget } = found;
    let realFilePath;
    try {
      realFilePath = fs.realpathSync(filePath);
    } catch {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    if (!realFilePath.startsWith(realBaseDir + path.sep) && realFilePath !== realBaseDir) {
      res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let stats;
    try {
      stats = fs.statSync(realFilePath);
    } catch {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    if (!stats.isFile()) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(realFilePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isHashedAsset = relTarget.startsWith('assets/');
    const headers = {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
    };

    res.writeHead(200, headers);
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(realFilePath);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS);
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
}

const isMain = Boolean(process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (isMain) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  const server = createStaticServer(DIST_DIR);

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.listen(port, host, () => {
    if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
      console.warn('Warning: dist/index.html is missing. Run "npm run build" before starting server.js.');
    }
    console.log(`Explore2D server listening at http://localhost:${port}`);
    console.log(`GitHub Pages subpath mirror at http://localhost:${port}${SUBPATH_PREFIX}/`);
  });
}
