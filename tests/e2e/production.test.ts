import { test, expect, type Page } from '@playwright/test'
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
    await page.getByRole('menuitem', { name: 'Camera and notices' }).click()
    const panel = page.getByLabel('Camera and notices')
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
    await click('Stream')
    await page.getByLabel('Search workspace', { exact: true }).focus()
    await page.keyboard.type('grace')
    await expect(page.locator('input:focus')).toHaveValue('grace')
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
