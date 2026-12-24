import { ephesians, readingThrough } from '../fixtures/ephesians'
import { test, expect } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  launchVersai,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay,
  setMainWindowSize
} from './helpers/launchElectron'

for (const mode of ['off', 'pre-stage', 'auto-advance', 'direct-live', 'preview-live'] as const) {
  const promotion = mode === 'direct-live' || mode === 'preview-live'
  test(
    promotion
      ? 'suggestion promotion and Agenda selection ' + mode
      : mode === 'off'
        ? 'spoken navigation updates live scripture without taking the queued preview'
        : 'Ephesians 6 follow-along ' + mode,
    async () => {
      test.setTimeout(90000)
      // Keep the fake device active without a second transcript interrupting
      // the replay while the chapter citation waits for a verse.
      const microphoneFixture = test.info().outputPath('quiet.wav')
      const wav = await readFile(
        join(__dirname, '../../scripts/transcribe-spike/fixtures/speech/clip-order/concord.wav')
      )
      const data = wav.indexOf('data')
      if (data < 0) throw Error('Missing PCM data')
      wav.fill(0, data + 8)
      await writeFile(microphoneFixture, wav)
      const app = await launchVersai({ microphoneFixture })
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
              '</VERS>' +
              (i === 5
                ? Array.from(
                    { length: 13 },
                    (_, j) =>
                      '<VERS vnumber="' +
                      (j + 2) +
                      '">' +
                      (id === 'ASV' && promotion
                        ? 'Alternate wording ' + (j + 2)
                        : (ephesians[j - 8] ?? 'Verse ' + (j + 2))) +
                      '</VERS>'
                  ).join('')
                : '') +
              '</CHAPTER>'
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
        await page.evaluate(
          async ({ mode, promotion }) => {
            const result = await window.api.settings.update({
              primaryTranslationId: 'KJV',
              scriptureBrowseMode: mode === 'direct-live' ? 'continuous' : 'chapter',
              presentationMode: promotion ? mode : 'preview-live',
              voiceNavigationCuesEnabled: mode === 'off',
              scriptureFollowAlongMode: promotion ? 'off' : mode,
              audioCaptureEnabled: true
            })
            if (!result.success) throw Error(result.error?.message)
          },
          { mode, promotion }
        )
        await page.reload()
        const discard = page.getByRole('button', { name: 'Discard', exact: true })
        await discard
          .or(page.getByRole('heading', { name: 'Welcome to VersAI' }))
          .first()
          .waitFor()
        if (await discard.isVisible()) await discard.click()
        await dismissLaunchOverlay(page)
        await page.getByTestId('library-tab-scriptures').click()
        const replayReading = async (text: string): Promise<void> => {
          // The fake microphone also runs a real host, whose startup emits
          // an empty snapshot. Finish startup before injecting a separate replay.
          await expect
            .poll(
              async () =>
                page.evaluate(async () => (await window.api.transcription.getStatus()).data?.phase),
              { timeout: 20000 }
            )
            .toMatch(/^(ready|running|error)$/)
          await page.waitForTimeout(1200)
          await app.evaluate(({ BrowserWindow }, committedText) => {
            BrowserWindow.getAllWindows()
              .find((w) => w.webContents.getURL().includes('index.html'))!
              .webContents.send('transcription:stabilized', {
                display: { committedText, provisionalTail: '' },
                retrieval: { committedText },
                revision: null,
                policyId: 'local-agreement-2'
              })
          }, text)
        }
        if (promotion) {
          const viewer = page.getByTestId('scripture-viewer')
          const input = page.getByLabel('Composed scripture reference')
          await input.fill('Ephesians 2:1')
          await expect(viewer).toContainText('KJV wording 2')
          await page.getByRole('button', { name: 'Show Live', exact: true }).click()
          await page.getByRole('button', { name: 'Suggestions', exact: true }).click()
          const live = page.getByTestId('live-monitor-box')
          const before = await live.innerText()
          const range = mode === 'preview-live'
          const label = range ? 'Ephesians 6:13-14' : 'Ephesians 6:13'
          await app.evaluate(
            ({ BrowserWindow }, { range, label }) => {
              BrowserWindow.getAllWindows()
                .find((w) => w.isVisible())!
                .webContents.send('speakerMemory:suggestion', {
                  canonicalVerseId: 'EPH.6.13',
                  spanEndVerseId: range ? 'EPH.6.14' : 'EPH.6.13',
                  referenceLabel: label,
                  speakerLabel: 'Fixture',
                  priorServiceCount: 3,
                  similarity: 0.92
                })
            },
            { range, label }
          )
          const card = page.getByTestId('suggestion-card-EPH.6.13')
          await card.hover({ timeout: 10000 })
          await card.getByTestId('suggestion-add-agenda-EPH.6.13').click()
          const row = page.locator('span[title^="Ephesians 6:13"][title*="Double-click"]')
          await expect(row).toBeVisible()
          await expect(input).toHaveValue('Ephesians 2:1')
          await expect(live).toHaveText(before)
          await page.getByRole('tab', { name: 'Songs', exact: true }).click()
          if (range) {
            await page.getByTestId('library-tab-scriptures').click()
            await input.fill('Ephesians 6:14')
            await expect(page.getByTestId('preview-monitor-box')).toContainText('Stand therefore')
          }
          await card.getByText(label, { exact: true }).click()
          if (mode === 'direct-live') {
            await page
              .getByRole('dialog', { name: 'Start service?' })
              .getByRole('button', { name: 'Cancel' })
              .click({ timeout: 8000 })
            await expect(live).toContainText('Wherefore take unto')
          } else await expect(live).toHaveText(before)
          await expect(
            viewer.locator('[aria-pressed=true]').filter({ hasText: 'Wherefore take unto' })
          ).toBeInViewport()
          await expect(input).toHaveValue(label)
          if (mode === 'preview-live')
            await expect(page.getByTestId('preview-monitor-box')).toContainText(
              'Wherefore take unto'
            )
          await input.fill('Ephesians 3:1')
          await expect(viewer).toContainText('KJV wording 3')
          await row.first().click()
          await expect(input).toHaveValue(label)
          await expect(
            viewer.locator('[aria-pressed=true]').filter({ hasText: 'Wherefore take unto' })
          ).toBeInViewport()
          await page.screenshot({ path: test.info().outputPath('agenda.png') })
          await viewer.getByText('Stand therefore', { exact: false }).first().click()
          await expect(
            mode === 'direct-live' ? live : page.getByTestId('preview-monitor-box')
          ).toContainText('Stand therefore')
          if (mode === 'direct-live')
            await page
              .getByRole('dialog', { name: 'Start service?' })
              .getByRole('button', { name: 'Cancel' })
              .click({ timeout: 8000 })
          if (mode === 'direct-live') {
            await page.getByTestId('scripture-lookup-books').getByTitle('Ephesians').click()
            await expect(viewer).toContainText('No scripture selected')
          }
          await row.first().click()
          await expect(
            viewer.locator('[aria-pressed=true]').filter({ hasText: 'Wherefore take unto' })
          ).toBeInViewport()
          const priorLive = await live.innerText()
          await replayReading('Please turn with me to Ephesians chapter six.')
          const chapter = page.getByTestId('suggestion-card-EPH.6.1')
          await expect(chapter).toHaveAccessibleName(/Open chapter and preview/, { timeout: 12000 })
          await page.screenshot({ path: test.info().outputPath('before-chapter.png') })
          await chapter.getByText('Chapter preview', { exact: false }).click()
          await expect(input).toHaveValue('Ephesians 6:1')
          await expect(
            viewer.locator('[aria-pressed=true]').filter({ hasText: 'KJV wording 6' })
          ).toBeInViewport()
          await expect(viewer).toContainText('Verse 2')
          if (mode === 'preview-live')
            await expect(page.getByTestId('preview-monitor-box')).toContainText('KJV wording 6')
          await expect(live).toHaveText(priorLive, { useInnerText: true })
          await expect(page.getByRole('dialog', { name: 'Start service?' })).toHaveCount(0)
          await page.screenshot({ path: test.info().outputPath('chapter.png') })
          await row.first().click()
          await expect(input).toHaveValue(label)
          if (mode === 'preview-live') {
            const preview = page.getByTestId('preview-monitor-box')
            await page.getByRole('tab', { name: 'Songs', exact: true }).click()
            await page.getByTitle('Click to preview, Double click to add to Agenda').first().click()
            await expect(preview).not.toContainText('Wherefore take unto')
            await page.getByTestId('library-tab-scriptures').click()
            await expect(preview).toContainText('Wherefore take unto')
            await expect(live).toHaveText(before)
            await row.first().click()
            await viewer.getByRole('button', { name: 'ASV', exact: true }).click()
            await expect(viewer).toContainText('Alternate wording 13')
            await expect(page.getByTestId('preview-monitor-box')).toContainText(
              'Alternate wording 13'
            )
            await expect(live).toHaveText(before)
            await viewer.getByRole('button', { name: 'Add to Agenda' }).click()
            await expect(viewer).toContainText('Alternate wording 13')
            await expect(live).toHaveText(before)
          }
          return
        }
        if (mode !== 'off') {
          await page.getByLabel('Composed scripture reference').fill('Ephesians 6:13')
          await page
            .getByTestId('scripture-viewer')
            .getByText('Wherefore take unto', { exact: false })
            .first()
            .dblclick()
          await page
            .getByRole('dialog', { name: 'Start service?' })
            .getByRole('button', { name: 'Cancel' })
            .click()
          const live = page.getByTestId('live-monitor-box')
          await expect(live).toContainText('Wherefore')
          await replayReading(readingThrough(3))
          await expect(
            mode === 'pre-stage' ? page.getByTestId('preview-monitor-box') : live
          ).toContainText('Stand therefore')
          if (mode === 'pre-stage') await expect(live).toContainText('Wherefore')
          return
        }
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
    }
  )
}
