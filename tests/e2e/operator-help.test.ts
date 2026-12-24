import { pathToFileURL } from 'node:url'
import { test, expect, type Locator } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  setMainWindowSize,
  waitForMainWindow
} from './helpers/launchElectron'

for (const width of [1440, 1024]) {
  test(`song preparation, live preview and layout recovery at ${width}px`, async () => {
    test.setTimeout(150000)
    const dir = await mkdtemp(join(tmpdir(), 'versai-e2e-help-'))
    const app = await launchVersai({ userDataDir: dir })
    try {
      const page = await waitForMainWindow(app)
      await dismissLaunchOverlay(page)
      // Emulate the renderer viewport even on window managers that constrain native windows.
      await setMainWindowSize(page, app, { width, height: 800 })
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width)
      const library = page.getByTestId('song-library-browser')
      const live = page.getByTestId('live-monitor-box')
      await expect(live).toBeVisible()
      await live.evaluate((node) => {
        const monitor = window as Window & { helpAuditMutations?: string[] }
        monitor.helpAuditMutations = []
        const collect = (): void => {
          const content = (node as HTMLElement).innerText
          if (monitor.helpAuditMutations?.at(-1) !== content)
            monitor.helpAuditMutations?.push(content)
        }
        collect()
        new MutationObserver(collect).observe(node, {
          childList: true,
          subtree: true,
          characterData: true
        })
      })
      const liveAtStart = await live.innerText()
      const measurements: Array<{
        task: string
        firstClick: string
        clicks: number
        elapsedMs: number
      }> = []
      let clicks = 0
      let firstClick = ''
      let started = performance.now()
      const click = async (control: Locator, name: string): Promise<void> => {
        if (!clicks) firstClick = name
        await control.click()
        clicks++
      }
      const record = async (task: string): Promise<void> => {
        expect(await live.innerText()).toBe(liveAtStart)
        expect(
          await page.evaluate(
            () => (window as Window & { helpAuditMutations?: string[] }).helpAuditMutations
          )
        ).toEqual([liveAtStart])
        measurements.push({
          task,
          firstClick,
          clicks,
          elapsedMs: Math.round(performance.now() - started)
        })
        clicks = 0
        started = performance.now()
      }
      const guide = async (query: string, action: string): Promise<void> => {
        await click(page.getByRole('button', { name: 'Help', exact: true }), 'Help')
        await click(page.getByRole('menuitem', { name: 'Operator help' }), 'Operator help')
        const dialog = page.getByRole('dialog', { name: 'Operator help' })
        await dialog.getByLabel('What are you trying to do?').fill(query)
        await click(dialog.getByRole('button', { name: 'Search', exact: true }), 'Search')
        await click(dialog.getByRole('button', { name: action }), action)
      }
      await click(page.getByRole('button', { name: 'File', exact: true }), 'File')
      await expect(page.getByRole('menuitem', { name: 'New Song' })).toBeVisible()
      await expect(page.getByRole('menuitem', { name: 'Import Song' })).toBeVisible()
      await page.keyboard.press('Escape')
      clicks = 0
      started = performance.now()
      await guide('create a song', 'Show New Song')
      const create = library.getByRole('button', { name: 'New Song', exact: true })
      await expect(create).toBeFocused()
      await click(create, 'New Song')
      await page.getByLabel('Title *', { exact: true }).fill('Manual walkthrough')
      await page.getByLabel('Bulk lyrics paste field').fill('Peace in this house')
      await click(page.getByRole('button', { name: 'Apply lyrics', exact: true }), 'Apply lyrics')
      await click(page.getByRole('button', { name: 'Save Song', exact: true }), 'Save Song')
      await expect(
        page.getByText('Created song "Manual walkthrough"', { exact: true })
      ).toBeVisible()
      await record('Create and save from help')

      const file = join(dir, 'manual-import.txt')
      await writeFile(file, 'Title: Walkthrough import\n\nPeace in this house\n')
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
      }, file)
      await guide('import a song file', 'Show Import Song')
      const importButton = library.getByRole('button', { name: 'Import Song', exact: true })
      await expect(importButton).toBeFocused()
      await click(importButton, 'Import Song')
      await expect(
        page.getByText('Imported song "Walkthrough import".', { exact: true })
      ).toBeVisible()
      await record('Import from help (file picker supplies fixture)')

      await click(library.getByText('Walkthrough import', { exact: true }).first(), 'Song title')
      await expect(page.getByTestId('preview-monitor-box')).toContainText('Peace in this house')
      await record('Preview an existing song')
      await click(library.getByRole('button', { name: 'Add to Agenda' }), 'Add to Agenda')
      await expect(page.getByTestId('workspace-panel-service-flow')).toContainText(
        'Walkthrough import'
      )
      await record('Add selection to Agenda')

      await click(page.getByRole('button', { name: 'Hide Library', exact: true }), 'Hide Library')
      await expect(library).toHaveCount(0)
      clicks = 0
      started = performance.now()
      await guide('hidden Library panel', 'Open Songs')
      await expect(library.getByRole('button', { name: 'New Song' })).toBeVisible()
      await record('Recover hidden Library')
      // End on an intentional live transition after every preparation check has passed.
      await click(page.getByRole('button', { name: 'Go Live', exact: true }).first(), 'Go Live')
      await expect(live).toContainText('Peace in this house')
      measurements.push({
        task: 'Take the preview live',
        firstClick,
        clicks,
        elapsedMs: Math.round(performance.now() - started)
      })
      await test.info().attach('scripted-walkthrough', {
        body: JSON.stringify(measurements, null, 2),
        contentType: 'application/json'
      })
      console.log(width, JSON.stringify(measurements))
    } finally {
      await closeRehearsal(app)
      await rm(dir, { recursive: true, force: true })
    }
  })
}

