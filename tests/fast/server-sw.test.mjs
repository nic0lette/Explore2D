import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '../..');

function dispatchServerRequest(server, reqPath, method = 'GET') {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.url = reqPath;
    req.method = method;
    req.headers = { host: '127.0.0.1' };

    const chunks = [];
    let status = 200;
    const headers = {};
    const res = new EventEmitter();
    res.headersSent = false;
    res.writeHead = (code, hdrs = {}) => {
      status = code;
      res.headersSent = true;
      for (const [k, v] of Object.entries(hdrs)) {
        headers[k.toLowerCase()] = String(v);
      }
      return res;
    };
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (chunk !== undefined) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      resolve({
        status,
        headers,
        body: Buffer.concat(chunks).toString('utf8')
      });
    };
    res.setHeader = (k, v) => {
      headers[k.toLowerCase()] = String(v);
    };
    res.getHeader = (k) => headers[k.toLowerCase()];

    server.emit('request', req, res);
  });
}

function createSwHarness({
  fetchImpl,
  initialCaches = {},
  scope = 'https://nikki.github.io/Explore2D/',
  version = 'v18-deadbeef'
}) {
  const store = new Map();
  for (const [name, entries] of Object.entries(initialCaches)) {
    store.set(name, new Map(Object.entries(entries)));
  }

  const getOrCreateCache = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };

  const makeCacheObj = (name) => ({
    async addAll(requests) {
      const cache = getOrCreateCache(name);
      for (const req of requests) {
        const url = typeof req === 'string' ? req : req.url;
        const res = await fetchImpl(req);
        if (!res || res.status >= 400) throw new Error(`Failed precache ${url}`);
        cache.set(url, res.clone());
      }
    },
    async put(req, res) {
      const url = typeof req === 'string' ? req : req.url;
      getOrCreateCache(name).set(url, res);
    },
    async match(req) {
      const url = typeof req === 'string' ? req : req.url;
      const hit = getOrCreateCache(name).get(url);
      return hit ? hit.clone() : undefined;
    }
  });

  const caches = {
    async open(name) {
      return makeCacheObj(name);
    },
    async keys() {
      return Array.from(store.keys());
    },
    async delete(name) {
      return store.delete(name);
    },
    async match(req) {
      const url = typeof req === 'string' ? req : req.url;
      for (const cache of store.values()) {
        const hit = cache.get(url);
        if (hit) return hit.clone();
      }
      return undefined;
    }
  };

  const listeners = new Map();
  let skipWaitingCalled = false;
  let claimCalled = false;

  const self = {
    location: new URL(`${scope}sw.js`),
    registration: { scope },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    skipWaiting() {
      skipWaitingCalled = true;
      return Promise.resolve();
    },
    clients: {
      claim() {
        claimCalled = true;
        return Promise.resolve();
      }
    }
  };

  const template = fs.readFileSync(path.join(ROOT, 'src/sw-template.js'), 'utf8');
  const rendered = template
    .replace('__SW_VERSION__', () => JSON.stringify(version))
    .replace('__PRECACHE_ASSETS__', () =>
      JSON.stringify(['./', './index.html', './assets/index-abc123.js', './manifest.webmanifest'])
    );

  const ctx = vm.createContext({
    self,
    caches,
    fetch: fetchImpl,
    URL,
    Request,
    Response,
    Promise
  });
  vm.runInContext(rendered, ctx, { filename: 'sw.js' });

  return {
    store,
    listeners,
    get skipWaitingCalled() {
      return skipWaitingCalled;
    },
    get claimCalled() {
      return claimCalled;
    },
    async dispatchInstall() {
      const waits = [];
      listeners.get('install')({ waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    },
    async dispatchActivate() {
      const waits = [];
      listeners.get('activate')({ waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    },
    async dispatchFetch(url, opts = {}) {
      let captured;
      let called = false;
      const req = new Request(url, { method: opts.method || 'GET' });
      if (opts.mode) {
        Object.defineProperty(req, 'mode', { value: opts.mode });
      }
      listeners.get('fetch')({
        request: req,
        respondWith(p) {
          called = true;
          captured = p;
        }
      });
      if (!called) return { handled: false, response: undefined };
      return { handled: true, response: await captured };
    }
  };
}

test('server.js rejects null bytes, traversal, backslashes, and symlink escapes; sets security headers', async () => {
  const serverMod = await import('../../server.js');
  assert.equal(typeof serverMod.createStaticServer, 'function', 'server.js should export createStaticServer');
  assert.equal(typeof serverMod.safeResolve, 'function', 'server.js should export safeResolve');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'explore2d-srv-'));
  const fixtureDir = path.join(tmpRoot, 'dist');
  const outsideFile = path.join(tmpRoot, 'secret.txt');
  fs.mkdirSync(fixtureDir, { recursive: true });
  fs.writeFileSync(path.join(fixtureDir, 'index.html'), '<!doctype html><title>ok</title>');
  fs.writeFileSync(outsideFile, 'TOP_SECRET');
  fs.symlinkSync(outsideFile, path.join(fixtureDir, 'leak.txt'));

  const server = serverMod.createStaticServer(fixtureDir);

  try {
    // 1. Null-byte URL must NOT crash process
    const nullRes = await dispatchServerRequest(server, '/index.html%00');
    assert.ok(
      nullRes.status >= 400 && nullRes.status < 500,
      `Expected 4xx for null byte, got ${nullRes.status}`
    );

    // 2. Traversal and backslash attempts
    for (const bad of ['/../secret.txt', '/%2e%2e/secret.txt', '/index.html%5c..%5csecret.txt']) {
      const res = await dispatchServerRequest(server, bad);
      assert.ok(res.status >= 400 && res.status < 500, `Expected 4xx for ${bad}, got ${res.status}`);
      assert.ok(!res.body.includes('TOP_SECRET'), `Leaked secret for ${bad}`);
    }

    // 3. Symlink escape outside distDir
    const symRes = await dispatchServerRequest(server, '/leak.txt');
    assert.ok(
      symRes.status === 403 || symRes.status === 404,
      `Expected 403/404 for symlink escape, got ${symRes.status}`
    );
    assert.ok(!symRes.body.includes('TOP_SECRET'));

    // 4. Subpath redirect preserves query string
    const redir = await dispatchServerRequest(server, '/Explore2D?seed=abc');
    assert.ok(redir.status === 301 || redir.status === 302, `Expected redirect, got ${redir.status}`);
    assert.equal(redir.headers.location, '/Explore2D/?seed=abc');

    // 5. Security headers & Content-Length on normal response
    const ok = await dispatchServerRequest(server, '/');
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');
    assert.ok(ok.headers['referrer-policy'], 'Expected Referrer-Policy header');
    assert.ok(ok.headers['x-frame-options'], 'Expected X-Frame-Options header');
    assert.ok(ok.headers['content-security-policy'], 'Expected Content-Security-Policy header');
    assert.ok(Number(ok.headers['content-length']) > 0, 'Expected Content-Length header');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('sw-template precaches with reload, preserves non-explore2d caches, and handles cache-first/5xx/offline safely', async () => {
  const seenRequests = [];
  const fetchImpl = async (req) => {
    seenRequests.push(req);
    const url = typeof req === 'string' ? req : req.url;
    if (url.endsWith('.js')) return new Response('console.log("net-js")', { status: 200 });
    return new Response('<html>net</html>', { status: 200 });
  };

  const sw = createSwHarness({
    fetchImpl,
    initialCaches: {
      'explore2d-v17': {
        'https://nikki.github.io/Explore2D/index.html': new Response('old', { status: 200 })
      },
      'other-repo-v1': {
        'https://nikki.github.io/OtherRepo/index.html': new Response('keep-me', { status: 200 }),
        'https://nikki.github.io/Explore2D/foreign.txt': new Response('wrong-cache', { status: 200 })
      }
    }
  });

  // 1. Install uses Request(..., { cache: 'reload' })
  await sw.dispatchInstall();
  assert.equal(sw.skipWaitingCalled, true);
  assert.ok(seenRequests.length === 4);
  for (const req of seenRequests) {
    assert.equal(typeof req, 'object', 'Expected Request objects during precache');
    assert.equal(req.cache, 'reload', 'Expected cache: "reload" during SW install precache');
  }

  // 2. Activate deletes old explore2d-* cache, preserves non-explore2d-* caches
  await sw.dispatchActivate();
  assert.equal(sw.claimCalled, true);
  assert.equal(sw.store.has('explore2d-v17'), false, 'Old explore2d cache should be deleted');
  assert.equal(sw.store.has('other-repo-v1'), true, 'Other app caches on shared origin must be preserved');

  // 3. Immutable hashed asset serves cache-first without hitting network
  seenRequests.length = 0;
  const assetRes = await sw.dispatchFetch('https://nikki.github.io/Explore2D/assets/index-abc123.js');
  assert.equal(assetRes.handled, true);
  assert.equal(assetRes.response.status, 200);
  assert.equal(
    seenRequests.length,
    0,
    'Cached hashed asset should be served cache-first without network fetch'
  );

  // 4. Same-origin URL outside SW scope is ignored
  const outside = await sw.dispatchFetch('https://nikki.github.io/OtherRepo/page.html');
  assert.equal(outside.handled, false, 'SW should ignore same-origin requests outside registration scope');

  // 5. Foreign cache entry is NOT matched by scoped lookup
  const foreignSw = createSwHarness({
    fetchImpl: async () => {
      throw new Error('offline');
    },
    initialCaches: {
      'other-repo-v1': {
        'https://nikki.github.io/Explore2D/foreign.txt': new Response('wrong-cache', { status: 200 })
      }
    }
  });
  const foreignRes = await foreignSw.dispatchFetch('https://nikki.github.io/Explore2D/foreign.txt');
  assert.equal(foreignRes.handled, true);
  assert.equal(foreignRes.response.status, 503, 'Should not pull entries from another app cache');

  // 6. Navigation falls back to cache on HTTP 5xx
  const fiveXxSw = createSwHarness({
    fetchImpl: async () => new Response('Bad Gateway', { status: 502 }),
    initialCaches: {
      'explore2d-v18-deadbeef': {
        'https://nikki.github.io/Explore2D/index.html': new Response('<html>cached-ok</html>', {
          status: 200
        })
      }
    }
  });
  const nav502 = await fiveXxSw.dispatchFetch('https://nikki.github.io/Explore2D/', { mode: 'navigate' });
  assert.equal(nav502.handled, true);
  assert.equal(nav502.response.status, 200);
  assert.equal(await nav502.response.text(), '<html>cached-ok</html>');

  // 7. Navigation with empty cache + offline returns 503 Response (never undefined)
  const emptySw = createSwHarness({
    fetchImpl: async () => {
      throw new Error('offline');
    }
  });
  const navMiss = await emptySw.dispatchFetch('https://nikki.github.io/Explore2D/', { mode: 'navigate' });
  assert.equal(navMiss.handled, true);
  assert.ok(navMiss.response instanceof Response, 'Expected a Response on offline double-miss');
  assert.equal(navMiss.response.status, 503);
});
