import { defineConfig, loadEnv, type Plugin } from 'vite'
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

/** Without these the app builds fine but has no accounts, Pro, SMS or member links, so don't let that go live. */
function requireSupabaseOnVercel(): Plugin {
  return {
    name: 'require-supabase-on-vercel',
    apply: 'build',
    config(_config, { mode }) {
      if (process.env.VERCEL_ENV !== 'production') return
      const env = loadEnv(mode, process.cwd(), 'VITE_')
      const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'].filter((name) => !env[name]?.trim())
      if (!env.VITE_VAPID_PUBLIC_KEY?.trim()) {
        console.warn('\n⚠ VITE_VAPID_PUBLIC_KEY is missing, so this build has no notifications. Add it in Vercel and redeploy.\n')
      }
      if (missing.length) {
        throw new Error(`Missing ${missing.join(' and ')}. Add it in Vercel under Settings > Environment Variables, then redeploy.`)
      }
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
    requireSupabaseOnVercel(),
    // Makes the organizer app installable, lets it open offline, and receives Web Push notifications.
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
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
      injectManifest: {
        globPatterns: ['index.html', 'assets/*.{js,css,woff2}', 'circle-app-icon.svg', 'icon-192.png'],
        globIgnores: ['assets/view-*'], // the member page always needs a connection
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
