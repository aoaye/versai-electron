import { test, expect } from '@playwright/test'
import { launchVersai, waitForMainWindow } from './helpers/launchElectron'

test('API bridge is secure and functional', async () => {
  const electronApp = await launchVersai()

  await waitForMainWindow(electronApp)
  const mainWindow = electronApp.windows().find((w) => w.url().includes('index.html'))!

  const apiExists = await mainWindow.evaluate(
    () => typeof (window as unknown as { api: unknown }).api !== 'undefined'
  )
  expect(apiExists).toBe(true)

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
