import { test, expect } from '@playwright/test'
import {
  launchVersai,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay
} from './helpers/launchElectron'

test('pair a mobile presenter, reconnect without repeating Next and revoke access', async ({
  browser
}) => {
  test.setTimeout(60000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const library = page.getByTestId('song-library-browser')
    await library.getByText('Amazing Grace', { exact: true }).first().click()
    await page.getByRole('button', { name: 'Go Live', exact: true }).first().click()
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Cancel' })
      .click()
    const config = await page.evaluate(async () => {
      const api = window.api.localControl
      await window.api.settings.update({
        localControl: {
          enabled: true,
          bindMode: 'loopback',
          port: 19845
        } as import('../../src/shared/localControl').LocalControlSettings
      })
      const info = (await api.getStatus()).data as { port: number; listening: boolean }
      const result = await api.startPairing({ scopes: ['browser_stage', 'slide_navigation'] })
      return { ...info, code: result.data?.code }
    })
    expect(config.listening).toBe(true)
    const phone = await browser.newPage({ viewport: { width: 375, height: 740 }, hasTouch: true })
    const sent: string[] = []
    phone.on('websocket', (ws) =>
      ws.on('framesent', (e) => {
        if (JSON.parse(String(e.payload)).type === 'command') sent.push('command')
      })
    )
    await phone.goto('http://127.0.0.1:' + config.port + '/stage')
    await phone.getByLabel('Pairing code').fill(config.code!)
    await phone.getByRole('button', { name: 'Pair' }).tap()
    const text = phone.locator('#words')
    await expect(text).not.toBeEmpty()
    const before = await text.innerText()
    await phone.getByRole('button', { name: 'Next slide' }).tap()
    await expect(text).not.toHaveText(before)
    const after = await text.innerText()
    await phone.evaluate('socket.close()')
    await expect(phone.getByRole('status')).toContainText('Disconnected')
    await expect(phone.getByRole('status')).toHaveText('Live', { timeout: 10000 })
    await expect(text).toHaveText(after)
    expect(sent).toHaveLength(1)
    await page.evaluate(() => window.api.localControl.revokeAll())
    await expect(phone.getByLabel('Pairing code')).toBeVisible({ timeout: 10000 })
    await expect(text).toBeHidden()
    await phone.close()
  } finally {
    await closeRehearsal(app)
  }
})
