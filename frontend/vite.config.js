import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Divyang Talent & Enterprise Marketplace Platform',
        short_name: 'Divyang Market',
        description:
          'Non-transactional discovery platform connecting verified Divyangjan talent and artisans with buyers.',
        theme_color: '#0f172a',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // Cache static app shell ONLY; never cache /api/**, gated contacts, or signed URLs (ADR-008).
        navigateFallbackDenylist: [/^\/api\//, /^\/documentation/],
        runtimeCaching: [],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
  },
});
