import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import {
  launchVersai,
  createE2eUserDataDir,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay
} from './helpers/launchElectron'

test('duplicate and restore a saved plan without replacing Live', async () => {
  test.setTimeout(90000)
  const dir = createE2eUserDataDir()
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    page.setDefaultTimeout(7500)
    await dismissLaunchOverlay(page)
    const file = async (name: string): Promise<void> => {
      await page.getByRole('button', { name: 'File', exact: true }).click()
      await page.getByRole('menuitem', { name }).click()
    }
    const library = page.getByTestId('song-library-browser')
    await library.getByText('Amazing Grace', { exact: true }).first().click()
    await library.getByRole('button', { name: 'Add to Agenda' }).click()
    await app.evaluate(
      ({ dialog }, path) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
      },
      join(dir, 'Sunday.json')
    )
    const banner = page.getByTestId('no-plan-banner')
    await banner.getByRole('button', { name: 'Save Plan' }).click()
    await expect(banner).toHaveCount(0)
    const destination = join(dir, 'Sunday.versai')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    }, destination)
    await file('Export Portable Service')
    const exportButton = page.getByRole('button', { name: 'Export service', exact: true })
    await expect(exportButton).toBeDisabled()
    await page.getByRole('checkbox', { name: /permission to share/ }).click()
    await exportButton.click()
    await expect(page.getByText('Portable service exported.', { exact: true })).toBeVisible()
    expect((await readFile(destination)).subarray(0, 8).toString()).toBe('VERSAI01')
    await file('Duplicate Plan')
    await page.getByLabel('Service date').fill('2027-01-03')
    await page.getByRole('button', { name: 'Create copy' }).click()
    await expect(page.getByLabel('Service date')).toHaveCount(0)
    const copy = JSON.parse(await readFile(join(dir, 'Sunday 2027-01-03.json'), 'utf8'))
    expect(copy.items[0].title).toBe('Amazing Grace')
    await file('Plan Checkpoints')
    await page.getByLabel('Checkpoint name').fill('First run')
    await page.getByRole('button', { name: 'Save checkpoint' }).click()
    const agenda = page.getByTestId('service-flow')
    const song = agenda.getByText('Amazing Grace', { exact: true }).last()
    await song.hover()
    await agenda.getByLabel('Item options').last().click()
    await page.getByText('Edit lyrics', { exact: true }).click()
    await page.getByLabel('Service lyrics').fill('Closing reprise')
    await page.getByText('Save to service', { exact: true }).click()
    await song.dblclick()
    const live = page.getByTestId('live-monitor-box')
    await expect(live).toContainText('Closing reprise')
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Cancel' })
      .click()
    await file('Plan Checkpoints')
    await page.getByRole('button', { name: 'Preview First run' }).click()
    await expect(page.getByRole('dialog')).toContainText('Closing reprise')
    await page.getByRole('button', { name: 'Restore to draft' }).click()
    const preview = page.getByTestId('preview-monitor-box')
    await expect(preview).toContainText('How sweet')
    await expect(live).toContainText('Closing reprise')
    await file('Plan Checkpoints')
    await expect(
      page.getByRole('button', { name: 'Preview Before restoring First run' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await agenda.getByLabel('Undo', { exact: true }).click()
    await expect(preview).toContainText('Closing reprise')
    await expect(live).toContainText('Closing reprise')
  } finally {
    await closeRehearsal(app)
  }
})
