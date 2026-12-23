import { test, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  launchVersai,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay,
  setMainWindowSize
} from './helpers/launchElectron'

test('spoken navigation updates live scripture without taking the queued preview', async () => {
  test.setTimeout(90000)
  const app = await launchVersai({
    microphoneFixture: join(
      __dirname,
      '../../scripts/transcribe-spike/fixtures/speech/clip-order/concord.wav'
    )
  })
  try {
    const page = await waitForMainWindow(app)
    await setMainWindowSize(page, app, { width: 1536, height: 900 })
    await dismissLaunchOverlay(page)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByTestId('settings-nav-scripture').click()
    for (const id of ['KJV', 'ASV']) {
      const fixture = test.info().outputPath(id + '.xml')
      const chapters = Array.from(
        { length: 6 },
        (_, i) =>
          '<CHAPTER cnumber="' +
          (i + 1) +
          '"><VERS vnumber="1">' +
          id +
          ' wording ' +
          (i + 1) +
          '</VERS></CHAPTER>'
      ).join('')
      await writeFile(
        fixture,
        '<?xml version="1.0" encoding="UTF-8"?><XMLBIBLE biblename="' +
          id +
          '"><INFORMATION><identifier>' +
          id +
          '</identifier></INFORMATION><BIBLEBOOK bnumber="49" bname="Ephesians">' +
          chapters +
          '</BIBLEBOOK></XMLBIBLE>'
      )
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
        dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
      }, fixture)
      await page
        .getByTestId('settings-hub-content')
        .getByRole('button', { name: 'Install Translation' })
        .click()
      await expect
        .poll(() =>
          page.evaluate(
            async (id) =>
              (await window.api.bible.getVersesByRange(id, 49, 6, 1, 1)).data?.[0]?.text,
            id
          )
        )
        .toBe(id + ' wording 6')
    }
    await page.keyboard.press('Escape')
    await page.evaluate(async () => {
      const result = await window.api.settings.update({
        primaryTranslationId: 'KJV',
        presentationMode: 'preview-live',
        voiceNavigationCuesEnabled: true,
        audioCaptureEnabled: true
      })
      if (!result.success) throw Error(result.error?.message)
    })
    await page.reload()
    const discard = page.getByRole('button', { name: 'Discard', exact: true })
    await discard
      .or(page.getByRole('heading', { name: 'Welcome to VersAI' }))
      .first()
      .waitFor()
    if (await discard.isVisible()) await discard.click()
    await dismissLaunchOverlay(page)
    await page.getByTestId('library-tab-scriptures').click()
    await page.getByLabel('Composed scripture reference').fill('Ephesians 6:1')
    await page.getByTestId('scripture-viewer').getByText('KJV wording 6').first().dblclick()
    const live = page.getByTestId('live-monitor-box')
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Cancel' })
      .click()
    await page.screenshot({ path: test.info().outputPath('before.png') })
    await expect(live).toContainText('KJV wording 6')
    await page.getByTitle('Chapter 2', { exact: true }).click()
    await page.getByTestId('scripture-viewer').getByText('KJV wording 2').first().click()
    const preview = page.getByTestId('preview-monitor-box')
    await expect(preview).toContainText('KJV wording 2')
    const commands = [
      ['chapter five', 'KJV wording 5'],
      ['next chapter', 'KJV wording 6'],
      ['go back to the previous scripture', 'KJV wording 5'],
      ['let’s have this in the ASV', 'ASV wording 5'],
      ['previous version', 'KJV wording 5']
    ]
    for (const [text, expected] of commands) {
      await app.evaluate(({ BrowserWindow }, text) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('index.html'))!
          .webContents.send('transcription:hypothesis', {
            kind: 'final',
            text,
            utteranceId: text,
            pass: 'pass1',
            isPass1Endpoint: true,
            wallTimeMs: Date.now()
          })
      }, text)
      await expect(live).toContainText(expected)
      await expect(preview).toContainText('KJV wording 2')
      // Simulate separate utterances beyond the 1200 ms duplicate-command guard.
      await page.waitForTimeout(1250)
    }
  } finally {
    await closeRehearsal(app)
  }
})
