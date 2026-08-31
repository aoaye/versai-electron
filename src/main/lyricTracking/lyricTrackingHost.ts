import {
  createLyricTrackingCoordinator,
  type InterpretedLyricTrackerEvent,
  type LyricTrackingCoordinator,
  type LyricTrackingSessionSnapshot
} from '../../shared/lyricTracking/coordinator'
import type { ServiceEvent } from '../../shared/serviceEvents'
import type { StabilizedTranscriptSnapshot } from '../../shared/transcriptStabilization'
import * as serviceEventRepository from '../../db/repositories/serviceEventRepository'
import { getMainWindow } from '../windowManager'

let coordinator: LyricTrackingCoordinator | null = null

function broadcastSnapshot(snapshot: LyricTrackingSessionSnapshot): void {
  const main = getMainWindow()
  if (main && !main.isDestroyed() && typeof main.webContents?.send === 'function') {
    main.webContents.send('lyricTracking:snapshot', snapshot)
  }
}

async function persistInterpretedSafe(event: InterpretedLyricTrackerEvent): Promise<void> {
  try {
    await serviceEventRepository.append(event.serviceRunId, {
      eventType: event.eventType,
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      confidence: event.confidence,
      payload: {
        payloadVersion: 1,
        mode: event.mode,
        policyVersion: event.policyVersion,
        sourceEventIds: event.sourceEventIds,
        occurrenceId: event.occurrenceId,
        slideId: event.slideId,
        lineId: event.lineId,
        itemId: event.itemId,
        songId: event.songId
      }
    })
  } catch {
    // Persistence must never stop in-memory tracking or block Live.
  }
}

export function getLyricTrackingCoordinator(): LyricTrackingCoordinator {
  if (!coordinator) {
    coordinator = createLyricTrackingCoordinator({
      persistInterpreted: persistInterpretedSafe,
      onSnapshot: broadcastSnapshot
    })
  }
  return coordinator
}

export function feedLyricTrackingFactual(events: readonly ServiceEvent[]): void {
  const c = getLyricTrackingCoordinator()
  for (const event of events) {
    c.ingestFactualEvent(event)
  }
}

export function feedLyricTrackingTranscript(snapshot: StabilizedTranscriptSnapshot): void {
  getLyricTrackingCoordinator().ingestTranscript(snapshot)
}

export function stopLyricTracking(reason = 'stopped'): void {
  getLyricTrackingCoordinator().stop(reason)
}

export function setLyricTrackingCoordinatorForTests(next: LyricTrackingCoordinator | null): void {
  coordinator = next
}
