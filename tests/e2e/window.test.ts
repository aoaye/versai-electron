import { test, expect } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  expectCleanQuit,
  closeRehearsal,
  setMainWindowSize,
  createE2eUserDataDir,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('Main window persists state and splash works', async () => {
  const userDataDir = createE2eUserDataDir('versai-e2e-window-')
  const electronApp = await launchVersai({ userDataDir })

  try {
    // launch() can resolve before the first BrowserWindow has navigated.
    const splash = await electronApp.firstWindow()
    await splash.waitForURL('**/splash.html', { waitUntil: 'commit', timeout: 5000 })
    const mainWindow = await waitForMainWindow(electronApp)
    await expect.poll(() => splash.isClosed(), { timeout: 15000 }).toBe(true)
    await setMainWindowSize(mainWindow, electronApp, { width: 1200, height: 800 })
  } finally {
    await expectCleanQuit(electronApp)
  }

  const restarted = await launchVersai({ userDataDir })
  try {
    const mainWindow = await waitForMainWindow(restarted)
    await expect
      .poll(() =>
        mainWindow.evaluate(() => ({
          width: window.innerWidth,
          height: window.innerHeight
        }))
      )
      .toEqual({ width: 1200, height: 800 })
  } finally {
    await closeRehearsal(restarted)
  }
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
    await expectCleanQuit(app)
  }
})
