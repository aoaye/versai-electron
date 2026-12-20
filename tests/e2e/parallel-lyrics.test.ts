import { test, expect } from '@playwright/test'
import {
  launchVersai,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay,
  setMainWindowSize
} from './helpers/launchElectron'

test('route bilingual song text to audience preview without touching live', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    page.setDefaultTimeout(10000)
    await dismissLaunchOverlay(page)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    const live = page.getByTestId('live-monitor-box')
    const before = await live.innerText()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByTestId('settings-nav-outputs').click()
    await page.getByLabel('Audience display song language').click()
    await page.getByRole('option', { name: 'Original + translation', exact: true }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close', exact: true })
      .first()
      .click()
    const library = page.getByTestId('song-library-browser')
    await library.getByText('Amazing Grace', { exact: true }).first().click()
    await library.getByRole('button', { name: 'Add to Agenda' }).click()
    const agenda = page.getByTestId('service-flow')
    const song = agenda.getByText('Amazing Grace', { exact: true }).last()
    await song.hover()
    await agenda.getByLabel('Item options').last().click()
    await page.getByText('Edit lyrics', { exact: true }).click()
    await page.getByText('Translations and transliteration', { exact: true }).click()
    await page.getByLabel('Translation 1', { exact: true }).fill('سلام')
    await page.getByText('Save to service', { exact: true }).click()
    await song.click()
    const box = page.getByTestId('preview-monitor-box')
    await expect(box).toContainText('How sweet')
    const arabic = box.getByText('سلام', { exact: true })
    await expect(arabic).toBeVisible()
    expect(await arabic.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl')
    await expect(live).toHaveText(before)
  } finally {
    await closeRehearsal(app)
  }
})
