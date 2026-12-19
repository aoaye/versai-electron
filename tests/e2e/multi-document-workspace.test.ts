import { test, expect, type Locator } from '@playwright/test'
import { mkdtemp, rm, stat } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('opens multiple song document sessions without cross-contamination', async () => {
  test.setTimeout(90_000)

  const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-multidoc-'))
  const app = await launchVersai({ userDataDir })
  const stamp = Date.now()
  const songA = `VRS-202 Song A ${stamp}`
  const songB = `VRS-202 Song B ${stamp}`

  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)

    for (const [id, title, lyrics] of [
      [`e2e-doc-a-${stamp}`, songA, '[Verse 1]\nAlpha line'],
      [`e2e-doc-b-${stamp}`, songB, '[Verse 1]\nBeta line']
    ] as const) {
      const created = await page.evaluate(
        async ({ songId, songTitle, songLyrics }) => {
          const now = new Date()
          return window.api.songs.create({
            id: songId,
            title: songTitle,
            artist: 'E2E',
            composer: null,
            lyrics: songLyrics,
            verseArrangement: null,
            isFavorite: false,
            createdAt: now,
            updatedAt: now
          })
        },
        { songId: id, songTitle: title, songLyrics: lyrics }
      )
      expect(created.success).toBe(true)
    }

    const library = page.getByTestId('song-library-browser')
    const query = library.getByRole('textbox', { name: 'Search songs' })
    const tabs = page.locator('.versai-dockview-tab[data-panel-id^="doc-"]')
    const editorFor = async (title: string): Promise<Locator> => {
      const tab = tabs.filter({ hasText: title })
      await expect(tab).toHaveCount(1)
      const id = (await tab.getAttribute('data-panel-id'))!.slice('doc-'.length)
      return page.locator(`[data-document-session="${id}"]`)
    }
    for (const title of [songA, songB]) {
      await query.fill(title)
      const row = library
        .getByTitle('Click to preview, Double click to add to Agenda')
        .filter({ hasText: title })
      await expect(row).toBeVisible({ timeout: 15_000 })
      await row.hover()
      await row.getByRole('button', { name: 'Edit song' }).click()
      await expect((await editorFor(title)).getByLabel('Title *', { exact: true })).toHaveValue(
        title
      )
    }

    await expect(tabs).toHaveCount(2)
    for (const title of [songA, songB]) {
      await tabs.filter({ hasText: title }).getByText(title, { exact: true }).click()
      const editor = await editorFor(title)
      const field = editor.getByLabel('Title *', { exact: true })
      await expect(field).toHaveValue(title)
      await editor.getByText('Title *', { exact: true }).click()
      await expect(field).toBeFocused()
    }

    // Saving directly from the paste field must persist only the active document.
    const active = await editorFor(songB)
    await active.getByLabel('Bulk lyrics paste field').fill('[verse]\nRevised second song')
    await active.getByRole('button', { name: 'Save Song' }).click()
    const readLyrics = (id: string): Promise<string | null | undefined> =>
      page.evaluate(async (id) => (await window.api.songs.getById(id)).data?.lyrics, id)
    await expect.poll(() => readLyrics('e2e-doc-b-' + stamp)).toContain('Revised second song')
    const originalA = await readLyrics('e2e-doc-a-' + stamp)
    expect(originalA).toContain('Alpha line')

    // Previewing another song must not let Save commit a hidden draft.
    await tabs.filter({ hasText: songA }).click()
    const editorA = await editorFor(songA)
    await editorA.getByLabel('Bulk lyrics paste field').fill('[verse]\nDraft first song')
    const planFile = join(userDataDir, 'rehearsal.json')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath })
    }, planFile)
    await library.getByText(songB, { exact: true }).first().click()
    await expect(page.getByTestId('workspace-panel-editor-viewer')).toContainText(songB)
    await page.keyboard.press('Control+s')
    await expect
      .poll(() =>
        stat(planFile).then(
          (s) => s.size,
          () => 0
        )
      )
      .toBeGreaterThan(0)
    await tabs.filter({ hasText: songA }).click()
    await expect(editorA.getByLabel('Bulk lyrics paste field')).toHaveValue(
      '[verse]\nDraft first song'
    )
    expect(await readLyrics('e2e-doc-a-' + stamp)).toBe(originalA)
    await page.keyboard.press('Control+s')
    await expect.poll(() => readLyrics('e2e-doc-a-' + stamp)).toContain('Draft first song')
    expect(await readLyrics('e2e-doc-b-' + stamp)).toContain('Revised second song')
  } finally {
    await closeRehearsal(app)
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {})
  }
})
