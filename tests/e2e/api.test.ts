import { test, expect, _electron as electron } from '@playwright/test'
import { join } from 'path'

test('API bridge is secure and functional', async () => {
  const electronApp = await electron.launch({
    args: [join(__dirname, '../../out/main/index.js')],
    executablePath: join(__dirname, '../../node_modules/.bin/electron.cmd')
  })

  const window = await electronApp.firstWindow()

  // Wait for app to be ready (splash screen closes, main opens)
  await expect
    .poll(
      async () => {
        return electronApp.windows().find((w) => w.url().includes('index.html'))
      },
      { timeout: 15000 }
    )
    .toBeDefined()

  const mainWindow = electronApp.windows().find((w) => w.url().includes('index.html'))!

  // --- Functional Checks ---

  // Check window.api exists
  const apiExists = await mainWindow.evaluate(
    () => typeof (window as unknown as { api: unknown }).api !== 'undefined'
  )
  expect(apiExists).toBe(true)

  // Test display API
  const screensResponse = await mainWindow.evaluate(() =>
    (
      window as unknown as {
        api: { display: { getScreens: () => { success: boolean; data: unknown } } }
      }
    ).api.display.getScreens()
  )
  expect(screensResponse.success).toBe(true)
  expect(Array.isArray(screensResponse.data)).toBe(true)
  expect(screensResponse.data!.length).toBeGreaterThan(0)

  // --- Security Checks ---

  // Check window.require is undefined
  const requireExists = await mainWindow.evaluate(
    () => typeof (window as unknown as { require: unknown }).require !== 'undefined'
  )
  expect(requireExists).toBe(false)

  // Check process is not leaked
  const processExists = await mainWindow.evaluate(
    () => typeof (window as unknown as { process: unknown }).process !== 'undefined'
  )
  expect(processExists).toBe(false)

  // Check fs is not accessible
  const fsAccessible = await mainWindow.evaluate(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return typeof require('fs') !== 'undefined'
    } catch {
      return false
    }
  })
  expect(fsAccessible).toBe(false)

  await electronApp.close()
})
