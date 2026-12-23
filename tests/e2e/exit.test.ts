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
    const live = page.getByTestId('live-monitor-box')
    const before = await live.innerText()
    await app.evaluate(({ dialog, ipcMain }) => {
      dialog.showSaveDialog = async () => {
        await new Promise<void>((resolve) => ipcMain.once('cancel-test-picker', () => resolve()))
        return { canceled: true, filePath: '' }
      }
    })
    await save.click()
    await expect(prompt.getByRole('status')).toBeFocused()
    await page.keyboard.press('Space')
    expect(await live.innerText()).toBe(before)
    await app.evaluate(({ ipcMain }) => {
      ipcMain.emit('cancel-test-picker')
    })
    await expect(prompt.getByRole('alert')).toBeFocused()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await expect(prompt.getByRole('alert')).toBeVisible()
    expect(await live.innerText()).toBe(before)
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

for (const method of ['shortcut', 'button'])
  test(
    'delayed first song save keeps focus, newer edits and Live unchanged via ' + method,
    async () => {
      test.setTimeout(60000)
      const app = await launchVersai()
      try {
        const page = await waitForMainWindow(app)
        await dismissLaunchOverlay(page)
        await page
          .getByTestId('song-library-browser')
          .getByText('Amazing Grace', { exact: true })
          .first()
          .click()
        await page.getByRole('button', { name: 'New Song', exact: true }).first().click()
        const title = page.getByLabel('Title *', { exact: true })
        await title.fill('First draft')
        const live = page.getByTestId('live-monitor-box')
        const original = await live.innerText()
        await app.evaluate(({ ipcMain }) => {
          const pause = (): Promise<void> =>
            new Promise((resolve) => ipcMain.once('test-release-save', () => resolve()))
          const held = pause()
          // Delay the first content write in this disposable process.
          const channel = 'songs:saveContentVersion'
          ipcMain.removeHandler(channel)
          ipcMain.handle(channel, async () => {
            await held
            return { success: true, data: { versionId: 'delayed' } }
          })
        })
        if (method === 'button')
          await page.getByRole('button', { name: 'Save Song', exact: true }).click()
        else await title.press('Control+s')
        const busy = page.locator('.song-workspace[aria-busy="true"]')
        await expect(busy).toBeVisible()
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            )
        )
        if (method === 'button') {
          await expect(page.getByRole('button', { name: 'Saving…', exact: true })).toBeFocused()
          await page.keyboard.press('Space')
          await title.focus()
        }
        await expect(title).toBeFocused()
        await page.keyboard.press('End')
        await page.keyboard.press('Space')
        await page.keyboard.type('revised')
        await app.evaluate(({ ipcMain }) => {
          ipcMain.emit('test-release-save')
        })
        await expect(busy).toHaveCount(0)
        await expect(title).toBeFocused()
        await expect(title).toHaveValue('First draft revised')
        expect(await live.innerText()).toBe(original)
        await app.evaluate(({ app }) => app.quit())
        const prompt = page.getByRole('dialog', { name: 'Save before closing?' })
        await expect(prompt.getByRole('listitem')).toHaveCount(1)
        await prompt.getByRole('button', { name: 'Cancel' }).click()
      } finally {
        await closeRehearsal(app)
      }
    }
  )

test('native File menu cannot replace an agenda during a close decision or after cancel', async () => {
  test.setTimeout(60000)
  const dir = createE2eUserDataDir()
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    await startPlan(page)
    await app.evaluate(
      ({ dialog }, path) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
      },
      join(dir, 'Empty.json')
    )
    const saved = await page.evaluate(() => window.api.project.save(null, [], {}))
    expect(saved.success).toBe(true)
    const win = await app.browserWindow(page)
    const open = async (): Promise<void> => {
      await app.evaluate(({ Menu }) => {
        const item = Menu.getApplicationMenu()
          ?.items.find((item) => item.label === 'File')
          ?.submenu?.items.find((item) => item.label === 'Open Plan')
        if (!item) throw Error('Missing native Open Plan')
        item.click()
      })
    }
    await app.evaluate(
      ({ dialog, ipcMain }, path) => {
        const held = new Promise<void>((resolve) =>
          ipcMain.once('release-test-open', () => resolve())
        )
        dialog.showOpenDialog = async () => {
          ipcMain.emit('test-opened')
          await held
          return { canceled: false, filePaths: [path] }
        }
      },
      join(dir, 'Empty.json')
    )
    const picked = app.evaluate(
      ({ ipcMain }) => new Promise<void>((resolve) => ipcMain.once('test-opened', () => resolve()))
    )
    await open()
    await picked
    await win.evaluate((w) => w.close())
    const prompt = page.getByRole('dialog', { name: 'Save before closing?' })
    await expect(prompt.getByText('Service plan')).toBeVisible()
    await app.evaluate(({ ipcMain, dialog }) => {
      ipcMain.emit('release-test-open')
      dialog.showOpenDialog = async () => {
        ipcMain.emit('unexpected-open')
        return { canceled: true, filePaths: [] }
      }
      ipcMain.once('unexpected-open', () => {})
    })
    await open()
    // Round trip through the renderer before checking that the picker stayed closed.
    await page.evaluate(() => window.api.window.isMaximized())
    expect(await app.evaluate(({ ipcMain }) => ipcMain.listenerCount('unexpected-open'))).toBe(1)
    await prompt.getByRole('button', { name: 'Cancel' }).click()
    await expect(
      page.getByTestId('service-flow').getByText('Amazing Grace', { exact: true }).last()
    ).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})

test('a late Create Plan result after Cancel leaves the temporary agenda intact', async () => {
  test.setTimeout(60000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await startPlan(page)
    await app.evaluate(({ ipcMain, Menu }) => {
      ipcMain.removeHandler('project:create')
      ipcMain.handle('project:create', async () => {
        await new Promise<void>((resolve) => ipcMain.once('continue-create', () => resolve()))
        return {
          success: true,
          data: {
            metadata: { id: 'empty', name: 'test', path: 'test', lastModified: 1 },
            items: [],
            slidesData: {}
          }
        }
      })
      const item = Menu.getApplicationMenu()
        ?.items.find((x) => x.label === 'File')
        ?.submenu?.items.find((x) => x.label === 'New Plan')
      if (!item) throw Error('Missing New Plan')
      item.click()
    })
    await page.getByLabel('Plan name').fill('Rehearsal')
    const create = page.getByRole('dialog', { name: 'Create a service plan' })
    await create.getByRole('button', { name: 'Create Plan', exact: true }).click()
    await expect
      .poll(() => app.evaluate(({ ipcMain }) => ipcMain.listenerCount('continue-create')))
      .toBe(1)
    const win = await app.browserWindow(page)
    await win.evaluate((w) => w.close())
    const prompt = page.getByRole('dialog', { name: 'Save before closing?' })
    await prompt.getByRole('button', { name: 'Cancel' }).click()
    await expect(prompt).toHaveCount(0)
    await app.evaluate(({ ipcMain }) => {
      ipcMain.emit('continue-create')
    })
    await expect(create).toHaveCount(0)
    await expect(
      page.getByTestId('service-flow').getByText('Amazing Grace', { exact: true }).last()
    ).toBeVisible()
  } finally {
    await closeRehearsal(app)
  }
})
