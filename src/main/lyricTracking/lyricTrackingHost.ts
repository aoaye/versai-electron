import {
  createLyricTrackingCoordinator,
  type InterpretedLyricTrackerEvent,
  type LyricTrackingCoordinator,
  type LyricTrackingSessionSnapshot
} from '../../shared/lyricTracking/coordinator'
import { createLexicalEvidenceMatcher } from '../../shared/lyricTracking/evidence'
import { normalizeMatchText } from '../../shared/lyricTracking/evidence/normalizeMatchText'
import type { ServiceEvent } from '../../shared/serviceEvents'
import type { StabilizedTranscriptSnapshot } from '../../shared/transcriptStabilization'
import type { VadEvent } from '../../shared/audioVad'
import * as serviceEventRepository from '../../db/repositories/serviceEventRepository'
import { getVadPipeline, type VadPipeline } from '../audio/vadPipeline'
import { getMainWindow } from '../windowManager'
import { SemanticLyricAdapter } from './semanticLyricAdapter'

let coordinator: LyricTrackingCoordinator | null = null
let semanticAdapter: SemanticLyricAdapter | null = null
let boundVad: VadPipeline | null = null
let unsubVad: (() => void) | null = null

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
    semanticAdapter = SemanticLyricAdapter.forActiveModel()
    coordinator = createLyricTrackingCoordinator({
      matcher: createLexicalEvidenceMatcher({
        config: { semanticEnabled: true },
        semanticAdapter
      }),
      persistInterpreted: persistInterpretedSafe,
      onSnapshot: (snapshot) => {
        if (snapshot.document) {
          const lines = Object.values(snapshot.document.linesById).map(
            (line) => normalizeMatchText(line.displayText, { maxTokens: 48 }).text
          )
          void semanticAdapter?.warmLines(lines)
        }
        broadcastSnapshot(snapshot)
      }
    })
  }
  if (!boundVad) {
    installVadLyricTrackingBridge()
  }
  return coordinator
}

export function installVadLyricTrackingBridge(vad: VadPipeline = getVadPipeline()): void {
  if (boundVad === vad) return
  unsubVad?.()
  boundVad = vad
  unsubVad = vad.subscribeEvents((event) => {
    feedLyricTrackingVadEvent(event)
  })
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

export function feedLyricTrackingVadEvent(event: VadEvent): void {
  if (!coordinator) return
  coordinator.ingestVadEvent(event)
}

export function getLyricTrackingDiagnostics(options?: {
  includeRawText?: boolean
}): ReturnType<LyricTrackingCoordinator['getDiagnostics']> {
  const diagnostics = getLyricTrackingCoordinator().getDiagnostics(options)
  return { ...diagnostics, embeddingCache: semanticAdapter?.getCacheStats() }
}

export function stopLyricTracking(reason = 'stopped'): void {
  getLyricTrackingCoordinator().stop(reason)
}

export function setLyricTrackingCoordinatorForTests(next: LyricTrackingCoordinator | null): void {
  if (next === null) {
    unsubVad?.()
    unsubVad = null
    boundVad = null
    semanticAdapter = null
  }
  coordinator = next
}
