import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  closeRehearsal,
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
