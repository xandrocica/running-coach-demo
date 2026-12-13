import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icons/icon-512-maskable.png'],
      manifest: {
        name: 'Laboratorio Self-Coaching',
        short_name: 'Self-Coach',
        description: 'La tua PWA di self-coaching alla corsa guidata da regole scientifiche, Intervals.icu e AI',
        theme_color: '#FFFFFF',
        background_color: '#F8FAFC',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        // Impedisce al Service Worker di intercettare navigazioni dirette verso `/api/*`
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Esclude dalla cache su disco le tabelle con credenziali, consensi e impostazioni sensibili
            urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/(?!athlete_settings|strava_tokens|intervals_credentials|user_consents).*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api-cache',
              networkTimeoutSeconds: 4,
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 12 // 12 ore di cache offline (ripulita automaticamente al logout)
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          }
        ]
      },
      devOptions: {
        enabled: false
      }
    })
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Regex precisa: non trascina `lucide-react` dentro `vendor`
            if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
              return 'vendor'
            }
            if (id.includes('@supabase')) {
              return 'supabase'
            }
            if (id.includes('zod')) {
              return 'zod'
            }
          }
        }
      }
    }
  }
})
