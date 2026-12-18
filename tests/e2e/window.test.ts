import { test, expect } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  setMainWindowSize,
  createE2eUserDataDir,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('Main window persists state and splash works', async () => {
  const userDataDir = createE2eUserDataDir('versai-e2e-window-')
  const electronApp = await launchVersai({ userDataDir })

  const windows = electronApp.windows()
  const splashWindow = windows.find((w) => w.url().includes('splash.html'))
  expect(splashWindow).toBeDefined()

  const mainWindow = await waitForMainWindow(electronApp)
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

  await setMainWindowSize(mainWindow, electronApp, { width: 1200, height: 800 })

  await electronApp.close()

  const electronApp2 = await launchVersai({ userDataDir })

  const mainWindow2 = await waitForMainWindow(electronApp2)

  const size = await mainWindow2.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }))

  expect(size).toEqual({ width: 1200, height: 800 })

  await electronApp2.close()
})

test('startup recovers a missing monitor without cropping the operator controls', async () => {
  const userDataDir = createE2eUserDataDir('versai-e2e-monitor-')
  writeFileSync(
    join(userDataDir, 'window-state.json'),
    JSON.stringify({ windowState: { x: 20000, y: -9000, width: 5000, height: 3000 } })
  )
  const app = await launchVersai({ userDataDir })
  try {
    const page = await waitForMainWindow(app)
    await expect(page.getByTestId('live-monitor-box')).toBeAttached()
    const area = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea)
    const win = await app.browserWindow(page)
    const bounds = await win.evaluate((host) => host.getContentBounds())
    expect(bounds.x).toBeGreaterThanOrEqual(area.x)
    expect(bounds.y).toBeGreaterThanOrEqual(area.y)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(area.x + area.width)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(area.y + area.height)
    await expect
      .poll(() =>
        page.evaluate(() => [
          innerWidth,
          innerHeight,
          document.querySelector('footer')?.getBoundingClientRect().bottom
        ])
      )
      .toEqual([bounds.width, bounds.height, bounds.height])
  } finally {
    await app.close()
  }
})
