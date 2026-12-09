import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// The browser only ever talks to Vite's origin. /auth and /api are proxied to
// the Hono server, so the session cookie is first-party and no CORS is needed.
export default defineConfig(({ mode }) => {
  // Same PORT the API reads from .env (a shell variable wins, as for the API).
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const api = `http://localhost:${env.PORT ?? 8787}`
  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/auth': { target: api, changeOrigin: false },
        '/api': { target: api, changeOrigin: false },
      },
    },
  }
})
