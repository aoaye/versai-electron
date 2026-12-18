import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  launchVersai,
  setMainWindowSize,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay
} from './helpers/launchElectron'

test('operator palettes, accessibility and density persist without changing live content', async () => {
  const info = test.info()
  test.setTimeout(120000)
  const dir = await mkdtemp(join(tmpdir(), 'versai-appearance-'))
  for (const restart of [false, true]) {
    const app = await launchVersai({ userDataDir: dir })
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1024, height: 768 })
      await dismissLaunchOverlay(page)
      const root = page.locator('html')
      const live = page.getByTestId('live-monitor-box')
      await expect(live).toBeVisible()
      const original = await live.innerText()
      const settings = page.getByRole('button', { name: 'Settings', exact: true })
      if (restart) {
        for (const [key, value] of Object.entries({
          palette: 'midnight',
          accent: 'teal',
          density: 'spacious',
          textSize: 'large',
          labels: 'show',
          motion: 'reduced'
        })) {
          await expect.poll(() => root.evaluate((e, k) => e.dataset[k], key)).toBe(value)
        }
        const library = page.getByTestId('song-library-browser')
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        const tab = await library.getByTestId('library-tab-scriptures').boundingBox()
        const add = await library
          .getByRole('button', { name: 'Add to Agenda', exact: true })
          .boundingBox()
        expect(tab && add && tab.x + tab.width <= add.x).toBe(true)
        await page.screenshot({ path: info.outputPath('compact-midnight.png') })
      }
      await settings.click()
      await page.getByTestId('settings-nav-appearance').click()
      const content = page.getByTestId('settings-hub-content')
      if (restart) {
        await content.getByRole('button', { name: 'Reset appearance' }).click()
        await expect(root).toHaveAttribute('data-density', 'comfortable')
        await expect(root).toHaveAttribute('data-labels', 'auto')
        await expect(root).toHaveAttribute('data-motion', 'system')
      } else {
        for (const [name, id] of Object.entries({
          Ivory: 'ivory',
          Linen: 'linen',
          Graphite: 'graphite',
          'Studio Black': 'black',
          'High Contrast': 'contrast',
          Slate: 'slate',
          Midnight: 'midnight'
        })) {
          await content.getByRole('button', { name: new RegExp('^' + name) }).click()
          await expect(root).toHaveAttribute('data-palette', id)
          await expect(live).toHaveText(original)
        }
        await content.getByRole('button', { name: 'Teal' }).click()
        await page.screenshot({ path: info.outputPath('appearance.png') })
        for (const name of ['Compact', 'Spacious', 'Large', 'Show'])
          await content.getByRole('radio', { name, exact: true }).click()
        await content.getByRole('switch', { name: 'Reduce motion' }).click()
        await expect(root).toHaveAttribute('data-motion', 'reduced')
      }
      await expect
        .poll(() => content.evaluate((e) => e.scrollWidth - e.clientWidth))
        .toBeLessThanOrEqual(1)
      await page.keyboard.press('Escape')
      await expect(content).toBeHidden()
      await expect(live).toHaveText(original)
    } finally {
      await closeRehearsal(app)
    }
  }
  await rm(dir, { recursive: true, force: true })
})
