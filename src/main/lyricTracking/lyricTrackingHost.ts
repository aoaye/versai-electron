import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import {
  createLyricTrackingCoordinator,
  type InterpretedLyricTrackerEvent,
  type LyricTrackingCoordinator,
  type LyricTrackingLiveSongContext,
  type LyricTrackingSessionSnapshot
} from '../../shared/lyricTracking/coordinator'
import { createLexicalEvidenceMatcher } from '../../shared/lyricTracking/evidence'
import { normalizeMatchText } from '../../shared/lyricTracking/evidence/normalizeMatchText'
import type { ServiceEvent } from '../../shared/serviceEvents'
import type { StabilizedTranscriptSnapshot } from '../../shared/transcriptStabilization'
import type { VadEvent } from '../../shared/audioVad'
import * as serviceEventRepository from '../../db/repositories/serviceEventRepository'
import { getVadPipeline, type VadPipeline } from '../audio/vadPipeline'
import { asrPackDirectory, resolveAsrPackRoot } from '../transcription/packInstaller'
import { ParakeetOfflineDecoder } from '../transcription/parakeetOfflineDecoder'
import { getTranscriptionHost } from '../transcription/transcriptionHost'
import {
  WorshipFollowFeed,
  type WorshipFollowDecoder,
  type WorshipFollowFeedStats
} from '../transcription/worshipFollowFeed'
import { getMainWindow } from '../windowManager'
import { SemanticLyricAdapter } from './semanticLyricAdapter'

let coordinator: LyricTrackingCoordinator | null = null
let semanticAdapter: SemanticLyricAdapter | null = null
let worshipFeed: WorshipFollowFeed | null = null
let testWorshipDecoder: WorshipFollowDecoder | null | undefined
let boundVad: VadPipeline | null = null
let unsubVad: (() => void) | null = null
let unsubRawPcm: (() => void) | null = null

function resolveParakeetPackDir(): string | null {
  try {
    const userData = app.getPath('userData')
    return asrPackDirectory(resolveAsrPackRoot(userData), 'parakeet-tdt-en')
  } catch {
    return null
  }
}

function hasParakeetPackFiles(): boolean {
  const dir = resolveParakeetPackDir()
  if (!dir) return false
  return (
    existsSync(join(dir, 'encoder.int8.onnx')) &&
    existsSync(join(dir, 'decoder.int8.onnx')) &&
    existsSync(join(dir, 'joiner.int8.onnx')) &&
    existsSync(join(dir, 'tokens.txt'))
  )
}

function getOrCreateWorshipFeed(target: LyricTrackingCoordinator): WorshipFollowFeed {
  if (!worshipFeed) {
    worshipFeed = new WorshipFollowFeed({
      decoder: testWorshipDecoder,
      isAvailable:
        testWorshipDecoder !== undefined
          ? () => Boolean(testWorshipDecoder?.isAvailable())
          : () => hasParakeetPackFiles(),
      createDecoder: () => {
        if (testWorshipDecoder !== undefined) return testWorshipDecoder
        const dir = resolveParakeetPackDir()
        return dir ? new ParakeetOfflineDecoder(dir) : null
      },
      onWindow: (window) => {
        target.ingestTranscriptWindow(window)
      },
      onUnavailable: () => {
        getTranscriptionHost().setCapturePaused(false)
      }
    })
  }
  return worshipFeed
}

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
        config: { semanticEnabled: true, slideBagEnabled: true },
        semanticAdapter
      }),
      policy: {
        crossSectionConfirmWindows: 2,
        crossSectionFastConfidence: 0.72
      },
      localScopeMinConfidence: 0.55,
      localFallbackMinScore: 0.4,
      persistInterpreted: persistInterpretedSafe,
      onSongBound: (context, document) => {
        const lines = Object.values(document.linesById)
          .map((line) => normalizeMatchText(line.displayText, { maxTokens: 48 }).text)
          .filter(Boolean)
        const txHost = getTranscriptionHost()
        void txHost.enterSongContext(lines, context.title)
        const feed = getOrCreateWorshipFeed(coordinator!)
        if (feed.start()) {
          txHost.setCapturePaused(true)
        }
      },
      onSongUnbound: () => {
        worshipFeed?.stop()
        const txHost = getTranscriptionHost()
        txHost.setCapturePaused(false)
        void txHost.exitSongContext()
      },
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
  unsubRawPcm?.()
  boundVad = vad
  unsubVad = vad.subscribeEvents((event) => {
    feedLyricTrackingVadEvent(event)
  })
  unsubRawPcm = vad.subscribeRawPcm((pcm16, timing) => {
    if (worshipFeed?.isActive()) {
      worshipFeed.pushPcm16(pcm16, timing)
    }
  })
}

// Keep just the current operator-confirmed song while following is off. Speaker
// memory still needs to know this is music and stage chords stay independent.
let liveSong: LyricTrackingLiveSongContext | null = null
export function isLiveSongActive(): boolean {
  return liveSong !== null || coordinator?.getSnapshot().itemId != null
}
export function bindTrackingSong(
  context: LyricTrackingLiveSongContext,
  enabled: boolean
): LyricTrackingSessionSnapshot {
  liveSong = context
  const tracker = getLyricTrackingCoordinator()
  return enabled ? tracker.bindLiveSong(context) : tracker.unbindLiveSong()
}
export function setLyricTrackingEnabled(enabled: boolean): void {
  if (!enabled) coordinator?.unbindLiveSong()
  else if (liveSong && !coordinator?.getSnapshot().itemId)
    getLyricTrackingCoordinator().bindLiveSong(liveSong)
}

export function feedLyricTrackingFactual(events: readonly ServiceEvent[]): void {
  const c = getLyricTrackingCoordinator()
  for (const event of events) {
    if (
      liveSong &&
      event.serviceRunId === liveSong.serviceRunId &&
      event.dataLevel !== 'INTERPRETED' &&
      event.dataLevel !== 'SYNTHESIZED'
    ) {
      if (
        event.eventType === 'SERVICE_ENDED' ||
        (event.eventType === 'SONG_ENDED' &&
          'itemId' in event.payload &&
          event.payload.itemId === liveSong.itemId)
      )
        liveSong = null
      else if (
        event.eventType === 'SLIDE_DISPLAYED' &&
        'slideId' in event.payload &&
        typeof event.payload.slideId === 'string' &&
        'itemId' in event.payload &&
        event.payload.itemId === liveSong.itemId
      ) {
        liveSong = { ...liveSong, initialSlideId: event.payload.slideId }
      }
    }
    c.ingestFactualEvent(event)
  }
}

export function feedLyricTrackingTranscript(snapshot: StabilizedTranscriptSnapshot): void {
  if (worshipFeed?.isActive()) return
  getLyricTrackingCoordinator().ingestTranscript(snapshot)
}

export function getWorshipFollowFeedStats(): WorshipFollowFeedStats | null {
  return worshipFeed?.getStats() ?? null
}

export function setWorshipFollowDecoderForTests(
  decoder: WorshipFollowDecoder | null | undefined
): void {
  testWorshipDecoder = decoder
  worshipFeed?.dispose()
  worshipFeed = null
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
  liveSong = null
  getLyricTrackingCoordinator().stop(reason)
}

export function setLyricTrackingCoordinatorForTests(next: LyricTrackingCoordinator | null): void {
  liveSong = null
  if (next === null) {
    unsubVad?.()
    unsubVad = null
    unsubRawPcm?.()
    unsubRawPcm = null
    boundVad = null
    semanticAdapter = null
    worshipFeed?.dispose()
    worshipFeed = null
  }
  coordinator = next
}
