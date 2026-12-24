import { score } from './topical-score.mjs'
import { _electron } from '@playwright/test'
import electron from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import topical from './fixtures/operator-topical.v1.json' with { type: 'json' }
import ranking from './fixtures/operator-ranking.v1.json' with { type: 'json' }
const fixtures = process.argv[4] === 'ranking' ? ranking : topical

const [xml, output] = process.argv.slice(2)
if (!output || !fs.statSync(xml).isFile())
  throw Error('Supply KJV XML path and new output JSON path')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-topical-'))
process.once('exit', () => fs.rmSync(profile, { recursive: true, force: true }))
// Zero samples keep capture active and isolate injected transcripts from real microphone input.
const silence = Buffer.alloc(44 + 32000 * 30)
silence.write('RIFF')
silence.writeUInt32LE(silence.length - 8, 4)
silence.write('WAVEfmt ', 8)
for (const [offset, n] of [
  [16, 16],
  [20, 65537],
  [24, 16000],
  [28, 32000],
  [32, 1048578],
  [40, silence.length - 44]
])
  silence.writeUInt32LE(n, offset)
silence.write('data', 36)
const wav = path.join(profile, 'silence.wav')
fs.writeFileSync(wav, silence)
const app = await _electron.launch({
  executablePath: electron,
  args: [
    '--user-data-dir=' + profile,
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' + wav,
    path.resolve('out/main/index.js')
  ],
  env: { ...process.env, VERSAI_BUNDLED_RETRIEVAL_DIR: path.resolve('resources/models/retrieval') }
})
const results = { manual: [], live: [], frames: [] }
try {
  let page
  for (let i = 0; i < 100 && !page; i++) {
    page = app.windows().find((p) => p.url().includes('index.html'))
    if (!page) await new Promise((resolve) => setTimeout(resolve, 200))
  }
  if (!page) throw Error('Missing operator window')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((w) => w.isVisible())
      ?.setSize(1536, 900)
  )
  const welcome = async () => {
    const heading = page.getByRole('heading', { name: 'Welcome to VersAI' })
    await heading.waitFor({ timeout: 8000 }).catch(() => {})
    if (await heading.isVisible())
      await page
        .getByRole('dialog')
        .filter({ has: heading })
        .getByRole('button', { name: 'Close', exact: true })
        .click()
  }
  await welcome()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByTestId('settings-nav-scripture').click()
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    dialog.showMessageBox = async (opts) => ({
      response: opts.buttons?.[1] === 'Install translation' ? 1 : 0,
      checkboxChecked: false
    })
  }, path.resolve(xml))
  await page
    .getByTestId('settings-hub-content')
    .getByRole('button', { name: 'Install Translation' })
    .click()
  console.log('Installing KJV')
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(500)
    if (
      await page.evaluate(
        async () => (await window.api.bible.getVersesByRange('KJV', 50, 4, 6, 7)).data?.length === 2
      )
    )
      break
    if (i === 119) throw Error('Could not load Philippians')
  }
  await page.keyboard.press('Escape')
  const config = await page.evaluate(async () => {
    const settings = await window.api.settings.update({
      primaryTranslationId: 'KJV',
      audioCaptureEnabled: true,
      automationLevel: 'suggestions_only'
    })
    if (!settings.success) throw Error(settings.error.message)
    const result = await window.api.retrieval.activateModel('balanced-bge-small-en')
    if (!result.success) throw Error(result.error.message)
    return (await window.api.retrieval.getModelStatus()).data?.activeModelId
  })
  console.log('Model', config)
  if (config !== 'balanced-bge-small-en') throw Error('Incorrect model')
  results.model = config
  if (
    !(await page.evaluate(async () =>
      (await window.api.bible.getInstalled()).data?.some((b) => b.id === 'KJV')
    ))
  )
    throw Error('Missing KJV')
  await page.reload()
  const discard = page.getByRole('button', { name: 'Discard', exact: true })
  await discard
    .or(page.getByRole('heading', { name: 'Welcome to VersAI' }))
    .first()
    .waitFor({ timeout: 8000 })
    .catch(() => {})
  if (await discard.isVisible()) await discard.click()
  await welcome()
  console.log(
    'Status',
    await page.evaluate(async () => (await window.api.transcription.getStatus()).data)
  )
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(500)
    if (
      await page.evaluate(
        async () => (await window.api.transcription.getStatus()).data?.phase === 'running'
      )
    )
      break
    if (i === 59) throw Error('Capture not running')
  }
  console.log('Capture running')
  for (const surface of ['manual', 'live']) {
    for (const { query } of fixtures) {
      const row = await page.evaluate(
        async ({ surface, query }) => {
          const start = performance.now()
          const res = await window.api.retrieval.search(query, {
            surface,
            searchTranslationIds: ['KJV'],
            translationIds: ['KJV'],
            displayTranslationId: 'KJV',
            includeFusionDebug: true
          })
          if (!res.success) throw Error(res.error.message)
          const hydrated = await window.api.bible.hydrateCanonicalRefs('KJV', res.data.candidates)
          if (!hydrated.success) throw Error(hydrated.error.message)
          const { semanticHits, lexicalHits } = res.data.fusionDebug
          return {
            query,
            ms: performance.now() - start,
            outcome: res.data.partial.semanticOutcome,
            candidates: res.data.candidates,
            fused: res.data.fusionDebug.fused,
            labels: hydrated.data.map(
              (r) =>
                r.bookName +
                ' ' +
                r.chapter +
                ':' +
                r.verseStart +
                (r.verseEnd === r.verseStart
                  ? ''
                  : '–' +
                    (r.endChapter && r.endChapter !== r.chapter ? r.endChapter + ':' : '') +
                    r.verseEnd)
            ),
            ranked: hydrated.data.map((r) => [r.canonicalVerseId, r.spanEndVerseId, r.sources]),
            lexical: lexicalHits.sort((a, b) => a.rank - b.rank).map((r) => r.canonicalVerseId),
            semantic: semanticHits
              .sort((a, b) => a.rank - b.rank)
              .map((r) => [r.canonicalVerseId, r.semanticScore])
          }
        },
        { surface, query }
      )
      results[surface].push(row)
      console.log(
        surface,
        row.outcome,
        row.query,
        row.ranked.length,
        row.ranked[0]?.[0],
        row.semantic.length
      )
    }
  }
  let previous = ''
  for (const { query } of fixtures) {
    await page.evaluate(() => {
      window.framesSeen = []
      window.startMs = performance.now()
      const observe = () => {
        const cards = [...document.querySelectorAll('[data-card-state="current"]')]
          .filter((e) => e.getClientRects().length)
          .map((e) => [
            e.dataset.testid.slice('suggestion-card-'.length),
            e.querySelector('[data-reference]')?.textContent,
            e.dataset.groupId
          ])
        if (JSON.stringify(cards) !== JSON.stringify(window.framesSeen.at(-1)?.cards))
          window.framesSeen.push({ ms: performance.now() - window.startMs, cards })
        window.frameRequest = requestAnimationFrame(observe)
      }
      observe()
    })
    const committedText = [previous, query + '.'].filter(Boolean).join(' ')
    const at = await page.evaluate(() => performance.now() - window.startMs)
    await app.evaluate(
      ({ BrowserWindow }, { committedText }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('index.html'))
          .webContents.send('transcription:stabilized', {
            display: { committedText, provisionalTail: '' },
            retrieval: { committedText, precedingSpeechGapMs: 1800 },
            revision: null,
            policyId: 'local-agreement-2'
          })
      },
      { committedText }
    )
    previous = committedText
    await page.waitForTimeout(1800)
    const frames = await page.evaluate(() => {
      cancelAnimationFrame(window.frameRequest)
      return window.framesSeen
    })
    results.frames.push({ query, at, frames })
    console.log(query, JSON.stringify(frames.at(-1)))
  }
  await page.getByTestId('library-tab-scriptures').click({ timeout: 5000 })
  const browser = page.getByTestId('song-library-browser')
  await browser
    .getByRole('button', { name: 'Search', exact: true })
    .first()
    .click({ timeout: 5000 })
  await browser.getByRole('button', { name: 'Semantic', exact: true }).click({ timeout: 5000 })
  const input = browser.getByLabel('Ask or quote a passage')
  await input.fill(fixtures[0].query)
  const start = Date.now()
  await input.press('Enter')
  const labels = results.manual[0].labels.slice(0, 2)
  if (!labels.length) throw Error('Missing target results for typed smoke test')
  for (const label of labels)
    await browser.getByText(label, { exact: true }).first().waitFor({ timeout: 5000 })
  results.typedMs = Date.now() - start
  results.summary = score(results, fixtures)
  console.log(results.summary)
  fs.writeFileSync(output, JSON.stringify(results, null, 2), { flag: 'wx' })
} catch (error) {
  console.error(
    await app
      .windows()
      .find((p) => p.url().includes('index.html'))
      ?.locator('body')
      .innerText({ timeout: 1000 })
      .then((t) => t.slice(-700))
      .catch(() => '')
  )
  throw error
} finally {
  await app
    .evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) w.destroy()
    })
    .catch(() => {})
  await app.close()
}
