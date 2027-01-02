import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function listFiles(dir, relPrefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...listFiles(abs, rel));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

console.log('Running GitHub Pages & PWA verification (dist/)...');

// 1. Required built files in dist/
assert.ok(fs.existsSync(DIST), 'Missing dist/ directory. Run "npm run build" first.');
for (const file of ['.nojekyll', 'index.html', 'manifest.webmanifest', 'sw.js']) {
  assert.ok(fs.existsSync(path.join(DIST, file)), `Missing required dist file: ${file}`);
}
console.log('  PASS  Required GitHub Pages / PWA dist files exist');

// 2. Manifest validation
const publicManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.webmanifest'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.webmanifest'), 'utf8'));
assert.equal(manifest.start_url, './', 'manifest start_url must be "./"');
assert.equal(manifest.scope, './', 'manifest scope must be "./"');
assert.equal(manifest.version, publicManifest.version, 'dist manifest version must match public/manifest.webmanifest');
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'Expected at least 3 manifest icons');

for (const icon of manifest.icons) {
  assert.ok(icon.src.startsWith('./'), `Icon src must be relative: ${icon.src}`);
  const abs = path.join(DIST, icon.src.slice(2));
  assert.ok(fs.existsSync(abs), `Missing icon file in dist/: ${icon.src}`);
  const buf = fs.readFileSync(abs);
  if (icon.type === 'image/png') {
    assert.deepEqual(
      [...buf.subarray(0, 8)],
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      `Invalid PNG magic bytes in ${icon.src}`
    );
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    assert.equal(`${w}x${h}`, icon.sizes, `Icon ${icon.src} dimensions ${w}x${h} !== ${icon.sizes}`);
  } else if (icon.type === 'image/svg+xml') {
    assert.ok(buf.toString('utf8').includes('<svg'), `Invalid SVG content in ${icon.src}`);
  }
}
console.log('  PASS  dist/manifest.webmanifest & icon headers/dimensions valid');

// 3. Service Worker precache completeness
const swSource = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8');
const match = swSource.match(/const\s+PRECACHE_ASSETS\s*=\s*(\[[\s\S]*?\]);/);
assert.ok(match, 'Could not find PRECACHE_ASSETS array in dist/sw.js');
const precacheList = JSON.parse(match[1]);
assert.ok(Array.isArray(precacheList) && precacheList.length > 0, 'PRECACHE_ASSETS must not be empty');
assert.ok(precacheList.includes('./'), 'PRECACHE_ASSETS must include "./"');

for (const rel of precacheList) {
  assert.ok(rel.startsWith('./'), `Precache path must be relative: ${rel}`);
  const target = rel === './' ? 'index.html' : rel.slice(2);
  assert.ok(fs.existsSync(path.join(DIST, target)), `Precache asset missing on disk in dist/: ${rel}`);
}

const distAssets = listFiles(DIST)
  .filter((f) => f !== 'sw.js' && f !== '.nojekyll')
  .map((f) => `./${f}`);
const missingFromSw = distAssets.filter((f) => !precacheList.includes(f));
assert.deepEqual(missingFromSw, [], `dist/ files missing from dist/sw.js PRECACHE_ASSETS: ${missingFromSw.join(', ')}`);
console.log(`  PASS  dist/sw.js precaches all ${precacheList.length} entries (${distAssets.length} emitted files)`);

// 4. Relative-path audit across emitted dist/ artifacts
const builtAssetFiles = listFiles(DIST).filter((f) => /\.(html|js|css)$/.test(f));
const badPatterns = [
  /(['"(])\/assets\//,
  /(['"(])\/src\//,
  /(['"(])\/icons\//,
  /(['"(])\/manifest\.webmanifest/,
  /(['"(])\/sw\.js/
];

const violations = [];
for (const rel of builtAssetFiles) {
  const txt = fs.readFileSync(path.join(DIST, rel), 'utf8');
  for (const pat of badPatterns) {
    if (pat.test(txt)) {
      violations.push(`dist/${rel} matched ${pat}`);
    }
  }
}
assert.deepEqual(violations, [], `Found root-absolute paths: ${violations.join('; ')}`);
console.log('  PASS  Zero root-absolute asset/module paths across dist/');

// 5. Single-source-of-truth version synchronization
assert.ok(
  typeof manifest.version === 'string' && /^v\d+/.test(manifest.version),
  `manifest.webmanifest must define a version like "v15", got: ${manifest.version}`
);
const swVerMatch = swSource.match(/const\s+DEFAULT_SW_VERSION\s*=\s*['"]([^'"]+)['"]/);
assert.ok(swVerMatch, 'dist/sw.js must define DEFAULT_SW_VERSION');
assert.equal(
  swVerMatch[1],
  manifest.version,
  `dist/sw.js DEFAULT_SW_VERSION "${swVerMatch[1]}" must match manifest.webmanifest version "${manifest.version}"`
);
assert.ok(
  swSource.includes("searchParams.get('v')") && swSource.includes('CACHE_NAME'),
  'dist/sw.js must derive CACHE_NAME from URL searchParams.get(\'v\')'
);
console.log(`  PASS  Version "${manifest.version}" synced across public/manifest.webmanifest, dist/manifest.webmanifest, and dist/sw.js`);

console.log('\nGitHub Pages & PWA verification passed!');
