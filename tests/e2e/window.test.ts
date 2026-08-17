import { test, expect } from '@playwright/test'
import { createE2eUserDataDir, launchVersai, waitForMainWindow } from './helpers/launchElectron'

test('Main window persists state and splash works', async () => {
  const userDataDir = createE2eUserDataDir('versai-e2e-window-')
  const electronApp = await launchVersai({ userDataDir })

  const windows = electronApp.windows()
  const splashWindow = windows.find((w) => w.url().includes('splash.html'))
  expect(splashWindow).toBeDefined()

  const mainWindow = windows.find((w) => w.url().includes('index.html'))
  expect(mainWindow).toBeDefined()

  await expect
    .poll(
      async () => {
        const currentWindows = electronApp.windows()
        return currentWindows.find((w) => w.url().includes('splash.html'))
      },
      { timeout: 15000 }
    )
    .toBeUndefined()

  await mainWindow!.setViewportSize({ width: 850, height: 650 })

  await electronApp.close()

  const electronApp2 = await launchVersai({ userDataDir })

  const mainWindow2 = await waitForMainWindow(electronApp2)

  const size = await mainWindow2.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }))

  expect(size.width).toBeGreaterThan(800)
  expect(size.height).toBeGreaterThan(600)

  await electronApp2.close()
})
