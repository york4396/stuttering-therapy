import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  timeout: 25000,
  expect: { timeout: 4000 },
  use: {
    baseURL: 'http://127.0.0.1:4181',
    channel: 'chrome',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    launchOptions: { args: ['--use-fake-device-for-media-stream'] },
  },
  webServer: { command: 'npm run preview -- --port 4181 --strictPort', url: 'http://127.0.0.1:4181', reuseExistingServer: false },
})
