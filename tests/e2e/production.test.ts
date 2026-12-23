import { test, expect, type Page } from '@playwright/test'
import {
  closeRehearsal,
  setMainWindowSize,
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
    await page.locator('[aria-controls="output-routing-drawer"]').first().press('Space')
    await page
      .locator('#output-routing-drawer')
      .getByRole('button', { name: 'Camera', exact: true })
      .press('Space')
    await expect(page.getByText('Went live with current preview slide!')).toHaveCount(0)
    const panel = page.getByLabel('Public output controls')
    const click = async (name: string): Promise<void> =>
      panel.getByRole('button', { name, exact: true }).click({ timeout: 5000 })
    await click('Preview camera')
    await expect(panel.locator('video')).toBeVisible()
    const camera = audience.locator('img[src^="data:image/jpeg"]')
    await expect(camera).toHaveCount(0)
    const input = panel.getByRole('combobox', { name: 'Camera input' })
    await expect(input).toHaveText(/fake_device_0/)
    await input.click()
    await page.getByRole('option', { name: 'fake_device_1' }).click()
    await expect(panel.locator('video')).toBeHidden()
    await click('Preview camera')
    await expect(panel.getByText(/Private camera preview/)).toBeVisible()
    expect(
      await panel
        .locator('video')
        .evaluate(
          (el) => ((el as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0].label
        )
    ).toBe('fake_device_1')
    await expect(camera).toHaveCount(0)
    await panel.getByText('Full frame', { exact: true }).click()
    await click('Send camera')
    await expect(camera).toBeVisible()
    await expect(camera).toHaveClass(/object-contain/)
    for (const width of [1440, 1024]) {
      await setMainWindowSize(page, app, { width, height: width === 1024 ? 768 : 900 })
      await expect(panel.getByText('Camera sending to Audience')).toBeVisible()
      await expect(panel.getByText('Full frame · Video only')).toBeVisible()
      const placement = panel.getByLabel('Camera placement')
      for (const label of ['Picture in picture', 'Full frame']) {
        const option = placement.getByLabel(label, { exact: true })
        await expect(option).toBeVisible()
        await expect(option).toHaveCSS('opacity', '1')
        expect(await option.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      }
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await panel.screenshot({ path: test.info().outputPath('camera-' + width + '.png') })
    }
    await click('Minimise')
    await expect(panel.getByText('Camera sending to Audience')).toBeVisible()
    await click('Expand')
    await panel.getByText('Notices', { exact: true }).first().click()
    await panel.getByLabel('Public notice').fill('Rehearsal starting')
    await click('Send notice')
    const notice = audience.getByText('Rehearsal starting')
    await expect(notice).toBeVisible()
    await click('Clear camera')
    await expect(camera).toHaveCount(0)
    await expect(notice).toBeVisible()
    await panel.getByText('Camera', { exact: true }).first().click()
    await click('Stop and close camera')
    await expect(notice).toBeVisible()
    await click('Clear notice')
    await expect(notice).toHaveCount(0)
  } finally {
    await closeRehearsal(app)
  }
})

test('reloading Audience or replacing Stream stops publication until an explicit resend', async () => {
  test.setTimeout(75000)
  const app = await launchVersai({ fakeCamera: true })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    })
    const open = async (target: 'Audience' | 'Stream', transparent = true): Promise<Page> => {
      const opened = app.waitForEvent('window')
      await page.evaluate(
        async ({ target, transparent }) =>
          target === 'Audience'
            ? window.api.audience.openWindow()
            : window.api.stream.openWindow(undefined, { transparent }),
        { target, transparent }
      )
      const output = await opened
      await output.waitForLoadState('load')
      await page.bringToFront()
      return output
    }
    const audience = await open('Audience')
    const stream = await open('Stream')
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
    await page.getByRole('menuitem', { name: 'Camera', exact: true }).click()
    const panel = page.getByLabel('Public output controls')
    const click = async (name: string): Promise<void> =>
      panel.getByRole('button', { name, exact: true }).click({ timeout: 5000 })
    await click('Preview camera')
    await click('Send camera')
    const image = 'img[src^="data:image/jpeg"]'
    await expect(audience.locator(image)).toBeVisible()
    await audience.reload()
    await expect(panel.getByRole('alert')).toBeVisible({ timeout: 4000 })
    await expect(audience.locator(image)).toHaveCount(0)
    await click('Send camera')
    await expect(audience.locator(image)).toBeVisible()
    const nextAudience = app.waitForEvent('window')
    await page.evaluate(() => window.api.audience.openWindow(undefined, { fullscreen: true }))
    const reassigned = await nextAudience
    await reassigned.waitForLoadState('load')
    await page.bringToFront()
    await expect(panel.getByRole('alert')).toBeVisible()
    await expect(reassigned.locator(image)).toHaveCount(0)
    await panel.getByText('Stream', { exact: true }).click()
    await page.getByLabel('Search workspace', { exact: true }).focus()
    await page.keyboard.type('grace')
    await expect(page.locator('input:focus')).toHaveValue('grace')
    await panel.getByText('Notices', { exact: true }).first().click()
    await panel.getByLabel('Public notice').fill('Only the original stream')
    await click('Send notice')
    await expect(stream.getByText('Only the original stream')).toBeVisible()
    // The disabled Send button loses focus. Escape should not dismiss the old search.
    await page.keyboard.press('Escape')
    await expect(stream.getByText('Only the original stream')).toHaveCount(0)
    await expect(panel.getByText(/Return to live/)).toBeVisible()
    await page.keyboard.press('Escape')
    await click('Send notice')
    await expect(stream.getByText('Only the original stream')).toBeVisible()
    const replacement = await open('Stream', false)
    await expect(panel.getByRole('alert')).toBeVisible()
    await expect(replacement.getByText('Only the original stream')).toHaveCount(0)
    await click('Send notice')
    await expect(replacement.getByText('Only the original stream')).toBeVisible()
    await panel.getByLabel('Public notice').focus()
    for (const key of ['Control+b', 'Control+l', 'Control+Shift+e', 'Escape']) {
      await page.keyboard.press(key)
      await expect(panel.getByText(/Return to live/)).toBeVisible()
      await page.keyboard.press(key)
      await expect(panel.getByText(/Return to live/)).toHaveCount(0)
      await expect(panel.getByRole('button', { name: 'Clear notice' })).toHaveCount(0)
      if (key !== 'Escape') {
        await click('Send notice')
        await expect(replacement.getByText('Only the original stream')).toBeVisible()
        await panel.getByLabel('Public notice').focus()
      }
    }
    await expect(replacement.getByText('Only the original stream')).toHaveCount(0)
    await expect(panel.getByRole('button', { name: 'Clear notice' })).toHaveCount(0)
  } finally {
    await closeRehearsal(app)
  }
})
