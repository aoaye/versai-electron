import { test, expect } from '@playwright/test'
import { join } from 'node:path'
import { readFile, rm, writeFile } from 'node:fs/promises'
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

test('open a portable service on a second profile and explicitly keep both songs', async () => {
  test.setTimeout(90000)
  const dir = createE2eUserDataDir()
  const destination = join(dir, 'Sunday.versai')
  let app = await launchVersai({ userDataDir: dir })
  try {
    const sender = await waitForMainWindow(app)
    await dismissLaunchOverlay(sender)
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    }, destination)
    await sender.evaluate(async () => {
      const id = crypto.randomUUID()
      await window.api.project.reviewExport(id, {
        metadata: { name: 'Sunday', id: 's', path: 'plan.json', lastModified: 1 },
        items: [{ id: 'one', type: 'song', title: 'Amazing Grace' }],
        slidesData: { one: [{ id: 'intro', text: 'Special rehearsal words' }] }
      })
      await window.api.project.publishExport(id, true)
    })
    await closeRehearsal(app)
    app = await launchVersai()
    const page = await waitForMainWindow(app)
    page.setDefaultTimeout(7500)
    await dismissLaunchOverlay(page)
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, destination)
    const inspect = async (): Promise<void> => {
      await page.getByRole('button', { name: 'File', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Open Portable Service' }).click()
      await expect(page.getByRole('checkbox', { name: /Keep both songs/ })).toBeVisible()
    }
    const count = async (): Promise<number> =>
      page.evaluate(
        async () =>
          (await window.api.songs.getAll()).data!.filter((s) => s.title === 'Amazing Grace').length
      )
    const original = await count()
    await inspect()
    await page.getByRole('button', { name: 'Open without importing' }).click()
    const preview = page.getByTestId('preview-monitor-box')
    await expect(preview).toContainText('Special rehearsal words')
    const saved = await readFile(destination)
    await rm(destination)
    expect(await count()).toBe(original)
    await expect(page.getByTestId('live-monitor-box')).not.toContainText('Special rehearsal words')
    await page.getByRole('button', { name: 'Go Live' }).first().click()
    await expect(page.getByTestId('live-monitor-box')).toContainText('Special rehearsal words')
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Cancel' })
      .click()
    await writeFile(destination, saved)
    await inspect()
    await page.getByRole('checkbox', { name: /Keep both songs/ }).click()
    await page.getByRole('button', { name: 'Import selected and open' }).click()
    await expect.poll(count).toBe(original + 1)
  } finally {
    await closeRehearsal(app)
  }
})

test('preview, cancel and apply a repeated media repair without touching Live', async () => {
  test.setTimeout(60000)
  const dir = createE2eUserDataDir()
  const file = join(dir, 'Repair.json')
  const replacement = join(dir, 'new.png')
  await writeFile(
    replacement,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64'
    )
  )
  const items = ['a', 'b'].map((id) => ({ id, type: 'presentation', title: 'Deck ' + id }))
  const slidesData = Object.fromEntries(
    items.map(({ id }) => [
      id,
      [{ id, text: 'Keep me on air', backgroundImage: join(dir, 'missing.png') }]
    ])
  )
  await writeFile(
    file,
    JSON.stringify({
      metadata: { id: 'repair', name: 'Repair', path: file, lastModified: 1 },
      items,
      slidesData
    })
  )
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    page.setDefaultTimeout(7500)
    await dismissLaunchOverlay(page)
    await app.evaluate(
      ({ dialog }, files) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [files.shift()!] })
      },
      [file, replacement, replacement]
    )
    const action = async (name: string): Promise<void> => {
      await page.getByRole('button', { name: 'File', exact: true }).click()
      await page.getByRole('menuitem', { name }).click()
    }
    await action('Open Plan')
    await expect(page.getByTestId('preview-monitor-box')).toContainText('Keep me on air')
    await page.getByRole('button', { name: 'Go Live' }).first().click()
    await page
      .getByRole('dialog', { name: 'Start service?' })
      .getByRole('button', { name: 'Cancel' })
      .click()
    await action('Check Plan Dependencies')
    const modal = page.getByRole('dialog', { name: 'Check plan dependencies' })
    const choose = modal.getByRole('button', { name: 'Choose replacement' })
    await expect(choose).toHaveCount(2)
    await choose.first().click()
    await expect(modal.getByAltText('Replacement preview')).toBeVisible()
    await modal.getByRole('button', { name: 'Cancel' }).click()
    await expect(choose).toHaveCount(2)
    await choose.first().click()
    await modal.getByRole('button', { name: 'All 2 cues' }).click()
    await expect(modal).toContainText('0 issues')
    await modal.getByRole('button', { name: 'Close', exact: true }).last().click()
    await expect(page.getByTestId('live-monitor-box')).toContainText('Keep me on air')
  } finally {
    await closeRehearsal(app)
  }
})
