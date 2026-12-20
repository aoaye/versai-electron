import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  launchVersai,
  closeRehearsal,
  createE2eUserDataDir,
  waitForMainWindow,
  dismissLaunchOverlay,
  setMainWindowSize
} from './helpers/launchElectron'

async function prepare(page: Page): Promise<void> {
  const library = page.getByTestId('song-library-browser')
  await library.getByText('Amazing Grace', { exact: true }).first().click()
  await library.getByRole('button', { name: 'Add to Agenda' }).click()
}
async function recover(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'File', exact: true }).first().click()
  await page.getByRole('menuitem', { name: 'Venue and recovery' }).click()
}
test('offline display release survives relaunch and matching cue stages on a second profile', async () => {
  test.setTimeout(120000)
  const userDataDir = createE2eUserDataDir()
  let app = await launchVersai({ userDataDir })
  try {
    let page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await prepare(page)
    await page.getByRole('button', { name: 'Help', exact: true }).first().click()
    await page.getByRole('menuitem', { name: 'Volunteer guide' }).click()
    const guide = page.getByRole('dialog', { name: 'Volunteer guide' })
    await guide.getByRole('button', { name: 'Operate', exact: true }).click()
    page.once('dialog', (d) => d.accept())
    await guide.getByRole('button', { name: 'Send to Live' }).click()
    await expect(page.getByTestId('live-monitor-box')).toContainText('How sweet')
    await page
      .getByRole('dialog', { name: /Start service/i })
      .getByRole('button', { name: 'Cancel' })
      .click({ timeout: 5000 })
    await guide.getByRole('button', { name: /Close/i }).first().click({ timeout: 4000 })
    await expect(guide).toHaveCount(0)
    const open = app.waitForEvent('window')
    await page.evaluate(() => window.api.audience.openWindow())
    const audience = await open
    await audience.waitForURL(/audience.html/)
    await page.bringToFront()
    await recover(page)
    const panel = (): Locator => page.getByRole('dialog', { name: 'Venue and recovery' })
    const click = async (name: string): Promise<void> =>
      panel().getByRole('button', { name, exact: true }).click({ timeout: 5000 })
    await panel().getByLabel('Venue name').fill('Main hall')
    await click('Save venue')
    await expect(panel()).toContainText('Main hall')
    const code = await panel().locator('strong').innerText()
    expect(code).toMatch(/^1-1-/)
    await click('Blackout')
    await click('Test displays for 10s')
    await expect(audience.getByText('Audience test')).toBeVisible()
    await click('Stop test')
    await expect(audience.getByText('Audience test')).toHaveCount(0)
    page.once('dialog', (d) => d.accept())
    await click('Enter display standby')
    await expect.poll(() => audience.isClosed()).toBe(true)
    await page.evaluate(async () => {
      const id = (await window.api.display.getScreens()).data![0].id
      const venues = (await window.api.settings.get()).data!.venues!
      venues[0].outputs.audience = { ...venues[0].outputs.audience, enabled: true, displayId: id }
      await window.api.settings.update({ venues })
    })
    await closeRehearsal(app)
    app = await launchVersai({ userDataDir })
    page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await page.getByRole('button', { name: /Displays on standby/ }).click()
    await expect(panel()).toContainText('Main hall')
    await page.evaluate(async () => {
      await window.api.audience.openWindow()
      await window.api.stream.openWindow()
      await window.api.stage.openWindow()
    })
    expect(
      await page.evaluate(async () => (await window.api.window.getOpenOutputWindows!()).data)
    ).toEqual({ audience: false, stage: false, stream: false })
    page.once('dialog', (d) => d.accept())
    await click('Release standby')
    await expect(panel()).toContainText('Standby released')
    page.once('dialog', (d) => d.accept())
    const restored = app.waitForEvent('window', { timeout: 10000 })
    await click('Apply venue')
    const reopened = await restored
    await reopened.waitForURL(/audience.html/)
    await page.bringToFront()
    await click('Test displays for 10s')
    await expect(reopened.getByText('Audience test')).toBeVisible()
    page.once('dialog', (d) => d.accept())
    await click('Enter display standby')
    await expect.poll(() => reopened.isClosed()).toBe(true)
    await closeRehearsal(app)
    app = await launchVersai()
    page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await prepare(page)
    await recover(page)
    page.once('dialog', (d) => d.accept())
    await click('Enter display standby')
    const input = panel().getByLabel('Cue code')
    await input.fill(code + 'X')
    await expect(panel().getByRole('button', { name: 'Preview cue' })).toBeDisabled()
    await input.fill(code)
    await click('Preview cue')
    await expect(panel()).toContainText('Selected in Preview')
    await expect(page.getByTestId('live-monitor-box')).not.toContainText('How sweet')
    page.once('dialog', (d) => d.accept())
    await click('Release standby')
    await expect(panel()).toContainText('Standby released')
  } finally {
    await closeRehearsal(app)
  }
})
