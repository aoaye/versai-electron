import { test, expect, type Page } from '@playwright/test'
import {
  launchVersai,
  createE2eUserDataDir,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay
} from './helpers/launchElectron'

async function createDeck(page: Page): Promise<void> {
  await dismissLaunchOverlay(page)
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: 'New Slide Deck' }).click()
  const modal = page.getByRole('dialog', { name: 'New Slide Deck' })
  await modal.getByLabel('Deck title').fill('Rehearsal deck')
  await modal.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('[data-deck-meta="title"]')).toHaveValue('Rehearsal deck')
}

test('Save then Save and close persists both deck revisions across restart', async () => {
  test.setTimeout(60000)
  const dir = createE2eUserDataDir()
  const app = await launchVersai({ userDataDir: dir })
  const page = await waitForMainWindow(app)
  try {
    await createDeck(page)
    const title = page.locator('[data-deck-meta="title"]')
    await title.fill('First revision')
    const save = page
      .locator('[data-document-session]')
      .getByRole('button', { name: 'Save', exact: true })
    await save.click()
    await expect(save).toHaveAttribute('aria-disabled', 'true')
    await expect
      .poll(() =>
        page.evaluate(async () =>
          (await window.api.slides.getAll()).data?.some((row) => row.title === 'First revision')
        )
      )
      .toBe(true)
    await title.fill('Second revision')
    const win = await app.browserWindow(page)
    await win.evaluate((w) => w.close())
    const dialog = page.getByRole('dialog', { name: 'Save before closing?' })
    await Promise.all([
      page.waitForEvent('close', { timeout: 10000 }),
      dialog.getByRole('button', { name: 'Save and close' }).click()
    ])
  } finally {
    if (!page.isClosed()) await closeRehearsal(app)
    else if (process.platform === 'darwin') await app.close()
  }
  const next = await launchVersai({ userDataDir: dir })
  try {
    const reopened = await waitForMainWindow(next)
    await dismissLaunchOverlay(reopened)
    const titles = await reopened.evaluate(async () =>
      (await window.api.slides.getAll()).data?.map((row) => row.title)
    )
    expect(titles).toContain('Second revision')
    expect(titles).not.toContain('First revision')
  } finally {
    await closeRehearsal(next)
  }
})

test('an external deck edit blocks exit and preserves the local draft', async () => {
  test.setTimeout(60000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await createDeck(page)
    const title = page.locator('[data-deck-meta="title"]')
    await title.fill('Local draft')
    const rejected = await page.evaluate(async () => {
      const row = (await window.api.slides.getAll()).data!.find(
        (d) => d.title === 'Rehearsal deck'
      )!
      const valid = {
        expectedUpdatedAtMs: new Date(row.updatedAt).getTime(),
        content: row.content!
      }
      const extra = { ...valid, id: 'replacement' }
      return Promise.all([
        window.api.slides.update(row.id, extra),
        window.api.slides.update(row.id, {
          ...valid,
          expectedUpdatedAtMs: valid.expectedUpdatedAtMs + 1
        })
      ])
    })
    expect(rejected.map((result) => result.success)).toEqual([false, false])
    const updated = await page.evaluate(async () => {
      const row = (await window.api.slides.getAll()).data!.find(
        (d) => d.title === 'Rehearsal deck'
      )!
      return window.api.slides.update(row.id, {
        expectedUpdatedAtMs: new Date(row.updatedAt).getTime(),
        content: row.content!,
        title: 'External change'
      })
    })
    expect(updated.success).toBe(true)
    await app.evaluate(({ app }) => app.quit())
    const dialog = page.getByRole('dialog', { name: 'Save before closing?' })
    await dialog.getByRole('button', { name: 'Save and close' }).click()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(title).toHaveValue('Local draft')
    await expect(page.getByRole('button', { name: 'Reload latest' })).toBeVisible()
    const saved = await page.evaluate(
      async (id) => (await window.api.slides.getById(id)).data?.title,
      updated.data!.id
    )
    expect(saved).toBe('External change')
    const reload = page.getByRole('button', { name: 'Reload latest' })
    page.once('dialog', (dialog) => dialog.dismiss())
    await reload.click()
    await expect(title).toHaveValue('Local draft')
    page.once('dialog', (dialog) => dialog.accept())
    await reload.click()
    await expect(title).toHaveValue('External change')
    await expect(
      page
        .locator('.versai-dockview-tab[data-panel-id^="doc-"]')
        .filter({ hasText: 'External change' })
    ).toHaveCount(1)
  } finally {
    await closeRehearsal(app)
  }
})
