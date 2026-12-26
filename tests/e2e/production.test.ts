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
    await panel.getByLabel('Seconds', { exact: true }).fill('2')
    await click('Replace notice')
    await expect(notice).toHaveCount(0, { timeout: 5000 })
    await expect(camera).toBeVisible()
    await panel.getByLabel('Seconds', { exact: true }).fill('30')
    await click('Send notice')
    await expect(notice).toBeVisible()
    await click('Clear notice')
    await expect(notice).toHaveCount(0)
    await expect(camera).toBeVisible()
    await click('Send notice')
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
    // The disabled Send button loses focus. Escape (one-shot Clear) keeps public notices
    // intact (VRS-467) and should not dismiss the old search.
    await page.keyboard.press('Escape')
    await expect(stream.getByText('Only the original stream')).toBeVisible()
    await expect(panel.getByText(/Return to live/)).toHaveCount(0)
    await expect(page.getByLabel('Search workspace', { exact: true })).toHaveValue('grace')
    const replacement = await open('Stream', false)
    await expect(panel.getByRole('alert')).toBeVisible()
    await expect(replacement.getByText('Only the original stream')).toHaveCount(0)
    await click('Send notice')
    await expect(replacement.getByText('Only the original stream')).toBeVisible()
    await panel.getByLabel('Public notice').focus()
    for (const key of ['Control+b', 'Control+l', 'Control+Shift+e']) {
      await page.keyboard.press(key)
      await expect(panel.getByText(/Return to live/)).toBeVisible()
      await page.keyboard.press(key)
      await expect(panel.getByText(/Return to live/)).toHaveCount(0)
      await expect(panel.getByRole('button', { name: 'Clear notice' })).toHaveCount(0)
      await click('Send notice')
      await expect(replacement.getByText('Only the original stream')).toBeVisible()
      await panel.getByLabel('Public notice').focus()
    }
    // Escape (one-shot Clear) preserves public overlays (VRS-467).
    await page.keyboard.press('Escape')
    await expect(panel.getByText(/Return to live/)).toHaveCount(0)
    await expect(replacement.getByText('Only the original stream')).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Clear notice' })).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})

