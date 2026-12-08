import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

function walkFiles(dir: string, baseDir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      results.push(rel);
    }
  }
  return results;
}

export default defineConfig(() => {
  return {
    // Relative base path so Second Quest deploys cleanly on GitHub Pages subfolders
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      // Generates dist/precache-manifest.json listing all built HTML, JS, CSS, PDF.js worker, and static assets
      // so ./sw.js caches the complete offline bundle on first load.
      {
        name: 'generate-sw-precache-manifest',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;
          const allowedExt = /\.(html|js|mjs|css|json|png|svg|ico|woff|woff2|wasm)$/i;
          const assets = walkFiles(distDir, distDir)
            .filter(
              (rel) =>
                allowedExt.test(rel) &&
                rel !== 'sw.js' &&
                rel !== 'precache-manifest.json'
            )
            .map((rel) => `./${rel}`);
          fs.writeFileSync(
            path.join(distDir, 'precache-manifest.json'),
            JSON.stringify({ version: Date.now(), assets }, null, 2),
            'utf-8'
          );
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
