import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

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
  // Capacitor's webview needs relative asset paths ('./').
  // On Vercel the member page is served at /v/<token>, where relative paths would point to /v/assets,
  // so web builds there use absolute paths. Vercel sets VERCEL=1 while building.
  base: process.env.VERCEL ? '/' : './',
  plugins: [react(), tailwindcss(), memberLinksInDev()],
  build: {
    rolldownOptions: {
      // Two pages: the organizer app and the read-only member page.
      input: { main: 'index.html', view: 'view.html' },
    },
  },
})
