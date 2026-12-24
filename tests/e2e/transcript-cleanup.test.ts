import { test, expect } from '@playwright/test'
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  launchVersai,
  waitForMainWindow,
  setMainWindowSize,
  dismissLaunchOverlay,
  closeRehearsal
} from './helpers/launchElectron'

test('cleanup is opt-in and preserves the original through relaunch', async () => {
  test.setTimeout(150000)
  const fixture = process.env.VERSAI_CLEANUP_FIXTURE
  const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-cleanup-'))
  let app = await launchVersai({ userDataDir })
  try {
    let page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const id = await page.evaluate(async () => {
      await window.api.settings.update({ transcriptRetentionMode: 'SAVE_LOCAL' })
      const run = await window.api.serviceEvents.startRun({
        title: 'Cleanup rehearsal',
        startSource: 'EXPLICIT'
      })
      const id = run.data!.id
      await window.api.serviceEvents.endRun(id)
      return id
    })
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(join(userDataDir, 'database.db'))
    db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE')
    const original = 'hello everyone welcome to our service'
    try {
      db.prepare(
        "INSERT INTO transcript_sessions VALUES ('review',?,'local','test','cpu','en','test','SAVE_LOCAL','CLOSED',unixepoch(),unixepoch(),unixepoch())"
      ).run(id)
      const stmt = db.prepare(
        "INSERT INTO transcript_segments (id,session_id,service_run_id,sequence,text,content_hash,created_at) VALUES (?,'review',?,?,?,'hash',unixepoch())"
      )
      stmt.run('one', id, 1, original)
      stmt.run('two', id, 2, 'today we read First Kings chapter 8 verse 28 together')
      db.exec('COMMIT')
    } finally {
      db.close()
    }
    const open = async (): Promise<void> => {
      await setMainWindowSize(page, app, { width: 1200, height: 768 })
      const row = page.getByTestId('archive-service-row').filter({ hasText: 'Cleanup rehearsal' })
      const tools = page.getByRole('button', { name: 'Service tools', exact: true })
      const shown = page.getByText(original, { exact: true })
      await expect(row.or(tools).or(shown).first()).toBeVisible({ timeout: 15000 })
      if (!(await row.isVisible()) && !(await shown.isVisible())) {
        await tools.click()
        await page.getByRole('menuitem', { name: 'Open Service Review', exact: true }).click()
      }
      if (!(await shown.isVisible())) await row.click()
      await expect(page.getByText(original, { exact: true })).toBeVisible()
    }
    await open()
    const download = page.getByRole('button', { name: /Download cleanup model.*610 MiB/ })
    await expect(download).toBeVisible()
    if (!fixture) return
    const dir = join(userDataDir, 'models/slm/spokenly-cleanup-1')
    await mkdir(dir, { recursive: true })
    await copyFile(fixture, join(dir, 'cleanup-1-q8_0.gguf'))
    await download.click()
    await page.getByRole('button', { name: 'Clean up transcript', exact: true }).click()
    const cleaned = page.getByRole('button', { name: 'Cleaned', exact: true })
    await expect(cleaned).toHaveAttribute('aria-pressed', 'true', { timeout: 65000 })
    await expect(page.getByText(original, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Edit block' })).toHaveCount(0)
    await expect(page.getByText(/1 Kings 8:28 together/)).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('cleaned.png') })
    await page.getByRole('button', { name: 'Original', exact: true }).click()
    await expect(page.getByText(original, { exact: true })).toBeVisible()
    await closeRehearsal(app)
    app = await launchVersai({ userDataDir })
    page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await open()
    await page.getByRole('button', { name: 'Cleaned', exact: true }).click()
    await expect(page.getByText(original, { exact: true })).toHaveCount(0)
  } finally {
    await closeRehearsal(app)
    await rm(userDataDir, { recursive: true, force: true })
  }
})
