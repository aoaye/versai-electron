import { test, expect } from '@playwright/test'
import {
  launchVersai,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay,
  setMainWindowSize
} from './helpers/launchElectron'

test('volunteer training isolates the live service and confirms a real cue', async () => {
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
    await page.getByRole('button', { name: 'Help', exact: true }).first().click()
    await page.getByRole('menuitem', { name: 'Volunteer guide' }).click()
    const guide = page.getByRole('dialog', { name: 'Volunteer guide' })
    const click = async (name: string): Promise<void> =>
      guide.getByRole('button', { name, exact: true }).click()
    await expect(guide.getByRole('button', { name: 'Send to Live' })).toHaveCount(0)
    await click('Practise')
    await click('Send to practice screen')
    await expect(guide.getByTestId('guide-screen')).toContainText('Welcome')
    await page.keyboard.press('ArrowRight')
    await expect(guide).toContainText('Cue 3')
    await expect(live).toHaveText(before)
    await click('Operate')
    page.once('dialog', (d) => d.dismiss())
    await click('Send to Live')
    await expect(live).toHaveText(before)
    page.once('dialog', (d) => d.accept())
    await click('Send to Live')
    await expect(live).toContainText('How sweet')
  } finally {
    await closeRehearsal(app)
  }
})
