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
        await expect(library).toBeVisible()
        const actions = library.getByRole('group', { name: 'Song actions' })
        await expect(actions.getByRole('button')).toHaveCount(2)
        // The restored pane can be narrower than its nominal 220px Dockview minimum.
        // Include both sides of the breakpoints for the full label and tab icons.
        for (const width of ['', '205px', '214px', '260px', '279px', '280px', '343px', '344px']) {
          if (width)
            await library.evaluate((el, w) => {
              el.style.width = w
            }, width)
          await expect
            .poll(
              () =>
                library.evaluate((el) => {
                  const pane = el.getBoundingClientRect()
                  const tabs = el.querySelectorAll<HTMLElement>('[role="tab"]')
                  const add = el.querySelector<HTMLElement>('[aria-label="Add to Agenda"]')
                  const songs = el.querySelectorAll<HTMLElement>(
                    '[aria-label="Song actions"] button'
                  )
                  const controls = [...tabs, add, ...songs]
                  if (tabs.length !== 2 || !add || songs.length !== 2) return 'Missing controls'
                  for (const button of controls) {
                    if (!button) return 'Missing button'
                    const box = button.getBoundingClientRect()
                    if (
                      !box.width ||
                      box.left < pane.left - 1 ||
                      box.right > pane.right + 1 ||
                      button.scrollWidth > button.clientWidth + 1 ||
                      button.scrollHeight > button.clientHeight + 1
                    )
                      return 'Clipped ' + button.textContent + ' at ' + pane.width
                  }
                  const lastTab = tabs[1].getBoundingClientRect()
                  const action = add.getBoundingClientRect()
                  if (
                    lastTab.right > action.left ||
                    lastTab.bottom <= action.top ||
                    lastTab.top >= action.bottom
                  )
                    return 'Tabs and action do not share a row at ' + pane.width
                  return 'fits'
                }),
              { message: 'Library width ' + (width || 'after relaunch') }
            )
            .toBe('fits')
        }
        await library.evaluate((el) => el.style.removeProperty('width'))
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
