/** Replay labeled text through the built desktop app with a disposable KJV profile. */
import { _electron } from '@playwright/test'
import electronExecutable from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import development from './fixtures/operator-queries.v1.json' with { type: 'json' }
import transfer from './fixtures/operator-transfer.v1.json' with { type: 'json' }
const cases = [...development, ...transfer]
const [profile, output, appRoot = process.cwd()] = process.argv.slice(2)
if (!profile || !output || !fs.existsSync(path.join(profile, 'database.db'))) {
  throw Error('Pass a disposable prepared KJV profile and output JSON path')
}

async function checkTypedUi(page, results) {
  // Smoke-test the actual operator input, submit, rendered verse, and abstention.
  const welcome = page.getByRole('dialog').filter({ hasText: 'Welcome to VersAI' })
  if (await welcome.isVisible()) {
    await welcome.getByRole('button', { name: 'Close', exact: true }).click()
    await welcome.waitFor({ state: 'hidden' })
  }
  const libraryCollapse = page.getByTestId('dockview-tab-collapse-library-browser')
  if ((await libraryCollapse.getAttribute('aria-expanded')) === 'false')
    await libraryCollapse.click({ force: true })
  const libraryTab = page.getByTestId('library-tab-scriptures')
  await libraryTab.focus()
  await libraryTab.press('Enter')
  await page
    .getByTestId('song-library-browser')
    .getByRole('button', { name: 'Search', exact: true })
    .first()
    .click({ timeout: 5000 })
  await page.getByRole('button', { name: 'Semantic', exact: true }).click({ force: true })
  const input = page.getByPlaceholder('Ask or quote', { exact: false })
  results.typedUi = []
  for (const query of [
    'John 3:16',
    'Thy word is a lamp unto my feet',
    'Could the ushers open the parking lot gate please'
  ]) {
    const expected = results.manual.find((row) => row.query === query).results[0]?.[0]
    await input.fill(query)
    const started = Date.now()
    await input.press('Enter')
    if (expected) {
      const label = results.manual.find((row) => row.query === query).firstLabel
      await page
        .getByTestId('song-library-browser')
        .getByText(label, { exact: true })
        .first()
        .waitFor({ state: 'visible', timeout: 5000 })
    } else {
      await page
        .getByText('No matches found for', { exact: false })
        .first()
        .waitFor({ state: 'visible', timeout: 5000 })
    }
    results.typedUi.push({ query, first: expected ?? null, ms: Date.now() - started })
  }
}

