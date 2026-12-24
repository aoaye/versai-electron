import { buildLiveLogItems } from '../../src/shared/serviceReview/liveLog'
import { formatSongReportCsv } from '../../src/shared/serviceReview/recapAndExports'
import { test, expect, type Page } from '@playwright/test'
import type { ServiceEvent } from '../../src/shared/serviceEvents'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  setMainWindowSize,
  waitForMainWindow
} from './helpers/launchElectron'

type StoredFact = Pick<ServiceEvent, 'id' | 'sequence' | 'eventType' | 'payload'>

async function readEvents(page: Page, runId: string): Promise<StoredFact[]> {
  return page.evaluate(async (id) => {
    const response = await window.api.serviceEvents.list(id, {})
    if (!response.success || !response.data)
      throw new Error(response.error?.message ?? 'Could not list service events')
    return response.data.map(({ id, sequence, eventType, payload }) => ({
      id,
      sequence,
      eventType,
      payload
    }))
  }, runId)
}

test('service event stream survives start, live, end, and restart', async () => {
  test.setTimeout(120_000)

  const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-vrs161-'))
  const stamp = Date.now()
  const deckTitle = `VRS-161 Deck ${stamp}`
  const liveText = `VRS-161-live-${stamp}`
  let capturedRunId = ''
  let capturedEvents: Awaited<ReturnType<typeof readEvents>> = []

  try {
    const app = await launchVersai({ userDataDir })
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width: 1600, height: 900 })
      await dismissLaunchOverlay(page)

      await page.getByTestId('start-service').click()
      const start = page.getByRole('dialog')
      await start.getByRole('textbox', { name: 'Service title' }).fill(deckTitle)
      const record = start.getByRole('switch', { name: 'Also record audio' })
      if ((await record.getAttribute('aria-checked')) === 'true') await record.click()
      await start.getByTestId('service-start-confirm').click()
      await expect(page.getByTestId('service-elapsed')).toBeVisible()
      const started = await page.evaluate(() => window.api.serviceEvents.getOpenRun())
      expect(started.success).toBe(true)
      expect(started.data).toMatchObject({ status: 'ACTIVE', title: deckTitle })

      const created = await page.evaluate(
        async ({ id, title, text }) => {
          const now = new Date()
          return window.api.slides.create({
            id,
            title,
            category: 'General',
            content: JSON.stringify([{ id: `${id}-1`, text }]),
            createdAt: now,
            updatedAt: now
          })
        },
        { id: `e2e-vrs161-${stamp}`, title: deckTitle, text: liveText }
      )
      expect(created.success).toBe(true)

      await page.getByRole('button', { name: 'Show Media', exact: true }).click()
      await page.getByRole('button', { name: 'Slides' }).click()
      await expect(page.getByText(deckTitle, { exact: true })).toBeVisible({ timeout: 15_000 })
      await page.getByText(deckTitle, { exact: true }).dblclick()
      await expect(page.getByText(`Added "${deckTitle}" to Agenda`, { exact: true })).toBeVisible({
        timeout: 10_000
      })

      const output = page.getByTestId('workspace-panel-output-preview')
      await expect(output.getByTestId('preview-monitor-box')).toContainText(liveText)
      await output.getByRole('button', { name: 'Go Live', exact: true }).click()
      await expect(output.getByTestId('live-monitor-box')).toContainText(liveText)

      capturedRunId = started.data!.id
      await expect
        .poll(() => readEvents(page, capturedRunId))
        .toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              eventType: 'OPERATOR_ACTION',
              payload: expect.objectContaining({ action: 'take' })
            }),
            expect.objectContaining({
              eventType: 'AGENDA_ITEM_DISPLAYED',
              payload: expect.objectContaining({ title: deckTitle })
            }),
            expect.objectContaining({
              eventType: 'SLIDE_DISPLAYED',
              payload: expect.objectContaining({ textPreview: liveText })
            })
          ])
        )
      await page.getByTestId('end-service').click()
      await expect(page.getByTestId('service-elapsed')).toHaveCount(0)
      await expect
        .poll(async () => (await readEvents(page, capturedRunId)).map((row) => row.eventType))
        .toContain('SERVICE_ENDED')
      capturedEvents = await readEvents(page, capturedRunId)
      expect(capturedEvents[0].eventType).toBe('SERVICE_STARTED')
    } finally {
      await closeRehearsal(app)
    }

    const app2 = await launchVersai({ userDataDir })
    try {
      const page = await waitForMainWindow(app2)
      await dismissLaunchOverlay(page)

      const persisted = await readEvents(page, capturedRunId)
      expect(persisted.slice(0, capturedEvents.length)).toEqual(capturedEvents)
    } finally {
      await closeRehearsal(app2)
    }
  } finally {
    await rm(userDataDir, { recursive: true, force: true })
  }
})

