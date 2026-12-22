import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'

const database = process.env.NOTEPAD_TEST_DIR ?? mkdtempSync(join(tmpdir(), 'notepad-'))
process.env.NOTEPAD_TEST_DIR = database
const baseURL = 'http://127.0.0.1:4182'
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: [{
    command: 'php -S 127.0.0.1:4183 -t dist',
    port: 4183,
    env: { NOTEPAD_DATA_DIR: database },
  }, {
    command: 'npm run preview -- --host 127.0.0.1 --port 4182 --strictPort',
    url: baseURL,
  }],
})