async function main() {
  const app = await _electron.launch({
    executablePath: electronExecutable,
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
      VERSAI_BUNDLED_RETRIEVAL_DIR: path.resolve('resources/models/retrieval')
    }
  })
  const results = { manual: [], live: [], memory: [] }
  try {
    await app.context().addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Transcript replay', 'NotAllowedError')
      }
    })
    let page
    for (let i = 0; i < 120 && !page; i++) {
      page = app.windows().find((win) => win.url().endsWith('/index.html'))
      if (!page) await new Promise((resolve) => setTimeout(resolve, 250))
    }
    if (!page) throw Error('Operator window did not open')
    await page.waitForFunction(() => window.api?.retrieval)
    await page.keyboard.press('Escape')
    const collapse = page.getByTestId('dockview-tab-collapse-live-transcript')
    await collapse.waitFor({ state: 'attached' })
    if ((await collapse.getAttribute('aria-expanded')) === 'false')
      await collapse.click({ force: true })
    await page.getByTestId('live-transcript-body').waitFor({ state: 'visible' })
    await page.evaluate(() => window.api.transcription.stop())
    if (process.argv.includes('--ui-only')) {
      const previous = JSON.parse(fs.readFileSync(output, 'utf8'))
      await checkTypedUi(page, previous)
      fs.writeFileSync(output, JSON.stringify(previous, null, 2))
      return
    }
    const installed = await page.evaluate(() => window.api.bible.getInstalled())
    if (!installed.success || !installed.data.some((bible) => bible.id === 'KJV'))
      throw Error('KJV missing in the replay profile')
    const status = await page.evaluate(() => window.api.retrieval.getModelStatus())
    results.model = status.data?.activeModelId
    if (results.model !== 'balanced-bge-small-en')
      throw Error('Expected the bundled balanced embedding model')
    const memory = () =>
      app.evaluate(({ app }) =>
        app.getAppMetrics().map((m) => ({
          type: m.type,
          name: m.name,
          peakWorkingSetKiB: m.memory.peakWorkingSetSize,
          workingSetKiB: m.memory.workingSetSize
        }))
      )
    results.memory.push(await memory())
    for (const item of cases) {
      const row = await page.evaluate(async ({ query }) => {
        const start = performance.now()
        const res = await window.api.retrieval.search(query, {
          searchTranslationIds: ['KJV'],
          displayTranslationId: 'KJV',
          surface: 'manual',
          includeFusionDebug: true
        })
        if (!res.success) throw Error(res.error.message)
        const hydrate = await window.api.bible.hydrateCanonicalRefs('KJV', res.data.candidates)
        if (!hydrate.success) throw Error(hydrate.error.message)
        return {
          ms: performance.now() - start,
          outcome: res.data.partial.semanticOutcome,
          firstLabel: hydrate.data[0]
            ? `${hydrate.data[0].bookName} ${hydrate.data[0].chapter}:${hydrate.data[0].verseStart}`
            : null,
          results: hydrate.data
            .slice(0, 5)
            .map((r) => [r.canonicalVerseId, r.spanEndVerseId, r.sources]),
          lexical: res.data.fusionDebug.lexicalHits.slice(0, 3).map((r) => r.canonicalVerseId),
          semantic: res.data.fusionDebug.semanticHits.slice(0, 3).map((r) => r.canonicalVerseId)
        }
      }, item)
      results.manual.push({ ...item, ...row })
    }
    if (
      !results.manual.some((row) => row.lexical.length) ||
      !results.manual.some((row) => row.semantic.length)
    ) {
      throw Error('Replay requires populated lexical and semantic indexes')
    }
    results.memory.push(await memory())
    // Start from an empty surface, and keep the same session through all prompts.
    // Negatives include both a cold start and an immediately preceding positive.
    let previousCommitted = ''
    const liveOrder = [
      development[14],
      ...development.slice(0, 14),
      ...development.slice(15),
      ...transfer
    ]
    for (const item of liveOrder) {
      await page.waitForTimeout(850)
      await page.evaluate(() => {
        window.__scriptureFrames = []
        window.__scriptureStart = performance.now()
        const capture = () => {
          const cards = [...document.querySelectorAll('[data-testid^="suggestion-card-"]')]
            .filter((el) => el.getClientRects().length > 0)
            .map((el) => el.dataset.testid.slice('suggestion-card-'.length))
          const previous = window.__scriptureFrames.at(-1)
          if (!previous || previous.cards.join(',') !== cards.join(',')) {
            window.__scriptureFrames.push({
              ms: performance.now() - window.__scriptureStart,
              cards
            })
          }
          window.__scriptureRaf = requestAnimationFrame(capture)
        }
        capture()
      })
      const publish = async (committed, provisional) => {
        const ms = await page.evaluate(() => performance.now() - window.__scriptureStart)
        await app.evaluate(
          ({ BrowserWindow }, { committed, provisional, previousCommitted }) => {
            const window = BrowserWindow.getAllWindows().find((w) =>
              w.webContents.getURL().endsWith('/index.html')
            )
            window.webContents.send('transcription:stabilized', {
              display: { committedText: committed, provisionalTail: provisional },
              retrieval: { committedText: committed },
              revision:
                committed !== previousCommitted
                  ? { previousCommitted, committedText: committed }
                  : null,
              policyId: 'streaming-direct'
            })
          },
          { committed, provisional, previousCommitted }
        )
        return ms
      }
      const partialMs = item.partial ? await publish(previousCommitted, item.partial) : null
      if (item.partial) await page.waitForTimeout(450)
      const committed = [previousCommitted, item.query].filter(Boolean).join(' ')
      const finalMs = await publish(committed, '')
      previousCommitted = committed
      await page.waitForTimeout(650)
      const frames = await page.evaluate(() => {
        cancelAnimationFrame(window.__scriptureRaf)
        return window.__scriptureFrames
      })
      results.live.push({ ...item, partialMs, finalMs, frames })
    }
    results.memory.push(await memory())
    results.inference = await page.evaluate(async () => {
      const status = await window.api.diagnostics.status()
      return (status.data?.checks ?? []).filter((check) => check.id.startsWith('local-inference-'))
    })
    fs.writeFileSync(output, JSON.stringify(results, null, 2))
    await checkTypedUi(page, results)
    fs.writeFileSync(output, JSON.stringify(results, null, 2))
  } finally {
    await app.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