test('dictates a local microphone fixture into an editable question', async () => {
  test.setTimeout(60000)
  const dir = await mkdtemp(join(tmpdir(), 'versai-e2e-dictation-'))
  const microphoneFixture = join(
    __dirname,
    '../../scripts/transcribe-spike/fixtures/speech/clip-order/concord.wav'
  )
  const app = await launchVersai({ userDataDir: dir, microphoneFixture })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Operator help' }).click()
    const dialog = page.getByRole('dialog', { name: 'Operator help' })
    await dialog.getByRole('button', { name: 'Dictate question' }).click()
    const input = dialog.getByRole('textbox')
    await expect(input).toHaveValue(/\w+\s+\w+/, { timeout: 42000 })
    await expect(dialog.getByText('Search results')).toHaveCount(0)
    await input.fill('import a song')
    await dialog.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(dialog.getByRole('button', { name: 'Show Import Song' })).toBeVisible()
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})

test('standalone manual opens from disk and searches without a network connection', async ({
  browser
}) => {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(join(__dirname, '../../docs/operator-manual/index.html')).href)
  await page.getByLabel('Search workflows').fill('chordpro')
  await expect(page.getByRole('heading', { name: 'Import a song file' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Create a song' })).toBeHidden()
  await page.getByLabel('Search workflows').fill('absentterm')
  await expect(page.getByRole('status')).toContainText('No matching workflows')
})

test('starts and stops the shared input from Transcript without opening Settings', async () => {
  test.setTimeout(75000)
  const microphoneFixture = join(
    __dirname,
    '../../scripts/transcribe-spike/fixtures/speech/clip-order/concord.wav'
  )
  const app = await launchVersai({ microphoneFixture })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await page.getByRole('button', { name: 'Show Live', exact: true }).click()
    const panel = page.getByTestId('live-transcript-panel')
    const start = page.getByRole('button', { name: 'Start transcription' })
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await page.getByRole('button', { name: 'Suggestions', exact: true }).click()
    await expect(page.getByTestId('scripture-suggestions-panel')).toBeVisible()
    await start.click()
    await expect(page.getByTestId('titlebar-mic-active-indicator')).toBeVisible({ timeout: 20000 })
    const live = page.getByTestId('live-monitor-box')
    const original = await live.innerText()
    const detached = page.getByTestId('scripture-suggestions-panel')
    await expect(detached).toBeInViewport({ ratio: 1 })
    const bounds = await detached.boundingBox()
    if (!bounds) throw new Error('Missing suggestions panel')
    const sash = await page.locator('.dv-sash').evaluateAll(
      (els, box) =>
        els
          .map((el) => el.getBoundingClientRect())
          .filter(
            (r) =>
              r.width > r.height && r.x <= box.x + box.width / 2 && r.right >= box.x + box.width / 2
          )
          .map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))
          .filter(({ x, y }) => document.elementFromPoint(x, y)?.closest('.dv-sash'))
          .sort((a, b) => Math.abs(a.y - box.y + 30) - Math.abs(b.y - box.y + 30))[0],
      bounds
    )
    if (!sash) throw new Error('Missing resize handle above suggestions')
    await page.mouse.move(sash.x, sash.y)
    await page.mouse.down()
    await page.mouse.move(sash.x, sash.y + 200, { steps: 10 })
    await page.mouse.up()
    await expect.poll(() => detached.evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(186)
    // A legacy speaker event must resolve to one canonical card on the operator screen.
    const host = await app.browserWindow(page)
    const suggestionCard = (verse: number): Locator =>
      page.getByTestId(`suggestion-card-JHN.3.${verse}`)
    const suggest = async (verse: number): Promise<void> => {
      await host.evaluate((win, n) => {
        win.webContents.send('speakerMemory:suggestion', {
          canonicalVerseId: `JHN:3:${n}`,
          spanEndVerseId: `JHN:3:${n}`,
          referenceLabel: `John 3:${n}`,
          speakerLabel: 'Rehearsal speaker',
          priorServiceCount: 3,
          similarity: 0.92
        })
      }, verse)
    }
    // Exercise real history actions without taking a passage live.
    for (let n = 7; n < 16; n++) {
      await suggest(n)
      const row = suggestionCard(n)
      await row
        .getByRole('button', { name: `Pin John 3:${n}`, exact: true })
        .click({ timeout: 5000 })
      await row.getByRole('button', { name: `Unpin John 3:${n}`, exact: true }).click()
      await row.getByTestId(`suggestion-dismiss-JHN.3.${n}`).click()
      await expect(row).toHaveCount(0)
    }
    await suggest(16)
    const active = suggestionCard(16)
    await active.getByRole('button', { name: 'Pin John 3:16' }).click({ timeout: 8000 })
    await page.getByRole('button', { name: 'Recent (10)' }).click()
    const recent = page.getByTestId('recent-passages')
    await expect(recent).toBeInViewport({ ratio: 1 })
    await expect(recent.getByRole('button', { name: /^John 3:/ })).toHaveCount(10)
    expect(await recent.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    await expect(active.getByText('John 3:16', { exact: true })).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: test.info().outputPath('overflow.png') })
    expect(await recent.evaluate((el) => el.clientHeight)).toBeLessThan(42)
    await recent.getByRole('button', { name: 'Shown' }).press('Enter')
    await expect(recent).toContainText('No passages shown yet')
    await expect(live).toHaveText(original)
    await page.screenshot({ path: test.info().outputPath('recent.png') })
    await page.getByRole('button', { name: 'Hide Scripture suggestions', exact: true }).click()
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await page.getByRole('button', { name: 'Recent (10)' }).click()
    await expect(recent).toBeInViewport({ ratio: 1 })
    const label = active.getByText('John 3:16', { exact: true })
    await expect(label).toBeInViewport({ ratio: 1 })
    expect(
      await label.evaluate((node) => node.clientWidth >= node.scrollWidth && node.clientWidth > 40)
    ).toBe(true)
    await expect(
      page.locator('[data-panel-id="live-transcript"] .dv-default-tab-content')
    ).toBeInViewport()
    await page.screenshot({ path: test.info().outputPath('inline.png') })
    await suggest(17)
    const first = suggestionCard(17)
    await expect(first).toBeVisible()
    const strip = panel.locator('[data-kbd-scope="suggestion-strip"]')
    await strip.focus()
    await page.keyboard.press('ArrowDown')
    await expect(active).toBeFocused()
    await expect(label).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: test.info().outputPath('keyboard.png') })
    await page.keyboard.press('ArrowUp')
    await expect(first).toBeFocused()
    await expect(first.getByText('John 3:17', { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(live).toHaveText(original)
    const mic = page.getByTestId('titlebar-mic-active-indicator')
    await mic.click()
    await expect(panel).not.toBeInViewport()
    await expect(mic).toBeVisible()
    await mic.click()
    await expect(panel).toBeInViewport()
    await expect(page.getByTestId('titlebar-mic-active-indicator')).toBeVisible()
    await page.getByRole('button', { name: 'Stop transcription' }).click({ timeout: 10000 })
    await expect(start).toBeVisible()
    await expect(page.getByText('Off', { exact: true }).first()).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})

for (const width of [1024, 1440]) {
  test(`keeps two full transcript lines when detaching suggestions at ${width}px`, async () => {
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await dismissLaunchOverlay(page)
      await setMainWindowSize(page, app, { width, height: 800 })
      await page.getByRole('button', { name: 'Show Live', exact: true }).click()
      const panel = page.getByTestId('live-transcript-panel')
      const ticker = panel.getByTestId('live-transcript-body')
      await expect(ticker).toBeInViewport()
      const before = await panel.evaluate((node) => node.clientHeight)
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.isVisible())!
          .webContents.send('transcription:stabilized', {
            display: {
              committedText: 'Blessed are the poor in spirit.',
              provisionalTail: 'for theirs is the kingdom'
            },
            retrieval: { committedText: 'Blessed are the poor in spirit.' },
            revision: null,
            policyId: 'local-agreement-2'
          })
      })
      await expect(ticker.getByTestId('live-transcript-provisional')).toBeVisible()
      const checkLines = async (): Promise<void> => {
        const boxes = await ticker.evaluate((node) => {
          const rect = node.getBoundingClientRect()
          return [...node.querySelectorAll('p')].map((p) => {
            const r = p.getBoundingClientRect()
            return [
              r.height,
              r.top >= rect.top && r.bottom <= rect.bottom,
              getComputedStyle(node).overflowY
            ]
          })
        })
        expect(boxes).toEqual([
          [20, true, 'hidden'],
          [20, true, 'hidden']
        ])
      }
      await checkLines()
      await page.getByRole('button', { name: 'Suggestions', exact: true }).click()
      await expect(page.getByTestId('scripture-suggestions-panel')).toBeVisible()
      await page.screenshot({ path: test.info().outputPath('detached.png') })
      await expect.poll(() => panel.evaluate((node) => node.clientHeight)).toBeLessThanOrEqual(60)
      await expect(ticker).toBeInViewport({ ratio: 1 })
      await checkLines()
      await page.locator('[data-panel-id="media-browser"] .dv-default-tab').first().click()
      await expect(ticker).toBeHidden()
      await page.locator('[data-panel-id="live-transcript"] .dv-default-tab').first().click()
      await expect(ticker).toBeInViewport({ ratio: 1 })
      await expect.poll(() => panel.evaluate((node) => node.clientHeight)).toBeLessThanOrEqual(60)
      const collapse = page.getByTestId('dockview-tab-collapse-live-transcript')
      await collapse.click()
      await expect(ticker).toBeHidden()
      await collapse.click()
      await expect(ticker).toBeInViewport({ ratio: 1 })
      await expect.poll(() => panel.evaluate((node) => node.clientHeight)).toBeLessThanOrEqual(60)
      await page.getByRole('button', { name: 'Hide Scripture suggestions', exact: true }).click()
      await expect
        .poll(() => panel.evaluate((node) => node.clientHeight))
        .toBeGreaterThanOrEqual(before - 2)
    } finally {
      await closeRehearsal(app)
    }
  })
}

