import { test, expect } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { VersaiSongsApi } from '../../src/shared/ipc/versaiApi'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('reviewing a mixed songbook batch can be cancelled and retried without touching Live', async () => {
  test.setTimeout(90000)
  const dir = await mkdtemp(join(tmpdir(), 'versai-import-'))
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const live = page.getByTestId('live-monitor-box')
    await expect(live).toBeVisible()
    const original = await live.innerText()
    const book = join(dir, 'Songs.json')
    const broken = join(dir, 'Broken.json')
    await writeFile(
      book,
      JSON.stringify([
        { title: 'Fixture Dawn', lyrics: 'Early light' },
        { title: 'Fixture Dusk', lyrics: 'Late light' }
      ])
    )
    await writeFile(broken, '{oops')
    await app.evaluate(
      ({ dialog }, filePaths) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
      },
      [book, broken]
    )
    const imported = (): Promise<string[]> =>
      page.evaluate(async () => {
        const result = await (
          window as unknown as { api: { songs: VersaiSongsApi } }
        ).api.songs.getAll()
        if (!result.success || !result.data) throw new Error('Cannot read songs')
        return result.data
          .map((song) => song.title)
          .filter((title) => title.startsWith('Fixture '))
          .sort()
      })
    const open = page
      .getByTestId('song-library-browser')
      .getByRole('button', { name: 'Import Song', exact: true })
    const review = page.getByRole('dialog', { name: 'Review import' })
    await open.click()
    await expect(review).toContainText('Broken.json')
    await expect(review).toContainText('Fixture Dawn')
    await review.getByRole('button', { name: 'Cancel' }).click()
    await expect(review).toBeHidden()
    expect(await imported()).toEqual([])
    await open.click()
    await review.getByRole('button', { name: 'Import 2 songs' }).click()
    await expect.poll(imported).toEqual(['Fixture Dawn', 'Fixture Dusk'])
    await expect(review).toBeHidden()
    expect(await live.innerText()).toBe(original)
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})

test('imports an actual PDF as a slide deck through Media', async () => {
  test.setTimeout(60000)
  const dir = await mkdtemp(join(tmpdir(), 'versai-e2e-pdf-'))
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const file = join(dir, 'Fixture bulletin.pdf')
    const bytes = await app.evaluate(async ({ BrowserWindow }) => {
      const fixture = new BrowserWindow({ show: false })
      try {
        await fixture.loadURL('data:text/html,<h1>Sunday bulletin</h1>')
        const pdf = await fixture.webContents.printToPDF({})
        return Array.from(pdf)
      } finally {
        fixture.destroy()
      }
    })
    await writeFile(file, Uint8Array.from(bytes))
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
    }, file)
    await page.getByRole('button', { name: 'Show Media', exact: true }).click()
    await page.getByRole('button', { name: 'Slides' }).click()
    await page.getByRole('button', { name: 'Import PDF' }).click()
    await expect(page.getByText('Fixture bulletin', { exact: true })).toBeVisible({
      timeout: 15000
    })
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})
