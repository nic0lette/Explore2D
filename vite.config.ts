import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';

function listDistFiles(dir: string, relPrefix = ''): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...listDistFiles(abs, rel));
    } else if (entry.isFile()) {
      if (rel === 'sw.js' || rel === '.nojekyll') continue;
      out.push(`./${rel}`);
    }
  }
  return out;
}

function hashDistFiles(distDir: string, relFiles: readonly string[]): string {
  const hasher = crypto.createHash('sha256');
  for (const rel of relFiles) {
    hasher.update(rel);
    hasher.update('\0');
    hasher.update(fs.readFileSync(path.join(distDir, rel.slice(2))));
    hasher.update('\0');
  }
  return hasher.digest('hex').slice(0, 8);
}

function pwaServiceWorkerPlugin(): Plugin {
  let rootDir = process.cwd();
  let outDir = 'dist';

  return {
    name: 'explore2d-pwa-sw',
    apply: 'build',
    configResolved(config: ResolvedConfig) {
      rootDir = config.root;
      outDir = config.build.outDir;
    },
    closeBundle() {
      const distDir = path.resolve(rootDir, outDir);
      const manifestPath = path.join(distDir, 'manifest.webmanifest');
      const templatePath = path.resolve(rootDir, 'src/sw-template.js');
      if (!fs.existsSync(distDir)) {
        throw new Error(`PWA SW plugin: dist directory missing at ${distDir}`);
      }
      if (!fs.existsSync(templatePath)) {
        throw new Error(`PWA SW plugin: service worker template missing at ${templatePath}`);
      }
      if (!fs.existsSync(manifestPath)) {
        throw new Error(`PWA SW plugin: manifest missing at ${manifestPath}`);
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { version?: unknown };
      if (typeof manifest.version !== 'string' || !manifest.version.trim()) {
        throw new Error('PWA SW plugin: manifest.webmanifest must define a non-empty string "version"');
      }
      const baseVersion = manifest.version.trim();

      const files = listDistFiles(distDir).sort();
      const contentHash = hashDistFiles(distDir, files);
      const swVersion = `${baseVersion}-${contentHash}`;
      const assets = ['./', ...files];
      const template = fs.readFileSync(templatePath, 'utf8');
      if (!template.includes('__SW_VERSION__') || !template.includes('__PRECACHE_ASSETS__')) {
        throw new Error('PWA SW plugin: template missing __SW_VERSION__ or __PRECACHE_ASSETS__ placeholder');
      }
      const rendered = template
        .replace('__SW_VERSION__', () => JSON.stringify(swVersion))
        .replace('__PRECACHE_ASSETS__', () => JSON.stringify(assets, null, 2));

      fs.writeFileSync(path.join(distDir, 'sw.js'), rendered, 'utf8');
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [svelte(), pwaServiceWorkerPlugin()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true
  }
});
