import { test, expect, type Page } from '@playwright/test'
import { MAIN_WINDOW_MIN_HEIGHT, MAIN_WINDOW_MIN_WIDTH } from '../../src/shared/windowBounds'
import { dismissLaunchOverlay, launchVersai, waitForMainWindow } from './helpers/launchElectron'

const VIEWPORTS = [
  { width: MAIN_WINDOW_MIN_WIDTH, height: MAIN_WINDOW_MIN_HEIGHT },
  { width: 1920, height: 1080 }
]

async function setMainWindowSize(
  page: Page,
  app: Awaited<ReturnType<typeof launchVersai>>,
  size: { width: number; height: number }
): Promise<{ width: number; height: number }> {
  const browserWindow = await app.browserWindow(page)
  await browserWindow.evaluate((win, next) => {
    win.setSize(next.width, next.height)
  }, size)

  let bounds = { width: 0, height: 0 }
  await expect
    .poll(
      async () => {
        bounds = await browserWindow.evaluate((win) => win.getBounds())
        const innerWidth = await page.evaluate(() => window.innerWidth)
        return innerWidth > 0 && Math.abs(innerWidth - bounds.width) <= 80
      },
      { timeout: 10_000 }
    )
    .toBe(true)

  return bounds
}

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const root = document.documentElement
          const header = document.querySelector('[data-testid="workspace-header"]')
          return {
            overflowOk: root.scrollWidth <= root.clientWidth,
            headerFits: header === null || header.clientWidth <= root.clientWidth
          }
        }),
      { timeout: 10_000 }
    )
    .toEqual({ overflowOk: true, headerFits: true })
}

test.describe('workspace viewport matrix', () => {
  for (const size of VIEWPORTS) {
    test(`${size.width}x${size.height} has no horizontal overflow`, async () => {
      test.setTimeout(60_000)
      const app = await launchVersai()
      try {
        const page = await waitForMainWindow(app)
        const bounds = await setMainWindowSize(page, app, size)
        await dismissLaunchOverlay(page)
        await assertNoHorizontalOverflow(page)

        if (size.width === MAIN_WINDOW_MIN_WIDTH) {
          expect(bounds.width).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_WIDTH)
          expect(bounds.height).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_HEIGHT)
        }
      } finally {
        await app.close()
      }
    })
  }

  test('shrinking from 1920 to the minimum has no horizontal overflow', async () => {
    test.setTimeout(60_000)
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1920, height: 1080 })
      await dismissLaunchOverlay(page)
      await assertNoHorizontalOverflow(page)

      const minBounds = await setMainWindowSize(page, app, {
        width: MAIN_WINDOW_MIN_WIDTH,
        height: MAIN_WINDOW_MIN_HEIGHT
      })
      expect(minBounds.width).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_WIDTH)
      expect(minBounds.height).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_HEIGHT)
      await assertNoHorizontalOverflow(page)

      const file = page.getByRole('button', { name: 'File', exact: true })
      await expect(file).toBeInViewport()
      await file.click()
      await expect(page.getByText('New Plan', { exact: true })).toBeVisible()
    } finally {
      await app.close()
    }
  })
})
