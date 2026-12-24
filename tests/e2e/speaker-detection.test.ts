import { test, expect } from '@playwright/test'
import { mkdtemp, mkdir, cp, rm, stat, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAudioTopology } from '../../src/shared/audioTopology'
import { SERVICE_RECORDING_METADATA_VERSION } from '../../src/shared/serviceRecording'
import {
  setMainWindowSize,
  launchVersai,
  waitForMainWindow,
  closeRehearsal,
  dismissLaunchOverlay
} from './helpers/launchElectron'

// Optional local fixture directory with models/speaker-detection and upstream
// sherpa-onnx 1-two-speakers-en.wav as 1.wav. No network or personal recordings.
const fixture = process.env.VERSAI_SPEAKER_FIXTURE

const panel = process.env.VERSAI_SPEAKER_PANEL
for (const sample of ['missing', 'pair', ...(panel ? ['panel', 'solo'] : [])]) {
  const installed = sample !== 'missing'
  const isPanel = sample === 'panel'
  test(
    installed
      ? 'local speaker detection persists anonymous turns without a transcript ' + sample
      : 'review opens speaker settings for an audio-only service without a pack',
    async () => {
      test.skip(installed && !fixture, 'Requires the pinned speaker pack and two-speaker fixture')
      test.setTimeout(120000)
      const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-speakers-'))
      try {
        if (installed)
          await cp(
            join(fixture!, 'models', 'speaker-detection'),
            join(userDataDir, 'models', 'speaker-detection'),
            { recursive: true }
          )
        let app = await launchVersai({ userDataDir })
        try {
          let page = await waitForMainWindow(app)
          await setMainWindowSize(page, app, { width: 1200, height: 768 })
          await dismissLaunchOverlay(page)
          expect(
            await page.evaluate(() => window.api.speakerDiarization.getPackStatus())
          ).toMatchObject({ success: true, data: { installed } })
          const run = await page.evaluate(async (install) => {
            const api = window.api
            if ((await api.settings.get()).data?.speakerDetectionEnabled)
              throw Error('Enabled by default')
            for (const settings of [
              { transcriptRetentionMode: 'OFF' as const },
              ...(install ? [{ speakerDetectionEnabled: true }] : [])
            ]) {
              const result = await api.settings.update(settings)
              if (!result.success) throw Error(result.error?.message)
            }
            return api.serviceEvents.startRun({
              title: 'Speaker rehearsal',
              startSource: 'EXPLICIT'
            })
          }, installed)
          expect(run.success).toBe(true)
          const serviceRunId = run.data!.id
          const dir = join(userDataDir, 'recordings')
          await mkdir(dir, { recursive: true })
          const fileName = 'speakers.wav'
          if (installed)
            await cp(
              join(fixture!, sample === 'pair' ? '1.wav' : sample + '.wav'),
              join(dir, fileName)
            )
          else await writeFile(join(dir, fileName), Buffer.alloc(32044))
          const { size } = await stat(join(dir, fileName))
          const topology = createAudioTopology({
            channelCount: 1,
            provenance: 'CAPTURE_DEVICE',
            idPrefix: 'device:test',
            layout: 'mono',
            sampleRate: 16000,
            sampleFormat: 'f32'
          })
          const now = new Date().toISOString()
          await writeFile(
            join(dir, 'speakers.json'),
            JSON.stringify({
              version: SERVICE_RECORDING_METADATA_VERSION,
              serviceRunId,
              topology,
              recordingId: 'speakers',
              fileName,
              deviceId: 'test',
              sampleRate: 16000,
              channelCount: 1,
              sampleFormat: 'pcm_s16le',
              sampleCount: (size - 44) / 2,
              byteLength: size,
              serviceTimeOriginUs: 0,
              clockMappingSegmentIds: [],
              discontinuities: [],
              createdAt: now,
              finalizedAt: now
            })
          )
          expect(
            await page.evaluate((id) => window.api.serviceEvents.endRun(id), serviceRunId)
          ).toMatchObject({ success: true })
          const result = await page.evaluate(
            (id) => window.api.speakerDiarization.getCurrent(id),
            serviceRunId
          )
          if (!installed) {
            expect(result).toMatchObject({ success: true, data: null })
            await page.getByRole('button', { name: 'Service tools', exact: true }).click()
            await page.getByRole('menuitem', { name: 'Open Service Review', exact: true }).click()
            await page
              .getByTestId('archive-service-row')
              .filter({ hasText: 'Speaker rehearsal' })
              .click()
            await expect(page.getByTestId('speaker-panel-empty-state')).toContainText(
              /not installed/i
            )
            await page.getByTestId('speaker-empty-open-settings').click()
            const control = page.getByRole('switch', { name: 'Speaker detection', exact: true })
            await expect(control).toBeInViewport()
            await expect(control).toBeFocused()
            await expect(
              page.getByRole('button', { name: /download speaker pack/i })
            ).toBeInViewport()
            await page.screenshot({ path: test.info().outputPath('speaker-settings.png') })
            await control.click()
            await expect(control).toBeChecked()
            expect(await page.evaluate(() => window.api.settings.get())).toMatchObject({
              data: { speakerDetectionEnabled: true }
            })
            await control.click()
            await expect(control).not.toBeChecked()
            return
          }
          await expect
            .poll(
              async () =>
                page.evaluate((id) => window.api.speakerDiarization.getCurrent(id), serviceRunId),
              { timeout: 30000 }
            )
            .toMatchObject({
              success: true,
              data: { status: 'COMPLETE', profileId: 'real_model_shipped' }
            })
          const current = await page.evaluate(
            (id) => window.api.speakerDiarization.getCurrent(id),
            serviceRunId
          )
          const id = current.data!.id
          const clusters = await page.evaluate(
            (id) => window.api.speakerDiarization.listClusters(id),
            id
          )
          expect(clusters.data).toHaveLength(isPanel ? 3 : sample === 'solo' ? 1 : 2)
          const turns = await page.evaluate((id) => window.api.speakerDiarization.listTurns(id), id)
          expect(turns.data?.some((turn) => turn.overlap)).toBe(isPanel)
          expect(turns.data?.every((turn) => !turn.overlap || turn.speakerClusterId === null)).toBe(
            true
          )
          expect(
            new Set(
              turns.data?.filter((turn) => !turn.overlap).map((turn) => turn.speakerClusterId)
            )
          ).toEqual(new Set(clusters.data?.map((c) => c.id)))
          // Reproduce under-clustering only inside the disposable panel profile.
          // Keep the third voice, precise model timings and overlap markers intact.
          const solos = turns
            .data!.filter((t) => !t.overlap)
            .sort((a, b) => a.startServiceUs! - b.startServiceUs!)
          const first = solos[0]!.speakerClusterId!
          const second = solos[1]?.speakerClusterId
          if (isPanel) {
            expect(second).toBeTruthy()
            expect(second).not.toBe(first)
            const { DatabaseSync } = await import('node:sqlite')
            const db = new DatabaseSync(join(userDataDir, 'database.db'))
            try {
              db.prepare(
                'UPDATE speaker_turns SET speaker_cluster_id=? WHERE speaker_cluster_id=?'
              ).run(first, second!)
              db.prepare('DELETE FROM speaker_clusters WHERE id=?').run(second!)
              db.prepare(
                'UPDATE speaker_clusters SET source_turn_count=(SELECT count(*) FROM speaker_turns WHERE speaker_cluster_id=?) WHERE id=?'
              ).run(first, first)
            } finally {
              db.close()
            }
          }
          if (isPanel || sample === 'solo') {
            await page.getByRole('button', { name: 'Service tools', exact: true }).click()
            await page.getByRole('menuitem', { name: 'Open Service Review', exact: true }).click()
            await page
              .getByTestId('archive-service-row')
              .filter({ hasText: 'Speaker rehearsal' })
              .click()
            if (isPanel) {
              await expect(
                page.getByText('2 speakers detected · Multiple speakers overlap')
              ).toBeVisible()
              const slider = page.getByRole('slider', { name: 'Audio timeline' })
              await expect.poll(() => slider.getAttribute('max')).not.toBe('1')
              const box = await slider.boundingBox()
              const overlap = turns
                .data!.filter((t) => t.overlap)
                .sort(
                  (a, b) =>
                    b.endServiceUs! - b.startServiceUs! - (a.endServiceUs! - a.startServiceUs!)
                )[0]!
              const middle = (overlap.startServiceUs! + overlap.endServiceUs!) / 2000000
              const x = (box!.width * middle) / Number(await slider.getAttribute('max'))
              await slider.hover({ position: { x, y: box!.height / 2 } })
              await expect(slider).toHaveAttribute('title', 'Multiple speakers')
              await slider.press('Home')
              await slider.press('ArrowRight')
              await expect(slider).toHaveAttribute('aria-valuetext', /Speaker 1/)
              await expect(slider).toHaveValue('0.1')
              await page.getByTestId('speakers-popover-trigger').click()
              const preview = page.getByTestId('preview-voice-split-' + first)
              await preview.click()
              await page.getByTestId('voice-split-example-1').click()
              await page.getByTestId('voice-split-example-2').click()
              await page.screenshot({ path: test.info().outputPath('split.png') })
              await page.getByTestId('cancel-voice-split').click()
              const list = (): Promise<typeof clusters> =>
                page.evaluate((id) => window.api.speakerDiarization.listClusters(id), id)
              expect((await list()).data).toHaveLength(2)
              await preview.click()
              await page.getByTestId('confirm-voice-split').click()
              await expect.poll(async () => (await list()).data?.length).toBe(3)
              const corrected = await page.evaluate(
                (id) => window.api.speakerDiarization.listTurns(id, {}),
                id
              )
              for (const original of solos) {
                const updated = corrected.data!.find((t) => t.id === original.id)!
                if (original.speakerClusterId === second)
                  expect(updated.speakerClusterId).not.toBe(first)
                else expect(updated.speakerClusterId).toBe(original.speakerClusterId)
              }
              await page.keyboard.press('Escape')
            } else await expect(page.getByText('1 speaker detected')).toBeVisible()
            await page.screenshot({ path: test.info().outputPath(sample + '.png') })
          }
          if (isPanel || sample === 'solo') {
            let open = page.getByTestId('speakers-popover-trigger')
            await open.click()
            let link = page.getByTestId('link-speaker-' + first)
            await link.click()
            const search = page.getByTestId('speaker-person-picker-search')
            await expect(search).toBeFocused()
            await search.press('Escape')
            await expect(link).toBeFocused()
            await link.press('Enter')
            await page.getByTestId('speaker-person-picker-tab-create').click()
            const name = page.getByTestId('speaker-person-picker-name')
            await name.fill('Alex Morgan')
            await name.press('Enter')
            await expect(page.getByTestId('linked-person-' + first)).toBeVisible()
            const people = await page.evaluate(() => window.api.speakerIdentity.listPersons())
            expect(people.data).toHaveLength(1)
            const alex = people.data![0]!
            const duplicate = await page.evaluate(() =>
              window.api.speakerIdentity.createPerson({ displayName: 'Alex Morgan', role: 'host' })
            )
            await link.click()
            await search.fill('Alex')
            await expect(page.getByTestId('speaker-person-picker-select-' + alex.id)).toBeDisabled()
            await page.screenshot({
              animations: 'disabled',
              path: test.info().outputPath('people-' + sample + '.png')
            })
            await page.getByTestId('speaker-person-picker-select-' + duplicate.data!.id).click()
            await expect(search).toBeHidden()
            await page.keyboard.press('Escape')
            await closeRehearsal(app)
            app = await launchVersai({ userDataDir })
            page = await waitForMainWindow(app)
            await setMainWindowSize(page, app, { width: isPanel ? 1440 : 1200, height: 800 })
            open = page.getByTestId('speakers-popover-trigger')
            link = page.getByTestId('link-speaker-' + first)
            await dismissLaunchOverlay(page)
            const row = page
              .getByTestId('archive-service-row')
              .filter({ hasText: 'Speaker rehearsal' })
            const tools = page.getByRole('button', { name: 'Service tools', exact: true })
            await expect(open.or(row).or(tools).first()).toBeVisible({ timeout: 15000 })
            if (!(await open.isVisible()) && !(await row.isVisible())) {
              await page.getByRole('button', { name: 'Service tools', exact: true }).click()
              await page.getByRole('menuitem', { name: 'Open Service Review', exact: true }).click()
            }
            if (!(await open.isVisible())) await row.click()
            await open.click()
            await link.click()
            await expect(page.getByTestId('speaker-person-picker-linked')).toContainText(
              duplicate.data!.id
            )
            if (isPanel) {
              await page.keyboard.press('Escape')
              await expect(page.getByTestId('speaker-person-picker-linked')).toBeHidden()
              await page.keyboard.press('Escape')
              await expect(page.getByTestId('speakers-popover')).toBeHidden()
              const panes = page.getByLabel('Review pane', { exact: true })
              if (await panes.isVisible())
                await panes.getByLabel('Past services', { exact: true }).click()
              const manage = page.getByRole('button', { name: 'Manage people', exact: true })
              const select = (id: string): import('@playwright/test').Locator =>
                page.getByTestId('speaker-person-picker-select-' + id)
              await manage.click()
              await select(alex.id).click()
              await page.getByLabel('Display name', { exact: true }).fill('Alex Smith')
              await page.getByRole('button', { name: 'Save name' }).click()
              const reviewMerge = async (double = false): Promise<void> => {
                await manage.click()
                await select(duplicate.data!.id).click()
                await page.getByRole('button', { name: 'Merge into another person…' }).click()
                if (double) await select(alex.id).dblclick({ delay: 70 })
                else await select(alex.id).click()
              }
              await reviewMerge(true)
              await expect(page.getByRole('button', { name: 'Confirm merge' })).toBeEnabled()
              expect(
                (await page.evaluate(() => window.api.speakerIdentity.listPersons())).data
              ).toHaveLength(2)
              await page.screenshot({ path: test.info().outputPath('people-merge.png') })
              await page.getByRole('button', { name: 'Cancel', exact: true }).click()
              expect(
                (await page.evaluate(() => window.api.speakerIdentity.listPersons())).data
              ).toHaveLength(2)
              await reviewMerge()
              await page.getByRole('button', { name: 'Confirm merge' }).click()
              await expect(page.getByRole('dialog', { name: 'Manage people' })).toBeHidden()
              if (await panes.isVisible())
                await panes.getByLabel('Transcript', { exact: true }).click()
              await open.click()
              await link.click()
              await expect(page.getByTestId('speaker-person-picker-linked')).toContainText(
                'Alex Smith'
              )
            }
            await page.getByTestId('speaker-person-picker-unlink').click()
            await expect(link).toHaveText('Link person')
            await expect(
              page.getByTestId('speakers-popover').getByText('Alex Morgan', { exact: true }).first()
            ).toBeVisible()
            for (const personId of [alex.id, duplicate.data!.id]) {
              expect(
                await page.evaluate((id) => window.api.speakerIdentity.listConsents(id), personId)
              ).toMatchObject({ success: true, data: [] })
            }
          }
          expect(
            await readdir(join(userDataDir, 'diarization', 'centroids')).catch(() => [])
          ).toEqual([])
        } finally {
          await closeRehearsal(app)
        }
      } finally {
        await rm(userDataDir, { recursive: true, force: true })
      }
    }
  )
}
