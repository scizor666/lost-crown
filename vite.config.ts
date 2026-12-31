import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/lost-crown/',
  server: {
    port: 3000,
    open: false,
  },
  build: {
    target: 'es2020',
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // Not the default sw.js: early releases shipped a broken worker under that name. A new
      // URL replaces it as soon as the page loads, whereas Chrome can put off update checks for
      // an existing URL while the game keeps the device busy. Keep this name stable from now on.
      filename: 'service-worker.js',
      workbox: {
        // Everything in public/ and the bundle is matched here. Do NOT also list files in
        // `includeAssets`: duplicates with differing revisions make the service worker
        // throw on startup, leaving the offline cache empty.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,jpeg,json,mp3,wav,woff2}'],
        // Only bundler output has a content hash in its name; files from public/assets
        // need a revision so that updated images reach returning players.
        dontCacheBustURLsMatching: /assets\/.+-[\w-]{8}\.(?:js|css|woff2)$/,
      },
      manifest: {
        name: 'Lost Crown',
        short_name: 'Lost Crown',
        description: 'Help Princess May and her cat Didi search the castle maze for her missing crown!',
        theme_color: '#0f0a1e',
        background_color: '#0f0a1e',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
