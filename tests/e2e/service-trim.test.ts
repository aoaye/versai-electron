import { test, expect } from '@playwright/test'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAudioTopology } from '../../src/shared/audioTopology'
import { SERVICE_RECORDING_METADATA_VERSION } from '../../src/shared/serviceRecording'
import {
  launchVersai,
  waitForMainWindow,
  setMainWindowSize,
  dismissLaunchOverlay,
  closeRehearsal
} from './helpers/launchElectron'

test('trim is reversible after relaunch and checks model gating, markers and PDF printing without rewriting audio', async () => {
  test.setTimeout(120000)
  const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-trim-'))
  let app = await launchVersai({ userDataDir })
  try {
    let page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    const id = await page.evaluate(async () => {
      await window.api.settings.update({ transcriptRetentionMode: 'SAVE_LOCAL' })
      return (
        await window.api.serviceEvents.startRun({
          title: 'Trim rehearsal',
          startSource: 'EXPLICIT'
        })
      ).data!.id
    })
    const dir = join(userDataDir, 'recordings')
    await mkdir(dir, { recursive: true })
    const wav = Buffer.alloc(44 + 32000 * 60)
    wav.write('RIFF')
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(16000, 24)
    wav.writeUInt32LE(32000, 28)
    wav.writeUInt16LE(2, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(wav.length - 44, 40)
    const fileName = 'trim.wav'
    await writeFile(join(dir, fileName), wav)
    const now = new Date().toISOString()
    await writeFile(
      join(dir, 'trim.json'),
      JSON.stringify({
        version: SERVICE_RECORDING_METADATA_VERSION,
        serviceRunId: id,
        recordingId: 'trim',
        fileName,
        deviceId: 'test',
        sampleRate: 16000,
        channelCount: 1,
        sampleFormat: 'pcm_s16le',
        sampleCount: 960000,
        byteLength: wav.length,
        serviceTimeOriginUs: 0,
        clockMappingSegmentIds: [],
        discontinuities: [],
        createdAt: now,
        finalizedAt: now,
        topology: createAudioTopology({
          channelCount: 1,
          provenance: 'CAPTURE_DEVICE',
          idPrefix: 'device:test',
          layout: 'mono',
          sampleRate: 16000,
          sampleFormat: 'f32'
        })
      })
    )
    await page.evaluate((id) => window.api.serviceEvents.endRun(id), id)
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(join(userDataDir, 'database.db'))
    try {
      db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE')
      db.prepare('UPDATE service_runs SET started_at = ended_at - 60 WHERE id=?').run(id)
      db.prepare(
        "INSERT INTO transcript_sessions VALUES ('review',?,'local','test','cpu','en','test','SAVE_LOCAL','CLOSED',unixepoch(),unixepoch(),unixepoch())"
      ).run(id)
      const stmt = db.prepare(
        "INSERT INTO transcript_segments (id,session_id,service_run_id,sequence,text,content_hash,created_at,start_service_us,end_service_us) VALUES (?,'review',?,?,?,'hash',unixepoch(),?,?)"
      )
      for (const [i, t] of [
        'Setup',
        'Opening prayer',
        'Reflection',
        'Closing prayer',
        'Teardown'
      ].entries()) {
        const start = [0, 5, 21, 35, 59][i] * 1000000
        stmt.run('t' + i, id, i + 1, t, start, start + 500000)
      }
      db.exec('COMMIT')
    } finally {
      db.close()
    }
    const open = async (width: number): Promise<void> => {
      await setMainWindowSize(page, app, { width, height: 768 })
      const row = page.getByTestId('archive-service-row').filter({ hasText: 'Trim rehearsal' })
      if (!(await row.isVisible())) {
        await page
          .getByRole('button', {
            name: width < 1040 ? 'More header actions' : 'Service tools',
            exact: true
          })
          .click()
        await page.getByRole('menuitem', { name: 'Open Service Review', exact: true }).click()
      }
      if (!(await page.getByText('Opening prayer', { exact: true }).isVisible())) await row.click()
      await expect(page.getByText('Opening prayer', { exact: true })).toBeVisible()
    }
    await open(1440)
    await test.step('Jump from contextual evidence and remove the corrected result', async () => {
      const connection = new DatabaseSync(join(userDataDir, 'database.db'))
      try {
        connection.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000')
        connection
          .prepare(
            `INSERT INTO service_events(id,service_run_id,sequence,event_type,data_level,source,start_ms,observed_at,payload_json,created_at)
          VALUES('context-event',?,10000,'AGENDA_ITEM_DISPLAYED','FACTUAL','OPERATOR',12345,1,?,1)`
          )
          .run(
            id,
            JSON.stringify({
              payloadVersion: 1,
              itemId: 'v',
              itemType: 'scripture',
              title: 'Romans 8:28'
            })
          )
        const input = page.getByTestId('archive-search-input')
        const list = page.getByRole('radio', { name: 'Past services', exact: true })
        if (await list.isVisible()) await list.click()
        await input.fill('Romans 8')
        const match = page.getByTestId('archive-context-match').filter({ hasText: 'Romans 8:28' })
        await expect(match).toBeVisible()
        await page.screenshot({ path: test.info().outputPath('archive-context.png') })
        await match.getByTestId('archive-context-jump').click()
        await expect
          .poll(() =>
            page
              .getByTestId('service-audio-player')
              .locator('audio')
              .evaluate((audio) => (audio as HTMLAudioElement).currentTime)
          )
          .toBeCloseTo(12.345, 2)
        if (await list.isVisible()) await list.click()
        connection.exec("DELETE FROM service_events WHERE id='context-event'")
        await input.fill('Romans 8:28')
        await expect
          .poll(() =>
            page.evaluate(
              async () => (await window.api.serviceArchive.contextMatches('Romans 8')).data
            )
          )
          .toEqual([])
        await expect(match).toHaveCount(0)
        await input.clear()
        if (await list.isVisible())
          await page.getByRole('radio', { name: 'Transcript', exact: true }).click()
      } finally {
        connection.close()
      }
    })
    const trim = page.getByRole('button', { name: 'Trim', exact: true })
    await expect(trim).toBeEnabled()
    await trim.press('Space')
    const start = page.getByRole('slider', { name: 'Trim start' })
    await expect(start).toBeFocused()
    const end = page.getByRole('slider', { name: 'Trim end' })
    for (let i = 0; i < 5; i++) await start.press('ArrowRight')
    await end.press('ArrowLeft')
    await page.screenshot({ path: test.info().outputPath('trim.png') })
    await page.getByRole('button', { name: 'Apply', exact: true }).press('Space')
    await expect(page.getByRole('button', { name: 'Edit trim' })).toBeFocused()
    await expect(page.getByTestId('transcript-segment-row')).toHaveCount(3)
    await expect(page.getByTestId('transcript-segment-row').first()).toContainText('00:00')
    for (const button of await page.getByTestId('transcript-highlight-btn').all())
      await button.click()
    await page.getByTestId('service-export-menu-trigger').click()
    await page.screenshot({ path: test.info().outputPath('export.png') })
    await app.evaluate(({ session }, dir) => {
      session.defaultSession.on('will-download', (_e, item) => {
        item.setSavePath(dir + '/' + item.getFilename())
      })
    }, userDataDir)
    for (const name of ['Study Guide (PDF)', 'Study Guide (Markdown)', 'YouTube Chapters']) {
      const action = page.getByRole('button', { name, exact: true })
      await expect(action).toBeDisabled()
      await expect(action).toHaveAttribute('title', /connected local AI model/i)
    }
    await page.keyboard.press('Escape')
    // Exercise real printing independently of the model-gated generation menu.
    const header = await page.evaluate(async (serviceRunId) => {
      const response = await window.api.serviceArchive.printGuide({
        serviceRunId,
        text: 'Operator reflection'
      })
      return new TextDecoder().decode(response.data?.pdf.slice(0, 5))
    }, id)
    expect(header).toBe('%PDF-')
    for (const [button, file] of [
      ['Editor Markers (CSV)', 'editor-markers.csv'],
      ['Editor Markers (EDL)', 'editor-markers.edl']
    ]) {
      await page.getByTestId('service-export-menu-trigger').click()
      await page.getByRole('button', { name: button, exact: true }).click()
      await expect
        .poll(async () => readFile(join(userDataDir, file), 'utf8').catch(() => ''))
        .toContain('Reflection')
    }
    await closeRehearsal(app)
    app = await launchVersai({ userDataDir })
    page = await waitForMainWindow(app)
    await dismissLaunchOverlay(page)
    await open(1024)
    await expect(page.getByTestId('transcript-segment-row')).toHaveCount(3)
    await page.getByRole('button', { name: 'Edit trim' }).click()
    await expect(page.getByTestId('review-material')).toBeHidden()
    await expect(page.getByRole('slider', { name: 'Trim end' })).toBeInViewport()
    await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeInViewport()
    await expect(page.getByTestId('service-export-menu-trigger')).toBeDisabled()
    await page.screenshot({ path: test.info().outputPath('compact-trim.png') })
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await page.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(page.getByTestId('transcript-segment-row')).toHaveCount(5)
    await page.getByTestId('service-export-menu-trigger').click()
    await page.getByRole('button', { name: 'Raw Transcript (JSON)' }).click({ timeout: 5000 })
    await expect(page.getByTestId('service-export-menu')).toBeHidden()
    expect((await readFile(join(dir, fileName))).equals(wav)).toBe(true)
  } finally {
    await closeRehearsal(app)
    await rm(userDataDir, { recursive: true, force: true })
  }
})
