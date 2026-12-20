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
    await page.getByRole('button', { name: 'Suggestions', exact: true }).click()
    await expect(page.getByTestId('scripture-suggestions-panel')).toBeVisible()
    await start.click()
    await expect(page.getByTestId('titlebar-mic-active-indicator')).toBeVisible({ timeout: 20000 })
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
