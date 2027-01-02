import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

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

function pwaServiceWorkerPlugin(): Plugin {
  return {
    name: 'explore2d-pwa-sw',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      const manifestPath = path.join(distDir, 'manifest.webmanifest');
      const templatePath = path.resolve(process.cwd(), 'src/sw-template.js');
      if (!fs.existsSync(distDir) || !fs.existsSync(templatePath)) return;

      let version = 'v15';
      if (fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { version?: unknown };
        if (typeof manifest.version === 'string' && manifest.version.trim()) {
          version = manifest.version.trim();
        }
      }

      const files = listDistFiles(distDir).sort();
      const assets = ['./', ...files];
      const template = fs.readFileSync(templatePath, 'utf8');
      const rendered = template
        .replace('__SW_VERSION__', JSON.stringify(version))
        .replace('__PRECACHE_ASSETS__', JSON.stringify(assets, null, 2));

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
