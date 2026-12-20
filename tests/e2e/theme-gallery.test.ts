import { expectEditorLayout } from './helpers/editorLayout'
import { test, expect, type Locator } from '@playwright/test'
import {
  launchVersai,
  waitForMainWindow,
  dismissLaunchOverlay,
  setMainWindowSize,
  closeRehearsal
} from './helpers/launchElectron'

async function expectFullLabel(label: Locator): Promise<void> {
  await label.scrollIntoViewIfNeeded()
  await expect(label).toBeVisible()
  expect(
    await label.evaluate((el) =>
      [el, ...el.querySelectorAll('span')].every(
        (node) =>
          !node.clientWidth ||
          !node.textContent?.trim() ||
          (node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1)
      )
    )
  ).toBe(true)
}

test('large labels fit and a template can be duplicated without changing either monitor', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    const btn = (name: string): Locator => page.getByRole('button', { name, exact: true }).first()
    const shot = async (name: string): Promise<Buffer> =>
      page.screenshot({ path: test.info().outputPath(name + '.png') })
    await btn('Settings').click()
    await page.getByTestId('settings-nav-appearance').click()
    const content = page.getByTestId('settings-hub-content')
    for (const name of ['Spacious', 'Large', 'Show'])
      await content.getByRole('radio', { name, exact: true }).click()
    const contrast = content.getByRole('button', { name: /High Contrast/ })
    await contrast.click()
    await expectFullLabel(contrast)
    await page.keyboard.press('Escape')
    await btn('Show Media').click()
    await btn('Background Media').click()
    const motion = 'Midnight Deep Blue Wave'
    const label = page.getByText(motion, { exact: true }).first()
    await expectFullLabel(label)
    await shot('backgrounds')
    await label.click()
    const preview = page
      .getByTestId('preview-monitor-box')
      .locator('[data-motion-background="' + motion + '"]')
    await expect(preview).toBeVisible()
    const live = page.getByTestId('live-monitor-box')
    const original = await live.innerText()
    await btn('Themes').click()
    const gallery = page.getByRole('region', { name: 'Display templates' })
    const selected = 'Scripture Lower Third'
    await expect(gallery.getByText(selected)).toBeVisible()
    await expect(gallery.getByRole('button', { name: 'Edit Theme' })).toBeInViewport({
      ratio: 0.99
    })
    await shot('themes')
    for (const button of await gallery.getByRole('button').all()) await expectFullLabel(button)
    await gallery.getByRole('button', { name: selected }).click()
    const editor = page.getByTestId('display-template-editor')
    await expect(editor.getByTestId('template-list-scripture-lower-third')).toHaveAttribute(
      'aria-current',
      'true'
    )
    await shot('editor')
    await editor.getByTestId('template-duplicate').click()
    await editor.locator('[data-testid^="layer-"]').first().click()
    for (const [width, height] of [
      [1024, 768],
      [1440, 900]
    ]) {
      await setMainWindowSize(page, app, { width, height })
      for (const tab of ['Canvas & Layout', 'Style & Typography', 'Output Assignment']) {
        await editor.getByRole('tab', { name: tab }).click()
        await shot(tab.split(' ')[0] + width)
        await expectEditorLayout(editor)
        await editor.getByRole('button', { name: 'Close', exact: true }).click({ trial: true })
        if (tab === 'Output Assignment') {
          const stream = editor
            .getByTestId('output-preview-stream')
            .getByTestId('template-compositor-preview')
          expect(await stream.evaluate((el) => el.clientWidth / el.clientHeight)).toBeCloseTo(
            9 / 16,
            1
          )
        }
      }
    }
    await editor.getByRole('tab', { name: 'Canvas & Layout' }).click()
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    const name = 'Sunday evening captions for the overflow room'
    await editor.getByTestId('template-rename').fill(name)
    await editor.getByTestId('template-save').click()
    await expect(editor.getByTestId('template-message')).toContainText('Saved')
    await editor.getByRole('button', { name: 'Close', exact: true }).click()
    const custom = gallery.getByRole('button', { name })
    await expectFullLabel(custom)
    await shot('duplicate')
    await custom.click()
    await expect(editor.getByTestId('template-rename')).toHaveValue(name)
    await editor.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(preview).toBeVisible()
    await expect(live).toHaveText(original)
    await expect(live.locator('[data-motion-background]')).toHaveCount(0)
  } finally {
    await closeRehearsal(app)
  }
})
test('Edit and search open output themes from the song workspace', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const editor = page.getByTestId('display-template-editor')
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
    await page.getByRole('menuitem', { name: 'Theme & Style Editor' }).click()
    await expect(editor).toBeVisible()
    await editor.getByRole('button', { name: 'Close', exact: true }).click()
    await page.keyboard.press('Control+k')
    const query = page.getByLabel('Search workspace', { exact: true })
    await query.fill('theme')
    await page.getByText('Open Theme & Style Editor', { exact: true }).first().click()
    await expect(editor).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})
