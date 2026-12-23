import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import {
  launchVersai,
  createE2eUserDataDir,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay
} from './helpers/launchElectron'

async function startPlan(page: Page): Promise<void> {
  await dismissLaunchOverlay(page)
  const library = page.getByTestId('song-library-browser')
  await library.getByText('Amazing Grace', { exact: true }).first().click()
  await library.getByRole('button', { name: 'Add to Agenda' }).click()
  await expect(
    page.getByTestId('service-flow').getByText('Amazing Grace', { exact: true }).last()
  ).toBeVisible()
}

test('operator close keeps a temporary plan through canceled and failed saves, then saves to disk', async () => {
  test.setTimeout(60000)
  const dir = createE2eUserDataDir()
  const app = await launchVersai({ userDataDir: dir })
  const page = await waitForMainWindow(app)
  try {
    await startPlan(page)
    await page.getByRole('button', { name: 'Close', exact: true }).first().click()
    const prompt = page.getByRole('dialog', { name: 'Save before closing?' })
    await expect(prompt.getByText('Service plan')).toBeVisible()
    const save = prompt.getByRole('button', { name: 'Save and close' })
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' })
    })
    await save.click()
    await expect(prompt.getByRole('alert')).toBeVisible()
    await prompt.getByRole('button', { name: 'Cancel' }).click()
    const win = await app.browserWindow(page)
    await win.evaluate((w) => w.close())
    const file = join(dir, 'Sunday.json')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    }, dir)
    await save.click()
    await expect(prompt.getByRole('alert')).toBeVisible()
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    }, file)
    await Promise.all([page.waitForEvent('close'), save.click()])
    expect(JSON.parse(await readFile(file, 'utf8')).items[0].title).toBe('Amazing Grace')
  } finally {
    if (!page.isClosed()) await closeRehearsal(app)
    else if (process.platform === 'darwin') await app.close()
  }
})

test('cancel repeated quit keeps audience and editor open, explicit discard exits', async () => {
  test.setTimeout(60000)
  const app = await launchVersai()
  const page = await waitForMainWindow(app)
  try {
    await startPlan(page)
    const opened = app.waitForEvent('window')
    await page.evaluate(() => window.api.audience.openWindow())
    const audience = await opened
    await page.bringToFront()
    await page.getByRole('button', { name: 'New Song', exact: true }).first().click()
    const draft = page.getByLabel('Bulk lyrics paste field')
    await draft.fill('Keep this unsaved verse')
    await app.evaluate(({ app }) => {
      app.quit()
      app.quit()
    })
    const prompt = page.getByRole('dialog', { name: 'Save before closing?' })
    await expect(prompt.getByRole('listitem')).toHaveCount(2)
    await prompt.getByRole('button', { name: 'Cancel' }).click()
    await expect(draft).toHaveValue('Keep this unsaved verse')
    expect(audience.isClosed()).toBe(false)
    await app.evaluate(({ app }) => app.quit())
    await Promise.all([
      app.waitForEvent('close'),
      prompt.getByRole('button', { name: 'Discard and close' }).click()
    ])
  } finally {
    if (!page.isClosed()) await closeRehearsal(app)
  }
})

test('Save and close on an existing song without a plan persists the edit and exits', async () => {
  test.setTimeout(60000)
  const dir = createE2eUserDataDir()
  const app = await launchVersai({ userDataDir: dir })
  const page = await waitForMainWindow(app)
  try {
    await dismissLaunchOverlay(page)
    const row = page
      .getByTestId('song-library-browser')
      .getByTitle('Click to preview, Double click to add to Agenda')
      .filter({ hasText: 'Amazing Grace' })
      .first()
    await row.hover()
    await row.getByRole('button', { name: 'Edit song' }).click()
    const title = page.getByLabel('Title *', { exact: true })
    await expect(title).toHaveValue('Amazing Grace')
    await title.fill('Rehearsal hymn')
    const win = await app.browserWindow(page)
    await win.evaluate((w) => w.close())
    const prompt = page.getByRole('dialog', { name: 'Save before closing?' })
    await expect(prompt.getByRole('listitem')).toHaveCount(1)
    await Promise.all([
      page.waitForEvent('close', { timeout: 10000 }),
      prompt.getByRole('button', { name: 'Save and close' }).click()
    ])
  } finally {
    if (!page.isClosed()) await closeRehearsal(app)
    else if (process.platform === 'darwin') await app.close()
  }
  const next = await launchVersai({ userDataDir: dir })
  const reopened = await waitForMainWindow(next)
  try {
    await dismissLaunchOverlay(reopened)
    await expect(
      reopened.getByTestId('song-library-browser').getByText('Rehearsal hymn', { exact: true })
    ).toBeVisible()
    await Promise.all([next.waitForEvent('close'), next.evaluate(({ app }) => app.quit())])
  } finally {
    if (!reopened.isClosed()) await closeRehearsal(next)
  }
})
