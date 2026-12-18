import { test, expect } from '@playwright/test'
import { launchVersai, waitForMainWindow, dismissLaunchOverlay } from './helpers/launchElectron'

test('API bridge is secure and functional', async () => {
  const electronApp = await launchVersai()

  await waitForMainWindow(electronApp)
  const mainWindow = electronApp.windows().find((w) => w.url().includes('index.html'))!

  const apiExists = await mainWindow.evaluate(
    () => typeof (window as unknown as { api: unknown }).api !== 'undefined'
  )
  expect(apiExists).toBe(true)
  expect(await mainWindow.evaluate(() => Object.keys(window.electron))).toEqual(['process'])
  expect(await mainWindow.evaluate(() => Object.keys(window.electron.process))).toEqual([
    'versions'
  ])

  const screensResponse = await mainWindow.evaluate(() =>
    (
      window as unknown as {
        api: { display: { getScreens: () => Promise<{ success: boolean; data: unknown }> } }
      }
    ).api.display.getScreens()
  )
  expect(screensResponse.success).toBe(true)
  expect(Array.isArray(screensResponse.data)).toBe(true)
  expect(screensResponse.data!.length).toBeGreaterThan(0)

  const requireExists = await mainWindow.evaluate(
    () => typeof (window as unknown as { require: unknown }).require !== 'undefined'
  )
  expect(requireExists).toBe(false)

  const processExists = await mainWindow.evaluate(
    () => typeof (window as unknown as { process: unknown }).process !== 'undefined'
  )
  expect(processExists).toBe(false)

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

test('dedicated output windows expose only their own read-only feed', async () => {
  test.setTimeout(60000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await page.getByTestId('live-monitor-box').waitFor({ state: 'attached' })
    await dismissLaunchOverlay(page)
    for (const role of ['audience', 'stage', 'stream'] as const) {
      const next = app.waitForEvent('window')
      await page.evaluate(async (role) => {
        await window.api[role].openWindow()
      }, role)
      const output = await next
      await output.waitForURL(new RegExp(role + '[.]html'))
      expect(
        await output.evaluate(
          (role) => [
            Object.keys(window.api),
            Object.keys(window.api[role]),
            typeof window.electron
          ],
          role
        )
      ).toEqual([[role], ['onSyncPayload'], 'undefined'])
      await output.evaluate((role) => {
        window.api[role].onSyncPayload(() => (document.body.dataset.received = 'yes'))
      }, role)
      await page.getByRole('button', { name: 'Blackout', exact: true }).click()
      await expect(output.locator('body')).toHaveAttribute('data-received', 'yes')
      await page.evaluate(async (role) => {
        await window.api[role].closeWindow()
      }, role)
    }
  } finally {
    await app.close()
  }
})
