jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => null
}))

import { VadPipeline } from '../../../src/main/audio/vadPipeline'
import {
  feedLyricTrackingFactual,
  feedLyricTrackingTranscript,
  getLyricTrackingCoordinator,
  installVadLyricTrackingBridge,
  setLyricTrackingCoordinatorForTests
} from '../../../src/main/lyricTracking/lyricTrackingHost'
import type { ServiceEvent } from '../../../src/shared/serviceEvents'

describe('VAD -> LyricTracking INSTRUMENTAL bridge (AI-06)', () => {
  afterEach(() => {
    jest.useRealTimers()
    setLyricTrackingCoordinatorForTests(null)
  })

  it('transitions to INSTRUMENTAL on sustained silence and back to TRACKING on speechStart', async () => {
    jest.useFakeTimers()
    const vad = new VadPipeline()
    const coordinator = getLyricTrackingCoordinator()
    installVadLyricTrackingBridge(vad)

    coordinator.bindLiveSong({
      itemId: 'item-1',
      songId: 'song-1',
      title: 'Amazing Grace',
      lyrics: 'Amazing grace how sweet the sound\nThat saved a wretch like me'
    })

    const songEvent: ServiceEvent = {
      id: 'ev-1',
      serviceRunId: 'run-1',
      eventType: 'SONG_STARTED',
      dataLevel: 'FACTUAL',
      source: 'OPERATOR',
      confidence: 1,
      occurredAt: new Date().toISOString(),
      payload: {
        itemId: 'item-1',
        songId: 'song-1',
        title: 'Amazing Grace',
        lyrics: 'Amazing grace how sweet the sound\nThat saved a wretch like me'
      }
    } as unknown as ServiceEvent

    feedLyricTrackingFactual([songEvent])
    feedLyricTrackingTranscript({
      display: { committedText: 'Amazing grace how sweet the sound', provisionalTail: '' },
      retrieval: { committedText: 'Amazing grace how sweet the sound' },
      revision: { previousCommitted: '', committedText: 'Amazing grace how sweet the sound' },
      policyId: 'streaming-direct'
    })
    expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')

    // Emit speechStart then speechEnd on the VAD pipeline and advance past 2500ms silence delay
    const listeners = (vad as unknown as { eventListeners: Set<(e: unknown) => void> })
      .eventListeners
    for (const cb of listeners) {
      cb({
        type: 'speechEnd',
        audioTimeMs: 3000,
        wallTimeMs: Date.now(),
        backend: 'energy',
        reason: 'vad'
      })
    }
    jest.advanceTimersByTime(2200)
    expect(coordinator.getSnapshot().tracker?.mode).toBe('TRACKING')
    jest.advanceTimersByTime(300)
    expect(coordinator.getSnapshot().tracker?.mode).toBe('INSTRUMENTAL')

    for (const cb of listeners) {
      cb({
        type: 'speechStart',
        audioTimeMs: 6000,
        wallTimeMs: Date.now(),
        backend: 'energy',
        reason: 'vad'
      })
    }
    expect(coordinator.getSnapshot().tracker?.mode).toBe('REACQUIRING')
  })
})
