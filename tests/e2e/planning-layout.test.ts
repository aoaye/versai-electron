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

test('lock survives restart and reset restores the selected preset after edits', async () => {
  test.setTimeout(80000)
  const profile = createE2eUserDataDir()
  let app = await launchVersai({ userDataDir: profile })
  try {
    let page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const lock = (): Locator => page.getByRole('button', { name: 'Lock workspace layout' })
    const reset = (): Locator => page.getByRole('button', { name: 'Restore active layout' })
    const workspace = (): Locator => page.getByRole('button', { name: 'Workspace', exact: true })
    const output = (): Locator =>
      page.getByRole('button', { name: 'Toggle Output Preview panel visibility' })
    await workspace().click()
    await page.getByRole('menuitem', { name: 'Planning & Editing' }).click()
    await output().click()
    await expect(page.getByTestId('live-monitor-box')).toHaveCount(0)
    await expect(reset()).toHaveAttribute('title', 'Restore Planning & Editing layout')
    await reset().click()
    await expect(page.getByTestId('live-monitor-box')).toBeInViewport()
    await expect(page.getByTestId('workspace-panel-media-browser')).toHaveCount(0)
    await lock().click()
    await expect(lock()).toHaveAttribute('aria-pressed', 'true')
    await expect(reset()).toBeDisabled()
    const editor = page.getByTestId('workspace-panel-editor-viewer')
    const bounds = await editor.boundingBox()
    const tab = page.locator('.versai-dockview-tab[data-panel-id="service-flow"]').first()
    await tab.dragTo(editor)
    await expect.poll(() => editor.boundingBox()).toEqual(bounds)
    await expect(page.getByTestId('workspace-panel-service-flow')).toBeInViewport()
    await expect(page.locator('.versai-dockview-tab__hide:visible')).toHaveCount(0)
    await expect(page.locator('.dv-sash').first()).toHaveCSS('pointer-events', 'none')
    await output().click()
    await expect(page.getByTestId('live-monitor-box')).toBeInViewport()
    await expect
      .poll(() =>
        page.evaluate(async () => (await window.api.settings.get()).data?.workspaceLayoutLocked)
      )
      .toBe(true)
    await app.close()
    app = await launchVersai({ userDataDir: profile })
    page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await expect(lock()).toHaveAttribute('aria-pressed', 'true')
    await lock().click()
    await expect(reset()).toBeEnabled()
    await expect(page.locator('.versai-dockview-tab__hide:visible').first()).toBeVisible()
    await workspace().click()
    await page.getByRole('menuitem', { name: /Save Current Layout as Preset/ }).click()
    await page.getByLabel('Preset name').fill('Rehearsal')
    await page.getByLabel('Preset name').press('Enter')
    await expect(reset()).toHaveAttribute('title', 'Restore Rehearsal layout')
    await output().click()
    await expect(page.getByTestId('live-monitor-box')).toHaveCount(0)
    await reset().click()
    await expect(page.getByTestId('live-monitor-box')).toBeInViewport()
  } finally {
    await app.close()
  }
})