for (const size of [
  { width: 1024, height: 768 },
  { width: 1440, height: 800 }
]) {
  test(`rail and help stay keyboard accessible at ${size.width}x${size.height}`, async () => {
    test.setTimeout(120000)
    const app = await launchVersai()
    try {
      const page = await waitForMainWindow(app)
      await dismissLaunchOverlay(page)
      await setMainWindowSize(page, app, size)
      const live = page.getByTestId('live-monitor-box')
      const original = await live.innerText()
      const rail = page.getByRole('navigation', { name: 'Workspace shortcuts' })
      const buttons = rail.getByRole('button')
      await expect(buttons).toHaveCount(9)
      for (const [density, gap] of [
        ['compact', 6],
        ['comfortable', 8],
        ['spacious', 10]
      ] as const) {
        for (const labels of ['auto', 'show', 'icons']) {
          await page.evaluate((values) => Object.assign(document.documentElement.dataset, values), {
            labels,
            density,
            textSize: 'large',
            motion: 'reduced'
          })
          const show = labels === 'show' || (labels === 'auto' && size.width > 1150)
          await expect(buttons.first()).toHaveCSS('font-size', show ? '10px' : '0px')
          const gaps = await buttons.evaluateAll((nodes) =>
            nodes
              .slice(1, 8)
              .map(
                (n, i) => n.getBoundingClientRect().top - nodes[i].getBoundingClientRect().bottom
              )
          )
          expect(gaps).toEqual(Array(7).fill(gap))
          await buttons.first().focus()
          for (let i = 1; i < 9; i++) {
            await page.keyboard.press('Tab')
            await expect(buttons.nth(i)).toBeFocused()
            await expect(buttons.nth(i)).toBeInViewport({ ratio: 0.99 })
          }
        }
      }
      await page.keyboard.press('Enter')
      const region = page.getByRole('region', { name: 'Workflow instructions' })
      const topics = region.locator('button[aria-expanded]')
      const last = topics.last()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(region).toBeFocused()
      const count = await topics.count()
      for (let i = 0; i < count; i++) await page.keyboard.press('Tab')
      await expect(last).toBeFocused()
      await page.keyboard.press('Space')
      await expect(last).toHaveAttribute('aria-expanded', 'true')
      await expect(region.locator('ol')).toHaveCSS('row-gap', '10px')
      for (let i = 0; i < count; i++) await page.keyboard.press('Shift+Tab')
      await expect(region).toBeFocused()
      await page.keyboard.press('End')
      await expect(region.locator('li').last()).toBeInViewport({ ratio: 0.99 })
      await page.screenshot({ path: test.info().outputPath('help-end.png') })
      await page.keyboard.press('Escape')
      await expect(region).toHaveCount(0)
      await expect(live).toHaveText(original)
    } finally {
      await closeRehearsal(app)
    }
  })
}