test('private notice drafts, explicit replacement and safe-area rendering without camera access', async () => {
  test.setTimeout(75000)
  const app = await launchVersai({ fakeCamera: true })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => {
        throw Error('Unexpected camera request')
      }
    })
    const opened = app.waitForEvent('window')
    await page.evaluate(() => window.api.audience.openWindow())
    const output = await opened
    await output.waitForLoadState('load')
    await page.bringToFront()
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
    await page.getByRole('menuitem', { name: 'Notices', exact: true }).click()
    const panel = page.getByLabel('Public output controls')
    const text = panel.getByLabel('Public notice')
    const seconds = panel.getByLabel('Seconds', { exact: true })
    const banner = output.locator('[data-notice-banner]')
    const preview = panel.locator('[data-notice-banner]')
    const click = async (name: string): Promise<void> =>
      panel.getByRole('button', { name, exact: true }).click({ timeout: 5000 })
    await text.fill('Welcome')
    await seconds.fill('2.5')
    await expect(panel.getByRole('button', { name: 'Send notice' })).toBeDisabled()
    await seconds.fill('60')
    await expect(banner).toHaveCount(0)
    await click('Send notice')
    await expect(banner).toHaveText('Welcome')
    await panel.getByLabel('Notice position').getByLabel('Top').click()
    await panel.getByLabel('Notice text size').getByLabel('Large').click()
    await panel.getByLabel('Notice background').getByLabel('Light').click()
    for (const [width, message, dir] of [
      [1440, 'W'.repeat(120), 'ltr'],
      [1440, 'WWWWWWWWWW '.repeat(11).trim(), 'ltr'],
      [1024, 'WWWWWWWWWW '.repeat(11).trim(), 'ltr'],
      [1024, 'مرحبا '.repeat(20).trim(), 'rtl']
    ] as const) {
      await setMainWindowSize(page, app, { width, height: width === 1024 ? 768 : 900 })
      await text.fill(message)
      await expect(preview).toHaveText(message)
      if ((await banner.textContent()) === message) {
        await text.fill('Next announcement')
        await expect(banner).toHaveText(message)
        await text.fill(message)
      } else await expect(banner).not.toHaveText(message)
      await click('Replace notice')
      await expect(banner).toHaveText(message)
      await expect(banner).toHaveCSS('background-color', 'rgb(255, 255, 255)')
      await expect(banner).toHaveCSS('direction', dir)
      for (const layer of [preview, banner]) {
        expect(
          await layer.evaluate((el) => {
            const box = el.getBoundingClientRect()
            const host = el.offsetParent!.getBoundingClientRect()
            return (
              el.scrollWidth <= el.clientWidth &&
              box.left >= host.left + host.width * 0.049 &&
              box.right <= host.right - host.width * 0.049 &&
              box.top >= host.top + host.height * 0.049 &&
              box.bottom <= host.bottom - host.height * 0.049
            )
          })
        ).toBe(true)
      }
      await panel
        .getByLabel('Public notice')
        .evaluate((el) => el.scrollIntoView({ block: 'nearest' }))
      await expect(panel.getByRole('timer')).toBeInViewport()
      await panel.screenshot({ path: test.info().outputPath('notice-' + width + '.png') })
      await click('Minimise')
      await expect(panel.getByRole('timer')).toBeVisible()
      await expect(panel.getByText(message, { exact: true }).first()).toBeVisible()
      await click('Expand')
    }
    await seconds.fill('2')
    await click('Replace notice')
    await expect(banner).toHaveCount(0, { timeout: 5000 })
    await expect(panel.getByRole('timer')).toHaveCount(0)
    await expect(panel.getByRole('alert')).toHaveCount(0)
  } finally {
    await closeRehearsal(app)
  }
})

test('stage timer reaches confidence and overtime without appearing on public outputs', async () => {
  test.setTimeout(60000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await setMainWindowSize(page, app, { width: 1440, height: 800 })
    await dismissLaunchOverlay(page)
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    })
    const open = async (target: 'audience' | 'stage' | 'stream'): Promise<Page> => {
      const opened = app.waitForEvent('window', { timeout: 10000 })
      await page.evaluate(async (key) => {
        await window.api[key].openWindow()
      }, target)
      const output = await opened
      await output.waitForLoadState('load')
      await page.bringToFront()
      return output
    }
    const audience = await open('audience')
    const stream = await open('stream')
    const stage = await open('stage')
    const timer = page.getByRole('button', { name: 'Stage countdown timer' })
    await timer.click()
    const controls = page.getByRole('dialog', { name: 'Stage countdown', exact: true })
    await controls.getByLabel('Custom timer minutes').fill('0')
    await controls.getByLabel('Custom timer seconds').fill('6')
    await controls.getByRole('button', { name: 'Start', exact: true }).click()
    const widget = stage.locator('[data-stage-widget="countdown"]')
    const surfaces = [
      audience.locator('body'),
      stream.locator('body'),
      page.getByTestId('live-monitor-box')
    ]
    for (const overtime of [false, true]) {
      const digits = overtime ? /\+0:0[1-9]/ : /^0:0[1-6]$/
      await expect(timer).toHaveText(digits, { timeout: 12000 })
      await expect(widget).toContainText(overtime ? /\+00:0[1-9]/ : /00:0[1-6]/)
      for (const surface of surfaces) {
        await expect(surface).toBeVisible()
        await expect(surface).not.toContainText(/\d+:\d\d/)
      }
    }
    await stage.screenshot({ path: test.info().outputPath('stage-overtime.png') })
    await timer.click()
    await controls.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(widget).toBeHidden()
  } finally {
    await closeRehearsal(app)
  }
})
