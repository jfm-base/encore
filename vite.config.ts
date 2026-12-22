import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// BASE lets the same build run at a GitHub Pages sub-path (/repo-name/) or at the root.
const base = process.env.BASE ?? './';
// Shown in Settings, so you can tell which version is running: build date and commit.
const version = `${new Date().toISOString().slice(0, 10)} · ${(process.env.GITHUB_SHA ?? 'local').slice(0, 7)}`;

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon-32.png'],
      manifest: {
        name: 'Encore',
        short_name: 'Encore',
        description: 'Every live event you have been to, on a map',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#070b14',
        theme_color: '#070b14',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { skipWaiting: true, clientsClaim: true, cleanupOutdatedCaches: true, navigateFallback: 'index.html', navigateFallbackDenylist: [/calendar\.html/], globPatterns: ['**/*.{js,mjs,css,html,png,svg}'], maximumFileSizeToCacheInBytes: 5 * 1024 * 1024 },
    }),
  ],
  test: { include: ['src/**/*.test.ts'] },
});
