import { test, expect, type Locator } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import {
  launchVersai,
  waitForMainWindow,
  dismissLaunchOverlay,
  setMainWindowSize,
  closeRehearsal
} from './helpers/launchElectron'
test('caption import preserves a reference and the reviewed slide boundaries', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const fixture = test.info().outputPath('example.srt')
    await writeFile(
      fixture,
      '1\n00:00:00,000 --> 00:00:02,000\nMorning light\nAcross the hills\n\n2\n00:00:02,000 --> 00:00:04,000\nVoices rise\nWe sing together\n'
    )
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, fixture)
    const button = (name: string): Locator =>
      page.getByRole('button', { name, exact: true }).first()
    await button('New Song').click()
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await button('Import lyrics').click()
    const dialog = page.getByRole('dialog', { name: 'Import lyrics' })
    await dialog.getByLabel('Song name').fill('Review fixture')
    await dialog.getByRole('button', { name: 'Paste lyrics' }).click()
    await dialog.getByLabel('Lyric draft').fill('Original')
    await button('Review slides').click()
    await dialog.getByText('Review wording, phrasing and vocal parts').click()
    await dialog.getByLabel('Reference lyrics for comparison').fill('Reference')
    await dialog.getByRole('button', { name: 'Recording', exact: true }).click()
    page.once('dialog', (prompt) => prompt.accept())
    await button('Choose file').click()
    await dialog.getByLabel('Preferred lines per slide').fill('2')
    await expect(dialog.getByLabel('Slide preview', { exact: true }).locator('li')).toHaveCount(2)
    await dialog.getByText('Review wording, phrasing and vocal parts').click()
    await expect(dialog.getByLabel('Reference lyrics for comparison')).toHaveValue('Reference')
    await page.screenshot({ path: test.info().outputPath('review.png') })
    await button('Apply reviewed slides').click()
    await button('Preview slides').click()
    await expect(page.getByLabel('Song slide preview')).toBeVisible()
    await expect(page.getByLabel('Song slide preview').locator('figure')).toHaveCount(2)
    await button('Save Song').click()
    await page
      .getByTestId('song-library-browser')
      .getByText('Review fixture', { exact: true })
      .first()
      .click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('Across the hills')
    await expect(page.getByTestId('preview-monitor-box')).not.toContainText('Voices rise')
  } finally {
    await closeRehearsal(app)
  }
})

for (const route of ['editor', 'import']) {
  test('creates the same section slides via ' + route, async () => {
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await dismissLaunchOverlay(page)
      const button = (name: string): Locator =>
        page.getByRole('button', { name, exact: true }).first()
      await button('New Song').click()
      await setMainWindowSize(page, app, { width: 1024, height: 768 })
      const lyrics = 'Verse 1\nNorth\nSouth\nWest\nEast\nHook\nMorning light'
      const field = page.getByLabel('Bulk lyrics paste field')
      if (route === 'editor') {
        await field.fill(lyrics)
        await field.press('ControlOrMeta+Enter')
      } else {
        await button('Import lyrics').click()
        const dialog = page.getByRole('dialog', { name: 'Import lyrics' })
        await dialog.getByLabel('Song name').fill('Rehearsal')
        await button('Recording').click()
        await dialog.getByLabel('Recording link (optional)').fill('https://youtu.be/abcdefghijk')
        await expect(dialog.getByText('Checking recording tools…')).toHaveCount(0, {
          timeout: 10000
        })
        await page.screenshot({ path: test.info().outputPath('recording.png') })
        await button('Paste lyrics').click()
        await dialog.getByLabel('Lyric draft').fill(lyrics)
        await button('Review slides').click()
        await button('Apply reviewed slides').click()
      }
      await expect(field).toHaveValue(
        '[verse]\nNorth\nSouth\nWest\nEast\n\n[chorus]\nMorning light'
      )
      await button('Preview slides').click()
      const slides = page.getByLabel('Song slide preview').locator('figure')
      await expect(slides).toHaveCount(3)
      await expect(slides.nth(1)).toContainText('East')
      await expect(slides.nth(2)).toContainText('Morning light')
    } finally {
      await closeRehearsal(app)
    }
  })
}
