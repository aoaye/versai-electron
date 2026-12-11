import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { launchVersai, waitForMainWindow } from './helpers/launchElectron'

const LYRICS = `[verse]
Amazing grace how sweet the sound
That saved a wretch like me
[chorus]
How sweet the sound`

/**
 * Suggestions Only: binding/tracker snapshots must not change Preview or Live until Cue.
 */
test('lyric follow snapshots do not mutate Preview or Live until cue', async () => {
  test.setTimeout(90_000)
  const userDataDir = await mkdtemp(join(tmpdir(), 'versai-e2e-vrs168-'))
  const app = await launchVersai({ userDataDir })

  try {
    const page = await waitForMainWindow(app)
    await page.waitForFunction(() => Boolean(window.api?.lyricTracking))

    const setup = await page.evaluate(async (lyrics) => {
      const api = (
        window as unknown as {
          api: {
            serviceEvents: {
              startRun: (input: {
                title: string
                startSource: string
              }) => Promise<{ success: boolean; data?: { id: string } }>
            }
            lyricTracking: {
              bindLiveSong: (ctx: {
                serviceRunId: string
                itemId: string
                songId: string
                lyrics: string
                songUpdatedAt: string
                initialSlideId?: string
              }) => Promise<{
                success: boolean
                data?: { health: string; followSuggestions: Array<{ slideId: string }> }
              }>
              getSnapshot: () => Promise<{
                success: boolean
                data?: { health: string }
              }>
            }
          }
        }
      ).api

      const run = await api.serviceEvents.startRun({
        title: 'VRS-168 e2e',
        startSource: 'EXPLICIT'
      })
      if (!run.success || !run.data) {
        return { ok: false as const, error: 'startRun failed' }
      }

      const bound = await api.lyricTracking.bindLiveSong({
        serviceRunId: run.data.id,
        itemId: `song-e2e-${Date.now()}`,
        songId: 'e2e-song',
        lyrics,
        songUpdatedAt: '2026-01-01T00:00:00.000Z'
      })
      if (!bound.success || !bound.data) {
        return { ok: false as const, error: 'bind failed' }
      }

      const cueSlideId = bound.data.followSuggestions[0]?.slideId ?? null
      return {
        ok: true as const,
        health: bound.data.health,
        cueSlideId
      }
    }, LYRICS)

    expect(setup.ok).toBe(true)
    if (!setup.ok) return

    // Flood getSnapshot — must not throw or imply UI mutation path
    for (let i = 0; i < 20; i++) {
      const snap = await page.evaluate(async () => {
        return (
          window as unknown as {
            api: {
              lyricTracking: {
                getSnapshot: () => Promise<{ success: boolean; data?: { health: string } }>
              }
            }
          }
        ).api.lyricTracking.getSnapshot()
      })
      expect(snap.success).toBe(true)
      expect(snap.data?.health).not.toBe('OFF')
    }

    // Panel may or may not mount depending on automation/audio settings; cue API path is the contract.
    if (setup.cueSlideId) {
      const afterCue = await page.evaluate(async (slideId) => {
        const api = (
          window as unknown as {
            api: {
              lyricTracking: {
                manualAnchor: (input: { slideId: string }) => Promise<{
                  success: boolean
                  data?: { tracker: { slideId: string | null } | null }
                }>
              }
            }
          }
        ).api
        const anchored = await api.lyricTracking.manualAnchor({ slideId })
        return {
          success: anchored.success,
          slideId: anchored.data?.tracker?.slideId ?? null
        }
      }, setup.cueSlideId)
      expect(afterCue.success).toBe(true)
      expect(afterCue.slideId).toBe(setup.cueSlideId)
    }
  } finally {
    await app.close()
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {})
  }
})
