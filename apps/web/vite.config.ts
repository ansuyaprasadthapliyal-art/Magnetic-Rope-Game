import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'offline-shell-list',
      apply: 'build',
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle).filter(name => /\.(js|css)$/.test(name)).sort();
        const publicShell = [
          '/manifest.webmanifest', '/logo.png', '/loader-logo.jpg', '/icon-192.png',
          '/icon-512.png', '/apple-touch-icon.png', '/assets/local-play-card.webp',
          '/assets/private-room-card.webp', '/assets/play-online-btn.webp',
          '/ui/bg-landscape.webp', '/ui/bg-portrait.webp', '/icons.svg',
          '/icons/notification-circle.png', '/icons/setting-circle.png',
        ];
        const hash = createHash('sha256').update(assets.join('\n'));
        for (const file of publicShell) hash.update(readFileSync(new URL('./public' + file, import.meta.url)));
        hash.update(readFileSync(new URL('./index.html', import.meta.url)));
        const version = hash.digest('hex').slice(0, 16);
        this.emitFile({
          type: 'asset',
          fileName: 'sw-shell.js',
          source: `self.MRG_SHELL = ${JSON.stringify({ version, assets: [...publicShell, ...assets.map(name => '/' + name)] })};\n`,
        });
      },
    },
  ],
  server: {
    port: 5173,
  },
  esbuild: {
    drop: ['console', 'debugger'],
    legalComments: 'none',
  },
  build: {
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'physics-core': ['@mrg/physics', '@mrg/shared'],
        },
      },
    },
  },
});
