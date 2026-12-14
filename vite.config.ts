import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { legacyCss } from './src/lib/legacyCss'

/** iPhone 7 (iOS 15 Safari) saydam renkleri doğru göstersin: bkz. src/lib/legacyCss.ts */
function legacyColors(): Plugin {
  return {
    name: 'kumbara-legacy-colors',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const f of Object.values(bundle)) {
        if (f.type === 'asset' && f.fileName.endsWith('.css')) f.source = legacyCss(String(f.source))
      }
    },
  }
}

export default defineConfig({
  // GitHub Pages adresi: https://whispers-hub.github.io/kumbara/
  base: '/kumbara/',
  // iPhone 7'nin son sürümü iOS 15: kod Safari 15'in anlayacağı biçimde derlenir.
  build: { target: ['es2021', 'safari15', 'chrome100', 'firefox100'] },
  plugins: [
    react(),
    tailwindcss(),
    legacyColors(),
    VitePWA({
      registerType: 'autoUpdate',
      includeManifestIcons: false,
      manifest: {
        name: 'Kumbara – Ev Bütçesi',
        short_name: 'Kumbara',
        description: 'Gelir, gider ve taksit takibi',
        lang: 'tr',
        dir: 'ltr',
        theme_color: '#0f766e',
        background_color: '#f4f5f7',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Android'de simgeye basılı tutunca çıkan kısayollar; App.tsx adresteki ?ac= değerini okur.
        shortcuts: [
          { name: 'Gider ekle', short_name: 'Gider', url: './?ac=gider', icons: [{ src: 'shortcut-gider.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Gelir ekle', short_name: 'Gelir', url: './?ac=gelir', icons: [{ src: 'shortcut-gelir.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Taksit ekle', short_name: 'Taksit', url: './?ac=taksit', icons: [{ src: 'shortcut-taksit.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Raporlar', short_name: 'Rapor', url: './?ac=rapor', icons: [{ src: 'shortcut-rapor.png', sizes: '192x192', type: 'image/png' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
      },
    }),
  ],
})
