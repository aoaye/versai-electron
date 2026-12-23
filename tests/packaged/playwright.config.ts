import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '.',
  testMatch: 'desktop.spec.ts',
  timeout: 150000,
  expect: { timeout: 12000 },
  workers: 1,
  reporter: 'line',
  outputDir: '../../test-results/packaged',
  use: { trace: 'off', screenshot: 'off', video: 'off' }
})
