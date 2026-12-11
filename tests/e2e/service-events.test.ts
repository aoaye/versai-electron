import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('service event stream survives start, live, end, and restart', async () => {
  test.setTimeout(120_000)

  const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-vrs161-'))
  const stamp = Date.now()
  const deckTitle = `VRS-161 Deck ${stamp}`
  const liveText = `VRS-161-live-${stamp}`
  let capturedRunId = ''
  let capturedTypes: string[] = []

  try {
    const app = await launchVersai({ userDataDir })
    try {
      const page = await waitForMainWindow(app)
      await page.setViewportSize({ width: 1600, height: 900 })
      await dismissLaunchOverlay(page)

      await page.getByTestId('start-service').click()
      const start = page.getByRole('dialog')
      const record = start.getByRole('switch', { name: 'Also record audio' })
      if ((await record.getAttribute('aria-checked')) === 'true') await record.click()
      await start.getByTestId('service-start-confirm').click()
      await expect(page.getByTestId('service-elapsed')).toBeVisible()
      const started = await page.evaluate(() => window.api.serviceEvents.getOpenRun())
      expect(started.success).toBe(true)
      expect(started.data?.status).toBe('ACTIVE')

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

      await page.getByRole('button', { name: 'Slides' }).click()
      await expect(page.getByText(deckTitle, { exact: true })).toBeVisible({ timeout: 15_000 })
      await page.getByText(deckTitle, { exact: true }).dblclick()
      await expect(page.getByText(`Added "${deckTitle}" to Agenda`, { exact: true })).toBeVisible({
        timeout: 10_000
      })

      await page.getByText('Go Live', { exact: true }).first().click()

      await expect
        .poll(
          async () => {
            const listed = await page.evaluate(async (runId) => {
              const res = await window.api.serviceEvents.list(runId, {})
              return res.success ? (res.data?.map((e) => e.eventType) ?? []) : []
            }, started.data!.id)
            return listed.includes('OPERATOR_ACTION')
          },
          { timeout: 15_000 }
        )
        .toBe(true)

      const snapshot = await page.evaluate(async (runId) => {
        const listed = await window.api.serviceEvents.list(runId, {})
        if (!listed.success || !listed.data) {
          return { ok: false as const, reason: listed.error?.message ?? 'list failed' }
        }
        return {
          ok: true as const,
          runId,
          types: listed.data.map((e) => e.eventType)
        }
      }, started.data!.id)
      expect(snapshot.ok).toBe(true)
      if (!snapshot.ok) throw new Error(snapshot.reason)
      capturedRunId = snapshot.runId
      capturedTypes = snapshot.types
      expect(capturedTypes[0]).toBe('SERVICE_STARTED')
      expect(capturedTypes).toContain('OPERATOR_ACTION')

      await page.getByTestId('end-service').click()
      await expect(page.getByTestId('service-elapsed')).toHaveCount(0)
    } finally {
      await closeRehearsal(app)
    }

    const app2 = await launchVersai({ userDataDir })
    try {
      const page = await waitForMainWindow(app2)
      await dismissLaunchOverlay(page)

      const afterRestart = await page.evaluate(async (runId) => {
        const listed = await window.api.serviceEvents.list(runId, {})
        if (!listed.success || !listed.data) {
          return { ok: false as const, reason: listed.error?.message ?? 'list failed' }
        }
        return {
          ok: true as const,
          types: listed.data.map((e) => e.eventType)
        }
      }, capturedRunId)

      expect(afterRestart.ok).toBe(true)
      if (!afterRestart.ok) throw new Error(afterRestart.reason)
      expect(afterRestart.types[0]).toBe('SERVICE_STARTED')
      expect(afterRestart.types[afterRestart.types.length - 1]).toBe('SERVICE_ENDED')
      expect(afterRestart.types).toEqual(expect.arrayContaining(capturedTypes))
    } finally {
      await closeRehearsal(app2)
    }
  } finally {
    await rm(userDataDir, { recursive: true, force: true })
  }
})
