import { test, expect } from '@playwright/test'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'
test('private camera preview and independent public layers', async () => {
  test.setTimeout(60000)
  const app = await launchVersai({ fakeCamera: true })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    })
    const opened = app.waitForEvent('window')
    await page.evaluate(() => window.api.audience.openWindow())
    const audience = await opened
    await page.bringToFront()
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
    await page.getByRole('menuitem', { name: 'Camera and notices' }).click()
    const panel = page.getByLabel('Camera and notices')
    const click = async (name: string): Promise<void> =>
      panel.getByRole('button', { name, exact: true }).click({ timeout: 5000 })
    await click('Preview camera')
    await expect(panel.locator('video')).toBeVisible()
    const camera = audience.locator('img[src^="data:image/jpeg"]')
    await expect(camera).toHaveCount(0)
    await click('Send camera')
    await expect(camera).toBeVisible()
    await panel.getByLabel('Public notice').fill('Rehearsal starting')
    await click('Send notice')
    const notice = audience.getByText('Rehearsal starting')
    await expect(notice).toBeVisible()
    await click('Clear camera')
    await expect(camera).toHaveCount(0)
    await expect(notice).toBeVisible()
    await click('Stop & close')
    await expect(notice).toHaveCount(0)
  } finally {
    await closeRehearsal(app)
  }
})
