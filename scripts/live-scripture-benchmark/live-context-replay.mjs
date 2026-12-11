/** Replay one continuous operator session, including authored partials. */
import { _electron } from '@playwright/test'
import electron from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import fixtures from './fixtures/live-context.v1.json' with { type: 'json' }

const [profile, output, appRoot = process.cwd()] = process.argv.slice(2)
if (!profile || !output || !fs.existsSync(path.join(profile, 'database.db')))
  throw Error('Supply a prepared disposable KJV profile and result JSON path')
const app = await _electron.launch({
  executablePath: electron,
  cwd: appRoot,
  args: [
    '.',
    '--user-data-dir=' + path.resolve(profile),
    '--ozone-platform=x11',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding'
  ],
  env: {
    ...process.env,
    WAYLAND_DISPLAY: '',
    VERSAI_BUNDLED_RETRIEVAL_DIR: path.resolve(appRoot, 'resources/models/retrieval')
  }
})
const results = { ipc: [], frames: [] }
try {
  await app.context().addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Transcript replay', 'NotAllowedError')
    }
  })
  let page
  for (let attempt = 0; attempt < 120 && !page; attempt++) {
    page = app.windows().find((p) => p.url().endsWith('/index.html'))
    if (!page) await new Promise((resolve) => setTimeout(resolve, 250))
  }
  if (!page) throw Error('Operator window failed to open')
  const collapse = page.getByTestId('dockview-tab-collapse-live-transcript')
  await collapse.waitFor({ state: 'attached' })
  if ((await collapse.getAttribute('aria-expanded')) === 'false')
    await collapse.click({ force: true })
  await page.getByTestId('live-transcript-body').waitFor({ state: 'visible' })
  await page.evaluate(() => window.api.transcription.stop())
  const installed = await page.evaluate(() => window.api.bible.getInstalled())
  results.model = (
    await page.evaluate(() => window.api.retrieval.getModelStatus())
  ).data?.activeModelId
  if (results.model !== 'balanced-bge-small-en' || !installed.data?.some((row) => row.id === 'KJV'))
    throw Error('Expected installed KJV and balanced BGE pack')
  for (const [round, rows] of [
    ['first-after-launch', [fixtures[0]]],
    [1, fixtures],
    [2, fixtures.toReversed()]
  ]) {
    for (const { id, query } of rows) {
      const result = await page.evaluate(async (query) => {
        const start = performance.now()
        const res = await window.api.retrieval.search(query, {
          surface: 'live',
          searchTranslationIds: ['KJV'],
          displayTranslationId: 'KJV',
          includeFusionDebug: true
        })
        if (!res.success) throw Error(res.error.message)
        const retrievalMs = performance.now() - start
        const hydrate = await window.api.bible.hydrateCanonicalRefs('KJV', res.data.candidates)
        if (!hydrate.success) throw Error(hydrate.error.message)
        return {
          retrievalMs,
          totalMs: performance.now() - start,
          outcome: res.data.partial.semanticOutcome,
          ranked: hydrate.data.map((row) => [row.canonicalVerseId, row.spanEndVerseId, row.sources])
        }
      }, query)
      results.ipc.push({ id, round, ...result })
    }
  }
  let previous = ''
  const negative = fixtures.find((row) => row.id === 'negative').query
  const events = [
    ...fixtures.map(({ id, query }) => [id, 'final', query]),
    ['negative', 'final', negative],
    ['short-partial', 'partial', 'Jesus wept'],
    ['short-final', 'final', 'Jesus wept'],
    ['negative', 'final', negative],
    ['reference-partial', 'partial', 'John chapter eleven verse thirty five'],
    ['reference-final', 'final', 'John 11:35']
  ]
  for (const [id, kind, text] of events) {
    await page.waitForTimeout(850)
    await page.evaluate(() => {
      window.contextFrames = []
      window.contextStart = performance.now()
      const observe = () => {
        const cards = [...document.querySelectorAll('[data-testid^="suggestion-card-"]')]
          .filter((el) => el.getClientRects().length)
          .map((el) => el.dataset.testid.slice('suggestion-card-'.length))
        const previous = window.contextFrames.at(-1)?.cards
        if (!previous || previous.join(',') !== cards.join(','))
          window.contextFrames.push({ ms: performance.now() - window.contextStart, cards })
        window.contextRaf = requestAnimationFrame(observe)
      }
      observe()
    })
    const committed = kind === 'partial' ? previous : [previous, text].filter(Boolean).join(' ')
    const at = await page.evaluate(() => performance.now() - window.contextStart)
    await app.evaluate(
      ({ BrowserWindow }, { previous, committed, tail }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().endsWith('/index.html'))
          .webContents.send('transcription:stabilized', {
            display: { committedText: committed, provisionalTail: tail },
            retrieval: { committedText: committed },
            revision:
              committed !== previous
                ? { previousCommitted: previous, committedText: committed }
                : null,
            policyId: 'streaming-direct'
          })
      },
      { previous, committed, tail: kind === 'partial' ? text : '' }
    )
    previous = committed
    await page.waitForTimeout(550)
    const frames = await page.evaluate(() => {
      cancelAnimationFrame(window.contextRaf)
      return window.contextFrames
    })
    results.frames.push({ id, kind, text, at, frames })
  }
  fs.writeFileSync(output, JSON.stringify(results, null, 2))
} finally {
  await app.close()
}
