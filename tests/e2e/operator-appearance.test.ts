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
        if (!(await page.getByTestId('song-library-browser').isVisible()))
          await page.locator('.versai-dockview-tab[data-panel-id="library-browser"]').click()
        await expect(library).toBeVisible()
        const actions = library.getByRole('group', { name: 'Song actions' })
        await expect(actions.getByRole('button')).toHaveCount(2)
        // Exercise the real restored pane before overriding widths. DejaVu Sans
        // reproduces the wider Linux fallback when Inter isn't installed.
        const checkHeader = (): Promise<string[]> =>
          library.evaluate((el) => {
            const errors: string[] = []
            const tabs = el.querySelectorAll<HTMLElement>('[role="tab"]')
            const add = el.querySelector<HTMLElement>('[aria-label="Add to Agenda"]')
            const songs = el.querySelectorAll<HTMLElement>('[aria-label="Song actions"] button')
            if (tabs.length !== 2 || !add || songs.length !== 2) return ['Missing Library controls']
            const original = el.style.cssText
            try {
              for (const font of ['', 'DejaVu Sans']) {
                el.style.fontFamily = font
                for (const width of [0, 205, 214, 239, 240, 260, 279, 280, 343, 344]) {
                  el.style.width = width ? width + 'px' : ''
                  const pane = el.getBoundingClientRect()
                  const context = (font || 'default') + ' at ' + pane.width + 'px'
                  for (const button of [...tabs, add, ...songs]) {
                    const box = button.getBoundingClientRect()
                    if (
                      !box.width ||
                      box.left < pane.left - 1 ||
                      box.right > pane.right + 1 ||
                      button.scrollWidth > button.clientWidth + 1 ||
                      button.scrollHeight > button.clientHeight + 1
                    )
                      errors.push(context + ' clipped ' + button.innerText)
                  }
                  const lastTab = tabs[1].getBoundingClientRect()
                  const action = add.getBoundingClientRect()
                  if (
                    lastTab.right > action.left ||
                    lastTab.bottom <= action.top ||
                    lastTab.top >= action.bottom
                  )
                    errors.push(
                      context + ' tabs and Agenda action must share one row without overlap'
                    )
                }
              }
            } finally {
              el.style.cssText = original
            }
            return errors
          })
        await expect.poll(checkHeader).toEqual([])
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
