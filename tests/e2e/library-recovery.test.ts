import { test, expect } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('Bible replacement can be canceled and an exported backup restores the original text', async () => {
  test.setTimeout(90000)
  const dir = await mkdtemp(join(tmpdir(), 'versai-recovery-'))
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const fixture = join(dir, 'TST.xml')
    const backup = join(dir, 'fixture.versai')
    const choose = (file: string, response: number): Promise<void> =>
      app.evaluate(
        ({ dialog }, args) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [args.file] })
          dialog.showSaveDialog = async () => ({ canceled: false, filePath: args.backup })
          dialog.showMessageBox = async () => ({ response: args.response, checkboxChecked: false })
        },
        { file, response, backup }
      )
    const writeBible = (text: string): Promise<void> =>
      writeFile(
        fixture,
        '<?xml version="1.0" encoding="UTF-8"?><XMLBIBLE biblename="Fixture Bible"><INFORMATION><identifier>TST</identifier></INFORMATION><BIBLEBOOK bnumber="1" bname="Genesis"><CHAPTER cnumber="1"><VERS vnumber="1">' +
          text +
          '</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>'
      )
    const verse = (): Promise<string | undefined> =>
      page.evaluate(
        async () => (await window.api.bible.getVersesByRange('TST', 1, 1, 1, 1)).data?.[0]?.text
      )
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const scripture = page.getByTestId('settings-nav-scripture')
    const recovery = page.getByTestId('settings-nav-backup')
    const content = page.getByTestId('settings-hub-content')
    const install = content.getByRole('button', { name: 'Install Translation' })
    await scripture.click()
    await writeBible('First wording')
    await choose(fixture, 1)
    await install.click()
    await expect.poll(verse).toBe('First wording')
    await recovery.click()
    await content.getByRole('button', { name: 'Export backup' }).click()
    await expect(page.getByText('Backup exported', { exact: true })).toBeVisible()
    await scripture.click()
    await writeBible('Second wording')
    await choose(fixture, 0)
    await install.click()
    await expect(page.getByText('Installation canceled', { exact: true })).toBeVisible()
    expect(await verse()).toBe('First wording')
    await choose(fixture, 1)
    await install.click()
    await expect.poll(verse).toBe('Second wording')
    await recovery.click()
    await choose(backup, 1)
    await Promise.all([
      page.waitForEvent('load'),
      content.getByRole('button', { name: /Choose backup to restore/ }).click()
    ])
    await expect.poll(verse).toBe('First wording')
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})
