import { test, expect } from '@playwright/test'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('motion backgrounds animate off focus and color changes wait for Go Live', async () => {
  test.setTimeout(60000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await page
      .getByTestId('song-library-browser')
      .getByText('Amazing Grace', { exact: true })
      .first()
      .click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('How sweet')
    await page.getByRole('button', { name: 'Show Media', exact: true }).click()
    await page.getByText('Background Media', { exact: true }).first().click({ timeout: 4000 })
    await page.getByText('Ambient Purple Motion', { exact: true }).first().click({ timeout: 4000 })
    const preview = page.getByTestId('preview-monitor-box')
    await expect(preview.locator('[data-motion-background]')).toBeVisible()
    const frame = async (target: typeof preview): Promise<string> => {
      const png = await target.screenshot()
      return app.evaluate(
        ({ nativeImage }, data) => {
          const pixels = nativeImage
            .createFromDataURL(data)
            .resize({ width: 24, height: 14 })
            .toBitmap()
          return pixels.toString('hex')
        },
        'data:image/png;base64,' + png.toString('base64')
      )
    }
    const motion = '[data-motion-background="Ambient Purple Motion"]'
    await expect
      .poll(async () => new Set((await frame(preview.locator(motion))).match(/.{8}/g)).size)
      .toBeGreaterThan(10)
    const opened = app.waitForEvent('window')
    await page.evaluate(() => window.api.audience.openWindow())
    const audience = await opened
    await audience.waitForLoadState('domcontentloaded')
    await page.bringToFront()
    await page.getByRole('button', { name: 'Go Live' }).first().click({ timeout: 4000 })
    await expect(audience.locator('[data-motion-background]')).toBeVisible()
    await expect(
      page.getByTestId('live-monitor-box').locator('[data-motion-background]')
    ).toBeVisible()
    await page.getByRole('button', { name: 'Start Service', exact: true }).click({ timeout: 10000 })
    await expect(audience.getByText(/How sweet/).first()).toBeVisible()
    const output = audience.locator(motion)
    const first = await frame(output)
    await expect.poll(() => frame(output)).not.toBe(first)
    const live = page.getByTestId('live-monitor-box').locator(motion)
    const before = await frame(live)
    await expect.poll(() => frame(live)).not.toBe(before)

    await page.getByLabel('Pick custom background color').fill('#127845')
    const solid = '[style*="rgb(18, 120, 69)"]'
    await expect(preview.locator(solid)).toBeVisible()
    await expect(output).toBeVisible()

    await page.getByText('Go Live', { exact: true }).first().click({ timeout: 5000 })
    await expect(audience.locator(solid)).toBeVisible()
    await expect(output).toHaveCount(0)
    await page.getByText('Ethereal Cloud Slow', { exact: true }).first().dblclick({ delay: 75 })
    await expect(audience.locator('[data-motion-background="Ethereal Cloud Slow"]')).toBeVisible()
    await expect(audience.getByText(/How sweet/).first()).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})
