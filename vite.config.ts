import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base './' keeps asset paths relative, which Capacitor's webview needs.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
})
