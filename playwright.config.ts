import { defineConfig, devices } from '@playwright/test'

// Own ports, so the tests never collide with `npm run dev` (5173 / 8787).
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5179)
const API_PORT = Number(process.env.E2E_API_PORT ?? 8797)

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npx tsx e2e/server.ts',
      port: API_PORT,
      reuseExistingServer: false,
      env: { E2E_WEB_PORT: String(WEB_PORT), E2E_API_PORT: String(API_PORT) },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      port: WEB_PORT,
      reuseExistingServer: false,
      env: { PORT: String(API_PORT) },
    },
  ],
})
