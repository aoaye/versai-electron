import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { dismissLaunchOverlay, launchVersai, waitForMainWindow } from './helpers/launchElectron'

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

    await page.getByRole('button', { name: 'Songs' }).click()

    for (const title of [songA, songB]) {
      const row = page.getByText(title, { exact: true })
      await expect(row).toBeVisible({ timeout: 15_000 })
      await row.hover()
      await row.getByTitle('Edit song').click()
    }

    await expect(page.locator('[data-testid^="document-panel-doc-"]')).toHaveCount(2, {
      timeout: 15_000
    })
  } finally {
    await app.close()
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {})
  }
})
