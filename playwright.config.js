import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4182'
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4182 --strictPort',
    url: baseURL,
  },
})
