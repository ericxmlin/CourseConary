import { defineConfig } from '@playwright/test'

const live = process.env.PAGES_URL
const baseURL = live || 'http://127.0.0.1:3111/CourseConary/'

export default defineConfig({
  testDir: './demo-tests',
  retries: live ? 2 : 0,
  expect: { timeout: live ? 15000 : 5000 },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: live
    ? undefined
    : {
        command: 'python3 -m http.server 3111 --bind 127.0.0.1 --directory out',
        url: baseURL,
        stderr: 'ignore',
      },
})
