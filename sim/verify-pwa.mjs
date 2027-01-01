import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function listJsFiles(dir, relPrefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.posix.join(relPrefix, entry.name);
    if (entry.isDirectory()) {
      out.push(...listJsFiles(abs, rel));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(rel);
    }
  }
  return out;
}

console.log('Running GitHub Pages & PWA verification...');

// 1. Required root files
for (const file of ['.nojekyll', 'index.html', 'styles.css', 'main.js', 'manifest.webmanifest', 'sw.js']) {
  assert.ok(fs.existsSync(path.join(ROOT, file)), `Missing required root file: ${file}`);
}
console.log('  PASS  Required GitHub Pages / PWA root files exist');

// 2. Manifest validation
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
assert.equal(manifest.start_url, './', 'manifest start_url must be "./"');
assert.equal(manifest.scope, './', 'manifest scope must be "./"');
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, 'Expected at least 3 manifest icons');

for (const icon of manifest.icons) {
  assert.ok(icon.src.startsWith('./'), `Icon src must be relative: ${icon.src}`);
  const abs = path.join(ROOT, icon.src.slice(2));
  assert.ok(fs.existsSync(abs), `Missing icon file: ${icon.src}`);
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
console.log('  PASS  manifest.webmanifest & icon headers/dimensions valid');

// 3. Service Worker precache completeness
const swSource = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const match = swSource.match(/const\s+PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
assert.ok(match, 'Could not find PRECACHE_ASSETS array in sw.js');
const precacheList = [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
assert.ok(precacheList.length > 0, 'PRECACHE_ASSETS must not be empty');

for (const rel of precacheList) {
  assert.ok(rel.startsWith('./'), `Precache path must be relative: ${rel}`);
  const target = rel === './' ? 'index.html' : rel.slice(2);
  assert.ok(fs.existsSync(path.join(ROOT, target)), `Precache asset missing on disk: ${rel}`);
}

const srcFiles = listJsFiles(path.join(ROOT, 'src'), 'src').map((f) => `./${f}`);
const missingFromSw = srcFiles.filter((f) => !precacheList.includes(f));
assert.deepEqual(missingFromSw, [], `src JS modules missing from sw.js PRECACHE_ASSETS: ${missingFromSw.join(', ')}`);
console.log(`  PASS  sw.js precaches all ${precacheList.length} assets including ${srcFiles.length} src modules`);

// 4. Relative-path audit (no root-absolute /src/, /styles.css, /main.js, /icons/)
const filesToScan = ['index.html', 'styles.css', 'main.js', 'sw.js', ...srcFiles.map((f) => f.slice(2))];
const badPatterns = [
  /(['"(])\/src\//,
  /(['"(])\/styles\.css/,
  /(['"(])\/main\.js/,
  /(['"(])\/icons\//,
  /(['"(])\/manifest\.webmanifest/,
  /(['"(])\/sw\.js/
];

const violations = [];
for (const rel of filesToScan) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const pat of badPatterns) {
    if (pat.test(txt)) {
      violations.push(`${rel} matched ${pat}`);
    }
  }
}
assert.deepEqual(violations, [], `Found root-absolute paths: ${violations.join('; ')}`);
console.log('  PASS  Zero root-absolute asset/module paths across app source');

// 5. Single-source-of-truth version synchronization
assert.ok(
  typeof manifest.version === 'string' && /^v\d+/.test(manifest.version),
  `manifest.webmanifest must define a version like "v12", got: ${manifest.version}`
);
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(indexHtml.includes('id="settings-version"'), 'index.html must expose id="settings-version" populated from manifest.webmanifest');
assert.ok(!/<code>\s*v\d+\s*<\/code>/.test(indexHtml), 'index.html must not hardcode a version like <code>v11</code>');
assert.ok(
  swSource.includes("searchParams.get('v')") && swSource.includes('CACHE_NAME'),
  'sw.js must derive CACHE_NAME from URL searchParams.get(\'v\')'
);
const swFallbackMatch = swSource.match(/searchParams\.get\('v'\)\s*\|\|\s*['"](v\d+[^'"]*)['"]/);
if (swFallbackMatch) {
  assert.equal(
    swFallbackMatch[1],
    manifest.version,
    `sw.js fallback version "${swFallbackMatch[1]}" must match manifest.webmanifest version "${manifest.version}"`
  );
}
console.log(`  PASS  Version "${manifest.version}" synced across manifest.webmanifest, index.html, and sw.js`);

console.log('\nGitHub Pages & PWA verification passed!');
