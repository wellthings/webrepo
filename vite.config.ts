import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function copyStaticRootAssets() {
  return {
    name: 'copy-static-root-assets',
    closeBundle() {
      const rootDir = __dirname;
      const distDir = path.resolve(rootDir, 'dist');
      if (!fs.existsSync(distDir)) return;

      const entries = fs.readdirSync(rootDir, {withFileTypes: true});
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const name = entry.name;
        if (name === 'index.html' || name === 'vite.config.ts') continue;
        if (
          name.endsWith('.html') ||
          name.endsWith('.js') ||
          name.endsWith('.css') ||
          name === 'manifest.webmanifest' ||
          name === 'firebase-applet-config.json'
        ) {
          fs.copyFileSync(path.join(rootDir, name), path.join(distDir, name));
        }
      }

      const assetsSrc = path.join(rootDir, 'assets');
      const assetsDest = path.join(distDir, 'assets');
      if (fs.existsSync(assetsSrc)) {
        fs.mkdirSync(assetsDest, {recursive: true});
        for (const asset of fs.readdirSync(assetsSrc, {withFileTypes: true})) {
          if (asset.isFile()) {
            fs.copyFileSync(path.join(assetsSrc, asset.name), path.join(assetsDest, asset.name));
          }
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), copyStaticRootAssets()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      allowedHosts: true as const,
    },
  };
});
