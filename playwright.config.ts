import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:3101',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    { command: 'node_modules/.bin/tsx tests/service.ts', port: 3113, timeout: 30000 },
    {
      command: 'npm run start -- -H 127.0.0.1 -p 3101',
      url: 'http://127.0.0.1:3101',
      timeout: 60000,
    },
  ],
})
