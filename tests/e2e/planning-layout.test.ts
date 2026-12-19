import { test, expect, type Locator } from '@playwright/test'
import { rm } from 'node:fs/promises'
import {
  createE2eUserDataDir,
  dismissLaunchOverlay,
  launchVersai,
  setMainWindowSize,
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
      await setMainWindowSize(page, app, { width, height: 800 })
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
    const workspace = page.getByRole('button', { name: 'Workspace', exact: true })
    await workspace.click()
    await page.getByRole('menuitem', { name: /Save Current Layout as Preset/ }).click()
    const presetName = page.getByRole('textbox', { name: 'Preset name' })
    await expect(presetName).toBeFocused()
    await presetName.fill('Rehearsal desk')
    await presetName.press('Enter')
    await expect(presetName).toHaveCount(0)
    await workspace.click()
    await expect(page.getByRole('menuitem', { name: 'Rehearsal desk', exact: true })).toBeVisible()
  } finally {
    await app.close()
    await rm(profile, { recursive: true, force: true })
  }
})
