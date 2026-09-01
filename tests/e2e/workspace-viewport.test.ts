import { test, expect, type Page } from '@playwright/test'
import { MAIN_WINDOW_MIN_HEIGHT, MAIN_WINDOW_MIN_WIDTH } from '../../src/shared/windowBounds'
import {
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow,
  createE2eUserDataDir
} from './helpers/launchElectron'

const VIEWPORTS = [
  { width: MAIN_WINDOW_MIN_WIDTH, height: MAIN_WINDOW_MIN_HEIGHT },
  { width: 1920, height: 1080 }
]

const REQUIRED_PANEL_TEST_IDS = [
  'workspace-panel-service-flow',
  'workspace-panel-library-browser',
  'workspace-panel-editor-viewer',
  'workspace-panel-output-preview',
  'workspace-panel-media-browser'
] as const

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

async function assertDockviewShellVisible(page: Page): Promise<void> {
  await expect(page.getByTestId('dockview-workspace')).toBeVisible()
  for (const id of REQUIRED_PANEL_TEST_IDS) {
    await expect(page.getByTestId(id)).toBeVisible()
  }
  await expect(page.getByTestId('service-flow')).toBeVisible()
  await expect(page.getByTestId('song-library-browser')).toBeVisible()
}

test.describe('workspace viewport matrix (Dockview)', () => {
  for (const size of VIEWPORTS) {
    test(`${size.width}x${size.height} has no horizontal overflow`, async () => {
      test.setTimeout(60_000)
      const app = await launchVersai()
      try {
        const page = await waitForMainWindow(app)
        const bounds = await setMainWindowSize(page, app, size)
        await dismissLaunchOverlay(page)
        await assertNoHorizontalOverflow(page)
        await assertDockviewShellVisible(page)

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
      await assertDockviewShellVisible(page)

      const minBounds = await setMainWindowSize(page, app, {
        width: MAIN_WINDOW_MIN_WIDTH,
        height: MAIN_WINDOW_MIN_HEIGHT
      })
      expect(minBounds.width).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_WIDTH)
      expect(minBounds.height).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_HEIGHT)
      await assertNoHorizontalOverflow(page)
      await assertDockviewShellVisible(page)

      const file = page.getByRole('button', { name: 'File', exact: true })
      await expect(file).toBeInViewport()
      await file.click()
      await expect(page.getByText('New Plan', { exact: true })).toBeVisible()
    } finally {
      await app.close()
    }
  })

  test('Workspace menu can hide and reveal Output Preview', async () => {
    test.setTimeout(90_000)
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1920, height: 1080 })
      await dismissLaunchOverlay(page)
      await assertDockviewShellVisible(page)

      await page.getByTestId('workspace-menu').click()
      await page.getByText('Hide Output Preview', { exact: true }).click()
      await expect(page.getByTestId('workspace-panel-output-preview')).toHaveCount(0)
      await assertNoHorizontalOverflow(page)

      await page.getByTestId('workspace-menu').click()
      await page.getByText('Show Output Preview', { exact: true }).click()
      await expect(page.getByTestId('workspace-panel-output-preview')).toBeVisible()
      await assertNoHorizontalOverflow(page)
    } finally {
      await app.close()
    }
  })

  test('workspace layout is restored after relaunch', async () => {
    test.setTimeout(90_000)
    const userDataDir = createE2eUserDataDir()

    {
      const app = await launchVersai({ userDataDir })
      try {
        const page = await waitForMainWindow(app)
        await setMainWindowSize(page, app, { width: 1920, height: 1080 })
        await dismissLaunchOverlay(page)
        await assertDockviewShellVisible(page)

        await page.getByTestId('workspace-menu').click()
        await page.getByText('Hide Output Preview', { exact: true }).click()
        await expect(page.getByTestId('workspace-panel-output-preview')).toHaveCount(0)
        await page.waitForTimeout(800)
      } finally {
        await app.close()
      }
    }

    const app = await launchVersai({ userDataDir })
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1920, height: 1080 })
      await dismissLaunchOverlay(page)
      await expect(page.getByTestId('dockview-workspace')).toBeVisible()
      await expect(page.getByTestId('workspace-panel-service-flow')).toBeVisible()
      await expect(page.getByTestId('workspace-panel-editor-viewer')).toBeVisible()
      await expect(page.getByTestId('workspace-panel-output-preview')).toHaveCount(0)
    } finally {
      await app.close()
    }
  })

  test('scripture lookup and viewer stay inside Dockview panel bounds', async () => {
    test.setTimeout(90_000)
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1920, height: 1080 })
      await dismissLaunchOverlay(page)

      await page.getByTestId('library-tab-scriptures').click()
      await expect(page.getByTestId('scripture-viewer')).toBeVisible()

      const assertScripturePanesFit = async (): Promise<void> => {
        await assertNoHorizontalOverflow(page)
        const viewer = page.getByTestId('scripture-viewer')
        await expect(viewer).toBeVisible()
        await expect
          .poll(async () => viewer.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
          .toBe(true)

        const rails = page.getByTestId('scripture-lookup-rails')
        if ((await rails.count()) === 0) return

        await expect
          .poll(async () => rails.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
          .toBe(true)

        const chipsFit = await page.evaluate(() => {
          const ids = [
            'scripture-lookup-books',
            'scripture-lookup-chapters',
            'scripture-lookup-verses'
          ]
          return ids.every((id) => {
            const rail = document.querySelector(`[data-testid="${id}"]`)
            if (!rail) return true
            const railBox = rail.getBoundingClientRect()
            return [...rail.querySelectorAll('button')].every((chip) => {
              const box = chip.getBoundingClientRect()
              return box.left >= railBox.left - 1 && box.right <= railBox.right + 1
            })
          })
        })
        expect(chipsFit).toBe(true)
      }

      await assertScripturePanesFit()

      await page.getByTestId('workspace-menu').click()
      await page.getByText('Library', { exact: true }).click()
      await page.getByTestId('library-tab-scriptures').click()
      await assertScripturePanesFit()
    } finally {
      await app.close()
    }
  })
})
