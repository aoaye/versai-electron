import { test, expect, type Locator } from '@playwright/test'
import { rm } from 'node:fs/promises'
import {
  createE2eUserDataDir,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('Planning & Editing dedicates the widest pane to the editor', async () => {
  const profile = createE2eUserDataDir()
  const app = await launchVersai({ userDataDir: profile })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const panel = (id: string): Locator => page.getByTestId('workspace-panel-' + id)
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 800 })
      await page.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Planning & Editing', exact: true }).click()
      await expect(panel('media-browser')).toHaveCount(0)
      await expect(panel('library-browser')).toBeVisible()
      await expect
        .poll(async () => {
          const [editor, output] = await Promise.all([
            panel('editor-viewer').boundingBox(),
            panel('output-preview').boundingBox()
          ])
          return Boolean(
            editor && output && output.width <= width * 0.26 && editor.width >= width * 0.42
          )
        })
        .toBe(true)
      await page.getByRole('button', { name: 'Workspace', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Default / Live Operation', exact: true }).click()
      await expect(panel('media-browser')).toBeVisible()
    }
  } finally {
    await app.close()
    await rm(profile, { recursive: true, force: true })
  }
})
