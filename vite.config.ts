import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Member links look like /v/<token>. On Vercel, vercel.json sends them to view.html;
// this does the same while running `npm run dev`.
function memberLinksInDev(): Plugin {
  return {
    name: 'member-links-in-dev',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && /^\/v\/[a-f0-9]{32}\/?(\?.*)?$/.test(req.url)) req.url = '/view.html'
        next()
      })
    },
  }
}

export default defineConfig({
  // The member page is served at /v/<token>, so files must have absolute paths.
  base: '/',
  plugins: [
    react(),
    tailwindcss(),
    memberLinksInDev(),
    // Makes the organizer app installable and lets it open without a connection.
    VitePWA({
      registerType: 'prompt', // ask before switching version, see components/UpdateBanner.tsx
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Circle',
        short_name: 'Circle',
        description: 'Run your susu without the notebook: who has paid, whose turn it is, and who still owes.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#2547D0',
        theme_color: '#2547D0',
        lang: 'en',
        categories: ['finance', 'productivity'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['index.html', 'assets/*.{js,css,woff2}', 'circle-app-icon.svg'],
        globIgnores: ['assets/view-*'], // the member page always needs a connection
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/v\//, /^\/view\.html/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rolldownOptions: {
      // Two pages: the organizer app and the read-only member page.
      input: { main: 'index.html', view: 'view.html' },
    },
  },
})
