import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  closeRehearsal,
  createE2eUserDataDir,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('workspace is usable after dismissing the launch overlay and Go Live is present', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)

    await expect(page.getByTitle('Add new item')).toBeVisible()
    await expect(page.getByText('Go Live', { exact: true }).first()).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})

test('agenda add, preview, and take-live end to end', async () => {
  test.setTimeout(90_000)

  const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-golive-'))
  const app = await launchVersai({ userDataDir })
  const stamp = Date.now()
  const deckTitle = `VRS-091 Deck ${stamp}`
  const liveText = `VRS-091-live-${stamp}`

  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)

    const created = await page.evaluate(
      async ({ id, title, text }) => {
        const now = new Date()
        return (
          window as unknown as {
            api: {
              slides: {
                create: (slideData: {
                  id: string
                  title: string
                  category: string
                  content: string
                  createdAt: Date
                  updatedAt: Date
                }) => Promise<{ success: boolean; error?: { message: string } }>
              }
            }
          }
        ).api.slides.create({
          id,
          title,
          category: 'General',
          content: JSON.stringify([{ id: `${id}-1`, text }]),
          createdAt: now,
          updatedAt: now
        })
      },
      { id: `e2e-vrs091-${stamp}`, title: deckTitle, text: liveText }
    )
    expect(created.success).toBe(true)

    await page.getByRole('button', { name: 'Show Media', exact: true }).click()
    await page.getByRole('button', { name: 'Slides' }).click()
    await expect(page.getByText(deckTitle, { exact: true })).toBeVisible({ timeout: 15_000 })
    await page.getByText(deckTitle, { exact: true }).dblclick()

    await expect(page.getByText(`Added "${deckTitle}" to Agenda`, { exact: true })).toBeVisible({
      timeout: 10_000
    })
    await expect(page.getByText(liveText).first()).toBeVisible()

    await page.evaluate(() =>
      (
        window as unknown as {
          api: { audience: { openWindow: () => Promise<void> } }
        }
      ).api.audience.openWindow()
    )

    let audience = app.windows().find((w) => w.url().includes('audience'))
    await expect
      .poll(
        () => {
          audience = app.windows().find((w) => w.url().includes('audience'))
          return audience !== undefined
        },
        { timeout: 15_000 }
      )
      .toBe(true)
    await audience!.waitForLoadState('domcontentloaded')

    await page.getByRole('button', { name: 'Go Live' }).first().click()
    const projected = audience!.getByText(liveText)
    await expect(projected).toBeVisible({ timeout: 15_000 })
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Cancel' })
      .click()
    const undo = page.getByRole('button', { name: 'Undo', exact: true }).first()
    const redo = page.getByRole('button', { name: 'Redo', exact: true }).first()
    await undo.click()
    await expect(redo).toBeEnabled()
    await expect(projected).toBeVisible()
    await redo.click()
    await expect(redo).toBeDisabled()
    await expect(projected).toBeVisible()
  } finally {
    await closeRehearsal(app)
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {})
  }
})

test('Shift+Enter presents the searched song instead of the previous preview', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await page
      .getByTestId('song-library-browser')
      .getByText('Amazing Grace', { exact: true })
      .first()
      .click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('How sweet')
    await page.keyboard.press('Control+k')
    const input = page.getByLabel('Search workspace', { exact: true })
    await input.fill('song: Be Thou')
    await expect(page.getByText('Song · Eleanor Hull').first()).toBeVisible()
    await input.press('Shift+Enter')
    await expect(page.getByTestId('live-monitor-box')).toContainText(/Be Thou/i)
    await expect(page.getByTestId('live-monitor-box')).not.toContainText('How sweet')
  } finally {
    await closeRehearsal(app)
  }
})

test('editing a song in the agenda keeps the last take on air', async () => {
  test.setTimeout(60000)
  const userDataDir = createE2eUserDataDir()
  const planPath = join(userDataDir, 'Reprise.json')
  let app = await launchVersai({ userDataDir })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const library = page.getByTestId('song-library-browser')
    await library.getByText('Amazing Grace', { exact: true }).first().click()
    await library.getByRole('button', { name: 'Add to Agenda' }).click()
    const agenda = page.getByTestId('service-flow')
    const song = agenda.getByText('Amazing Grace', { exact: true }).last()
    await song.dblclick()
    const live = page.getByTestId('live-monitor-box')
    await expect(live).toContainText('How sweet')
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Cancel' })
      .click({ timeout: 4000 })
    async function edit(): Promise<void> {
      await song.hover()
      await agenda.getByLabel('Item options').last().click()
      await page.getByText('Edit lyrics', { exact: true }).click()
    }
    await edit()
    await page.getByLabel('Service lyrics').fill('Special closing chorus')
    await page.getByText('Save to service', { exact: true }).click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('Special closing chorus')
    await expect(live).toContainText('How sweet')
    await edit()
    await page.getByText('Compare with library').click()
    await expect(page.getByLabel('Library lyrics')).toHaveValue(/How sweet/)
    await page.getByText('Use library version in service').click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('How sweet')
    await agenda.getByLabel('Undo', { exact: true }).click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('Special closing chorus')
    await expect(live).toContainText('How sweet')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    }, planPath)
    const warning = page.getByTestId('no-plan-banner')
    await warning.getByRole('button', { name: 'Save Plan' }).click()
    await expect(warning).toHaveCount(0)
    await closeRehearsal(app)
    app = await launchVersai({ userDataDir })
    const reopened = await waitForMainWindow(app)
    await dismissLaunchOverlay(reopened)
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, planPath)
    await reopened
      .getByRole('button', { name: 'File', exact: true })
      .first()
      .click({ timeout: 5000 })
    await reopened.getByRole('menuitem', { name: /Open Plan/ }).click({ timeout: 5000 })
    await expect(reopened.getByText('Opened plan: Reprise', { exact: true })).toBeVisible()
    const restored = reopened.getByTestId('service-flow')
    await restored.getByText('Amazing Grace', { exact: true }).last().hover()
    await restored.getByLabel('Item options').last().click()
    await reopened.getByText('Edit lyrics', { exact: true }).click()
    await expect(reopened.getByLabel('Service lyrics')).toHaveValue('Special closing chorus')
  } finally {
    await closeRehearsal(app)
  }
})
