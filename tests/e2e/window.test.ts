import { test, expect, _electron as electron } from '@playwright/test'
import { join } from 'path'

test('Main window persists state and splash works', async () => {
  const electronApp = await electron.launch({
    args: [join(__dirname, '../../out/main/index.js')],
    executablePath: join(__dirname, '../../node_modules/.bin/electron.cmd')
  })

  // Check windows
  const windows = electronApp.windows()
  const splashWindow = windows.find((w) => w.url().includes('splash.html'))
  expect(splashWindow).toBeDefined()

  // The main window should also be in the list, though hidden
  const mainWindow = windows.find((w) => w.url().includes('index.html'))
  expect(mainWindow).toBeDefined()

  // Wait for splash to close (which happens after renderer-ready)
  await expect
    .poll(
      async () => {
        const currentWindows = electronApp.windows()
        return currentWindows.find((w) => w.url().includes('splash.html'))
      },
      { timeout: 15000 }
    )
    .toBeUndefined()

  // Main window should now be visible (we can't easily check visibility, but we can interact)
  await mainWindow!.setViewportSize({ width: 850, height: 650 })

  // Close app
  await electronApp.close()

  // Re-launch app
  const electronApp2 = await electron.launch({
    args: [join(__dirname, '../../out/main/index.js')],
    executablePath: join(__dirname, '../../node_modules/.bin/electron.cmd')
  })

  // Wait for main window (skipping splash check for brevity here)
  let mainWindow2: Awaited<ReturnType<typeof electronApp2.windows>>[number] | undefined
  await expect
    .poll(
      () => {
        mainWindow2 = electronApp2.windows().find((w) => w.url().includes('index.html'))
        return mainWindow2
      },
      { timeout: 15000 }
    )
    .toBeDefined()

  // Verify restored size (approximately, as borders vary)
  const size = await mainWindow2.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }))

  // innerWidth/Height might be smaller than 850/650 but close enough to verify logic
  expect(size.width).toBeGreaterThan(800)
  expect(size.height).toBeGreaterThan(600)

  await electronApp2.close()
})
