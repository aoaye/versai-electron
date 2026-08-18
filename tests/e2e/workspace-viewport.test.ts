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

async function dragSeparatorTowardEdge(
  page: Page,
  handle: ReturnType<Page['getByTestId']>,
  direction: 'left' | 'right' | 'down'
): Promise<void> {
  const box = await handle.boundingBox()
  if (!box) throw new Error('separator has no bounding box')

  const startX = direction === 'down' ? box.x + Math.min(24, box.width / 4) : box.x + box.width / 2
  const startY =
    direction === 'down' ? box.y + box.height / 2 : box.y + Math.min(24, box.height / 4)
  const endX = direction === 'left' ? 8 : direction === 'right' ? 1912 : startX
  const endY = direction === 'down' ? 1072 : startY

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(endX, endY, { steps: 12 })
  await page.mouse.up()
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

async function assertLeftLibraryPanesVisible(page: Page): Promise<void> {
  const leftPanel = page.getByTestId('workspace-left')
  const serviceFlow = page.getByTestId('service-flow')
  const library = page.getByTestId('song-library-browser')

  await expect(leftPanel).toBeVisible()
  await expect(serviceFlow).toBeVisible()
  await expect(library).toBeVisible()

  await expect
    .poll(async () => {
      const leftBox = await leftPanel.boundingBox()
      const serviceBox = await serviceFlow.boundingBox()
      const libraryBox = await library.boundingBox()
      return (
        (leftBox?.width ?? 0) > 120 &&
        (serviceBox?.height ?? 0) > 80 &&
        (libraryBox?.height ?? 0) > 80
      )
    })
    .toBe(true)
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
        await assertLeftLibraryPanesVisible(page)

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
      await assertLeftLibraryPanesVisible(page)

      const minBounds = await setMainWindowSize(page, app, {
        width: MAIN_WINDOW_MIN_WIDTH,
        height: MAIN_WINDOW_MIN_HEIGHT
      })
      expect(minBounds.width).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_WIDTH)
      expect(minBounds.height).toBeGreaterThanOrEqual(MAIN_WINDOW_MIN_HEIGHT)
      await assertNoHorizontalOverflow(page)
      await assertLeftLibraryPanesVisible(page)

      const file = page.getByRole('button', { name: 'File', exact: true })
      await expect(file).toBeInViewport()
      await file.click()
      await expect(page.getByText('New Plan', { exact: true })).toBeVisible()
    } finally {
      await app.close()
    }
  })

  test('drag and keyboard pane resize keep the shell inside the window', async () => {
    test.setTimeout(90_000)
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1920, height: 1080 })
      await dismissLaunchOverlay(page)

      await expect(page.getByRole('separator')).toHaveCount(3)

      const leftPanel = page.getByTestId('workspace-left')
      const leftHandle = page.getByTestId('workspace-left-handle')
      const rightHandle = page.getByTestId('workspace-right-handle')
      const bottomHandle = page.getByTestId('workspace-bottom-handle')
      await expect(leftHandle).toBeVisible()
      await expect(rightHandle).toBeVisible()
      await expect(bottomHandle).toBeVisible()
      await assertLeftLibraryPanesVisible(page)

      const before = await leftPanel.boundingBox()
      expect(before).not.toBeNull()
      await leftHandle.focus()
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('ArrowLeft')
      await expect
        .poll(async () => {
          const next = await leftPanel.boundingBox()
          return next && before ? next.width < before.width - 8 : false
        })
        .toBe(true)
      await assertNoHorizontalOverflow(page)

      await dragSeparatorTowardEdge(page, leftHandle, 'left')
      await expect(page.getByLabel('Expand left panel')).toBeVisible()
      await expect(page.getByLabel('Expand left panel')).toBeInViewport()
      await assertNoHorizontalOverflow(page)
      await page.getByLabel('Expand left panel').click()
      await expect(page.getByLabel('Collapse left panel')).toBeVisible()
      await assertLeftLibraryPanesVisible(page)

      await dragSeparatorTowardEdge(page, rightHandle, 'right')
      await expect(page.getByLabel('Expand right panel')).toBeVisible()
      await expect(page.getByLabel('Expand right panel')).toBeInViewport()
      await assertNoHorizontalOverflow(page)
      await page.getByLabel('Expand right panel').click()
      await expect(page.getByLabel('Collapse right panel')).toBeVisible()

      await dragSeparatorTowardEdge(page, bottomHandle, 'down')
      await expect(page.getByLabel('Expand bottom panel')).toBeVisible()
      await expect(page.getByLabel('Expand bottom panel')).toBeInViewport()
      await assertNoHorizontalOverflow(page)
      await page.getByLabel('Expand bottom panel').click()
      await expect(page.getByLabel('Collapse bottom panel')).toBeVisible()
    } finally {
      await app.close()
    }
  })

  test('resized pane width is restored after relaunch', async () => {
    test.setTimeout(90_000)
    const userDataDir = createE2eUserDataDir()
    let savedWidth = 0

    {
      const app = await launchVersai({ userDataDir })
      try {
        const page = await waitForMainWindow(app)
        await setMainWindowSize(page, app, { width: 1920, height: 1080 })
        await dismissLaunchOverlay(page)

        const leftPanel = page.getByTestId('workspace-left')
        const leftHandle = page.getByTestId('workspace-left-handle')
        const before = await leftPanel.boundingBox()
        expect(before).not.toBeNull()

        await leftHandle.focus()
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press('ArrowRight')
        }

        await expect
          .poll(async () => {
            const next = await leftPanel.boundingBox()
            return next && before ? next.width > before.width + 40 : false
          })
          .toBe(true)

        savedWidth = (await leftPanel.boundingBox())?.width ?? 0
        await page.waitForTimeout(500)
      } finally {
        await app.close()
      }
    }

    const app = await launchVersai({ userDataDir })
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1920, height: 1080 })
      await dismissLaunchOverlay(page)

      const leftPanel = page.getByTestId('workspace-left')
      await expect
        .poll(async () => {
          const box = await leftPanel.boundingBox()
          return box ? Math.abs(box.width - savedWidth) : 999
        })
        .toBeLessThan(48)
    } finally {
      await app.close()
    }
  })

  test('scripture lookup and viewer stay inside dragged pane widths', async () => {
    test.setTimeout(90_000)
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1920, height: 1080 })
      await dismissLaunchOverlay(page)

      await page.getByTestId('library-tab-scriptures').click()
      await expect(page.getByTestId('scripture-viewer')).toBeVisible()

      const leftHandle = page.getByTestId('workspace-left-handle')
      const rightHandle = page.getByTestId('workspace-right-handle')
      const leftPanel = page.getByTestId('workspace-left')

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

      const before = await leftPanel.boundingBox()
      expect(before).not.toBeNull()
      await leftHandle.focus()
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press('ArrowRight')
      }
      await expect
        .poll(async () => {
          const next = await leftPanel.boundingBox()
          return next && before ? next.width > before.width + 40 : false
        })
        .toBe(true)
      await assertScripturePanesFit()

      await dragSeparatorTowardEdge(page, leftHandle, 'left')
      const expandLeft = page.getByLabel('Expand left panel')
      if (await expandLeft.isVisible().catch(() => false)) {
        await expandLeft.click()
      }
      await page.getByTestId('library-tab-scriptures').click()
      await assertScripturePanesFit()

      await dragSeparatorTowardEdge(page, rightHandle, 'right')
      const expandRight = page.getByLabel('Expand right panel')
      if (await expandRight.isVisible().catch(() => false)) {
        await expandRight.click()
      }
      await assertScripturePanesFit()
    } finally {
      await app.close()
    }
  })
})
