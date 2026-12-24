import { test, expect, type Page } from '@playwright/test'
import { MAIN_WINDOW_MIN_HEIGHT, MAIN_WINDOW_MIN_WIDTH } from '../../src/shared/windowBounds'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  setMainWindowSize,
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
  'workspace-panel-output-preview'
] as const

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
  if (await page.getByRole('button', { name: 'Show Compact' }).getAttribute('aria-current')) {
    await expect(page.getByTestId('workspace-panel-service-flow')).toBeVisible()
    await page.locator('.versai-dockview-tab[data-panel-id="library-browser"]').click()
    await expect(page.getByTestId('song-library-browser')).toBeVisible()
    await page.getByRole('button', { name: 'Show Live', exact: true }).click()
  }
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
        const media = page.getByTestId('workspace-panel-media-browser')
        await expect(media).toBeHidden()
        await page.getByRole('button', { name: 'Show Media', exact: true }).click()
        await expect(media).toBeVisible()
        const categories = media.getByRole('group', { name: 'Media categories' })
        const actions = page.getByTestId('media-actions')
        await categories.getByRole('button', { name: 'Videos' }).click()
        await expect(actions.getByRole('button', { name: 'Import File' })).toBeVisible()
        await expect(actions.getByRole('button', { name: 'New Folder' })).toBeVisible()
        await expect(categories.getByRole('button')).toHaveCount(7)
        expect(
          await categories
            .getByRole('button')
            .evaluateAll((nodes) => new Set(nodes.map((n) => n.getBoundingClientRect().top)).size)
        ).toBe(1)
        await page.screenshot({ path: test.info().outputPath('media-pane.png') })
        const folder = actions.getByRole('button', { name: 'New Folder' })
        await expect(actions).toHaveAttribute('data-kbd-scope', 'media-grid')
        await folder.focus()
        await folder.press('Escape')
        await expect(page.getByText(/Cleared live output display|Resumed live output/)).toHaveCount(
          0
        )
        await expect(folder).toBeFocused()
        await folder.press('Control+b')
        await expect(page.getByText('Blackout Activated', { exact: true }).first()).toBeVisible()
        await folder.press('Control+b')
        await expect(page.getByText('Blackout Deactivated', { exact: true }).first()).toBeVisible()
        await folder.press('Space')
        await expect(page.getByText('Went live with current preview slide!')).toHaveCount(0)
        const dialog = page.getByRole('dialog', { name: 'Create New Folder' })
        const input = dialog.getByPlaceholder('Folder Name')
        await expect(input).toBeVisible()
        await expect(input).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(page.getByText(/Cleared live output display|Resumed live output/)).toHaveCount(
          0
        )
        await categories.getByRole('button', { name: 'Themes' }).click()
        await expect(actions.getByRole('button')).toHaveCount(0)
        await categories.getByRole('button', { name: 'Audio' }).click()
        await expect(actions.getByRole('button', { name: 'Import File' })).toHaveCount(1)
        await page.locator('.versai-dockview-tab[data-panel-id="editor-viewer"]').first().click()
        await expect(actions).toHaveCount(0)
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

  test('header actions remain reachable on both sides of each density change', async () => {
    test.setTimeout(120_000)
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await dismissLaunchOverlay(page)
      const header = page.getByTestId('workspace-header')
      const widths = [
        1024, 1039, 1040, 1041, 1139, 1140, 1141, 1259, 1260, 1261, 1399, 1400, 1401, 1920
      ]
      for (const width of widths) {
        await setMainWindowSize(page, app, { width, height: MAIN_WINDOW_MIN_HEIGHT })
        await expect.poll(() => header.evaluate((el) => el.clientWidth)).toBe(width)
        if (width < 1140) {
          const trigger = header.getByRole('button', { name: 'Search', exact: true })
          await expect(trigger).toBeVisible()
          await trigger.click()
          const input = header.getByRole('textbox', { name: 'Search workspace' })
          await expect(input).toBeFocused()
          await input.press('Escape')
          await expect(trigger).toBeVisible()
        }
        const transitions = header.getByRole('button', { name: 'Slide transitions' })
        for (const open of [true, false]) {
          await transitions.click()
          await expect(transitions).toHaveAttribute('aria-expanded', String(open))
          await expect(header.getByTestId('workspace-tools')).toBeVisible()
          await expect
            .poll(
              () =>
                header.evaluate((el) => {
                  const actions = el.querySelectorAll<HTMLElement>(
                    'button:not(:disabled), select:not(:disabled), input:not(:disabled), [role="radio"]'
                  )
                  return Array.from(actions)
                    .filter((action) => {
                      const r = action.getBoundingClientRect()
                      if (action.closest('.sr-only')) return false
                      if (!r.width || !r.height || getComputedStyle(action).visibility === 'hidden')
                        return false
                      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
                      return !hit || !action.contains(hit)
                    })
                    .map(
                      (action) =>
                        action.getAttribute('aria-label') ||
                        action.title ||
                        action.textContent?.trim() ||
                        action.tagName
                    )
                }),
              { message: 'Occluded header actions at ' + width + 'px, transitions open ' + open }
            )
            .toEqual([])
        }
      }
    } finally {
      await app.close()
    }
  })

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
      await page.getByRole('menuitem', { name: /^Hide Output Preview/ }).click()
      await expect(page.getByTestId('workspace-panel-output-preview')).toHaveCount(0)
      await assertNoHorizontalOverflow(page)

      await page.getByTestId('workspace-menu').click()
      await expect(page.getByRole('menu')).toBeVisible()
      await page.getByRole('menuitem', { name: /^Show Output Preview/ }).click()
      await expect(page.getByTestId('workspace-panel-output-preview')).toBeVisible()
      await assertNoHorizontalOverflow(page)
    } finally {
      await app.close()
    }
  })

  test('workspace layout is restored after relaunch', async () => {
    test.setTimeout(90_000)
    const userDataDir = createE2eUserDataDir()

    await test.step('Persist the hidden preview and quit the operator normally', async () => {
      const app = await launchVersai({ userDataDir })
      try {
        const page = await waitForMainWindow(app)
        await setMainWindowSize(page, app, { width: 1920, height: 1080 })
        await dismissLaunchOverlay(page)
        await assertDockviewShellVisible(page)
        await page.getByTestId('workspace-menu').click()
        await page.getByRole('menuitem', { name: /^Hide Output Preview/ }).click()
        await expect(page.getByTestId('workspace-panel-output-preview')).toHaveCount(0)
        await expect
          .poll(() =>
            page.evaluate(async () => {
              const layout = (await window.api.settings.get()).data?.workspaceLayout
              const panels =
                layout?.dockview && 'panels' in layout.dockview ? layout.dockview.panels : null
              return (
                layout?.presetOrigin === 'custom' &&
                !!panels &&
                typeof panels === 'object' &&
                'editor-viewer' in panels &&
                !('output-preview' in panels)
              )
            })
          )
          .toBe(true)
        await test.step('Wait for a clean exit before reusing the profile', async () => {
          await Promise.all([
            app.waitForEvent('close', { timeout: 15000 }),
            app.evaluate(({ app }) => app.quit())
          ])
          expect(app.process().exitCode).toBe(0)
        })
      } catch (error) {
        if (app.process().exitCode === null) await closeRehearsal(app).catch(() => {})
        throw error
      }
    })

    await test.step('Reopen the same profile and check the restored panels', async () => {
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
        await closeRehearsal(app)
      }
    })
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
      await page.getByRole('menuitem', { name: /^Library/ }).click()
      await page.getByTestId('library-tab-scriptures').click()
      await assertScripturePanesFit()
    } finally {
      await app.close()
    }
  })
})

test('Editor Focus hides Output Preview temporarily and showing it restores the workspace', async () => {
  test.setTimeout(60_000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const output = page.getByRole('button', { name: 'Toggle Output Preview panel visibility' })
    const editor = page.getByRole('button', { name: 'Toggle Editor Focus' })
    const preview = page.getByTestId('live-monitor-box')
    const check = async (focused: boolean, visible: boolean): Promise<void> => {
      await expect(editor).toHaveAttribute('aria-pressed', String(focused))
      await expect(output).toHaveAttribute('aria-pressed', String(visible))
      if (visible) await expect(preview).toBeInViewport()
      else await expect(preview).not.toBeInViewport()
    }
    await check(false, true)
    await editor.click()
    await check(true, false)
    await editor.click()
    await check(false, true)
    await output.click()
    await check(false, false)
    await editor.click()
    await check(true, false)
    await editor.click()
    await check(false, false)
    await editor.click()
    await check(true, false)
    await output.click()
    await check(false, true)
    await editor.click()
    await check(true, false)
    await output.click()
    await check(false, true)
  } finally {
    await app.close()
  }
})
