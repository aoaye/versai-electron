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
