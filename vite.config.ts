import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  optimizeDeps: { exclude: ['@yudiel/react-qr-scanner'], include: ['webrtc-adapter', 'sdp'] },
  test: { server: { deps: { inline: ['@yudiel/react-qr-scanner'] } } },
  resolve: {
    alias: {
      'barcode-detector/ponyfill': fileURLToPath(
        new URL('./src/browser-detector.ts', import.meta.url),
      ),
    },
  },
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'CNAME'],
      manifest: {
        name: 'CodeMemory',
        short_name: 'CodeMemory',
        description: 'Ditt privata kodminne för streckkoder och QR-koder.',
        lang: 'sv',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f8faf8',
        theme_color: '#006b58',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,woff,woff2,webmanifest,wasm}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [],
      },
    }),
  ],
})