test('unplanned songs from Library, Search and saved editor reach tracking and the service report', async () => {
  test.setTimeout(80000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await setMainWindowSize(page, app, { width: 1440, height: 800 })
    await dismissLaunchOverlay(page)
    const library = page.getByTestId('song-library-browser')
    const take = page.getByRole('button', { name: 'Go Live', exact: true }).first()
    await library.getByText('Amazing Grace', { exact: true }).first().click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('How sweet')
    await take.click()
    const prompt = page.getByRole('dialog', { name: 'Start service?' })
    const toggle = prompt.getByTestId('service-start-record-toggle')
    if ((await toggle.getAttribute('aria-checked')) === 'true') await toggle.click()
    await prompt.getByTestId('service-start-confirm').click()
    await expect(prompt).toBeHidden()
    const runId = await page.evaluate(
      async () => (await window.api.serviceEvents.getOpenRun()).data!.id
    )
    const assertSong = async (title: string, count: number): Promise<void> => {
      await expect
        .poll(async () =>
          page.evaluate(
            async ({ runId, title }) => {
              const tracking = (await window.api.lyricTracking!.getSnapshot()).data
              const events = (await window.api.serviceEvents.list(runId, {})).data ?? []
              return events.filter(
                (e) =>
                  e.eventType === 'SONG_STARTED' &&
                  'title' in e.payload &&
                  e.payload.title === title &&
                  e.payload.itemId === tracking?.itemId &&
                  tracking?.serviceRunId === runId &&
                  tracking.document?.slides[0]?.slideId === tracking.itemId + '-1' &&
                  tracking.tracker?.slideId === tracking.document.slides[0].slideId &&
                  tracking.document.slides[0].lineIds.length > 0
              ).length
            },
            { runId, title }
          )
        )
        .toBe(count)
    }
    await assertSong('Amazing Grace', 1)
    const tracked = page.locator('[data-lyric-highlight="tracked"]')
    await expect(tracked).toContainText('Tracked')
    await expect(tracked).toContainText('LIVE')
    await page.screenshot({ path: test.info().outputPath('tracked.png'), animations: 'disabled' })
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await expect(tracked).toBeVisible()
    await page.screenshot({
      path: test.info().outputPath('tracked-compact.png'),
      animations: 'disabled'
    })
    await setMainWindowSize(page, app, { width: 1440, height: 800 })
    await page.evaluate(() => window.api.lyricTracking.unbindLiveSong('review'))
    await expect(tracked).toHaveCount(0)
    await page.keyboard.press('Control+k')
    const input = page.getByLabel('Search workspace', { exact: true })
    await input.fill('song: Be Thou')
    await expect(page.getByText('Song · Eleanor Hull').first()).toBeVisible()
    await input.press('Shift+Enter')
    await assertSong('Be Thou My Vision', 1)
    await library.getByTitle('Edit song', { exact: true }).first().click()
    const preview = page.getByRole('button', { name: 'Send to Preview', exact: true })
    await expect(preview).toBeEnabled()
    await preview.click()
    await expect(page.getByTestId('preview-monitor-box')).toContainText('How sweet')
    await expect(page.getByTestId('live-monitor-box')).toContainText(/Be Thou/i)
    await take.click()
    await assertSong('Amazing Grace', 2)
    const events = await page.evaluate(
      async (id) => (await window.api.serviceEvents.list(id, {})).data!,
      runId
    )
    expect(buildLiveLogItems({ events }).map((e) => e.title)).toEqual([
      'Amazing Grace',
      'Be Thou My Vision',
      'Amazing Grace'
    ])
    expect(formatSongReportCsv(events)).toMatch(/Amazing Grace.*?,2,/)
  } finally {
    await closeRehearsal(app)
  }
})
