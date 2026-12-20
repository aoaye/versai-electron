import { test, expect } from '@playwright/test'
import {
  launchVersai,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay,
  setMainWindowSize
} from './helpers/launchElectron'

test('time and rehearse a service without changing Live', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    const live = page.getByTestId('live-monitor-box')
    const before = await live.innerText()
    const library = page.getByTestId('song-library-browser')
    await library.getByText('Amazing Grace', { exact: true }).first().click()
    await library.getByRole('button', { name: 'Add to Agenda' }).click()
    await page.locator('.versai-dockview-tab[data-panel-id="service-flow"]').first().click()
    await page.getByRole('button', { name: 'Running order' }).click()
    const dialog = page.getByRole('dialog', { name: 'Running order' })
    const click = async (name: string): Promise<void> =>
      dialog.getByRole('button', { name, exact: true }).click()
    await click('No loop')
    await dialog.getByLabel('Minutes').first().fill('2')
    await dialog.getByLabel('Owner').first().fill('Sam')
    await click('Apply timing')
    await click('Rehearse')
    await click('Hold')
    await click('+1 min')
    await expect(dialog.getByText(/03:00|02:59|3:00|2:59/).first()).toBeVisible()
    await click('Resume')
    await click('Skip')
    await expect(dialog.getByText(/actual/).first()).toBeVisible()
    await expect(live).toHaveText(before)
    await click('End review')
    await expect(dialog.getByLabel('Owner').first()).toHaveValue('Sam')
    await click('Pre-service loop')
    page.once('dialog', (prompt) => prompt.accept())
    await click('Start Auto Live…')
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Start Service', exact: true })
      .click()
    await expect(dialog.getByText(/Auto Live ·/)).toBeVisible()
    await click('Skip')
    await expect(dialog.getByText(/Auto Live ·/)).toBeVisible()
    await click('Minimise')
    await page.getByRole('button', { name: 'Blackout', exact: true }).first().click()
    await expect(dialog.getByText(/Automatic cues stopped/)).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})
