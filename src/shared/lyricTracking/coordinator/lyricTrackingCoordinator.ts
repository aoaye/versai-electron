import {
  attachTrackingToFinalSlides,
  buildLyricsSlidesAndTracking
} from '../buildLyricTrackingDocument'
import { createLexicalEvidenceMatcher } from '../evidence/lexicalEvidenceMatcher'
import type { LyricEvidenceMatcher } from '../evidence/types'
import { createAdaptiveLyricTracker } from '../tracker/adaptiveLyricTracker'
import type { AdaptiveLyricTracker } from '../tracker/adaptiveLyricTracker'
import type { LyricTrackerPolicy } from '../tracker/policy'
import type { LyricTrackingDocument } from '../types'
import type { StabilizedTranscriptSnapshot } from '../../transcriptStabilization'
import type {
  OperatorActionPayload,
  ServiceEvent,
  SlideDisplayedPayload,
  SongBoundaryPayload
} from '../../serviceEvents'
import type { ProjectSlide } from '../../types'
import { BoundedQueue, CoalesceSlot } from './queues'
import {
  type InterpretedLyricTrackerEvent,
  type LyricFollowSuggestion,
  type LyricTrackingHealth,
  type LyricTrackingLiveSongContext,
  type LyricTrackingSessionSnapshot
} from './types'

export interface LyricTrackingCoordinatorOptions {
  matcher?: LyricEvidenceMatcher
  tracker?: AdaptiveLyricTracker
  policy?: Partial<LyricTrackerPolicy>
  maxFactualQueue?: number
  nowMs?: () => number
  /** Async persistence; failures must not throw into Live path. */
  persistInterpreted?: (event: InterpretedLyricTrackerEvent) => void | Promise<void>
  onSnapshot?: (snapshot: LyricTrackingSessionSnapshot) => void
}

type FactualWork =
  | { kind: 'song_started'; event: ServiceEvent; payload: SongBoundaryPayload }
  | { kind: 'song_ended'; event: ServiceEvent; payload: SongBoundaryPayload }
  | { kind: 'operator'; event: ServiceEvent; payload: OperatorActionPayload }
  | { kind: 'slide'; event: ServiceEvent; payload: SlideDisplayedPayload }
  | { kind: 'service_ended'; event: ServiceEvent }

const ANCHOR_ACTIONS = new Set(['take', 'next', 'previous', 'hot-take'])

/**
 * Single-session lyric tracking lifecycle (VRS-167).
 * Does not mutate Preview, Live, or presentation stores.
 */
export class LyricTrackingCoordinator {
  private readonly matcher: LyricEvidenceMatcher
  private readonly tracker: AdaptiveLyricTracker
  private readonly nowMs: () => number
  private readonly persistInterpreted?: LyricTrackingCoordinatorOptions['persistInterpreted']
  private readonly onSnapshot?: LyricTrackingCoordinatorOptions['onSnapshot']
  private readonly factualQueue: BoundedQueue<FactualWork>
  private readonly provisionalSlot = new CoalesceSlot<StabilizedTranscriptSnapshot>()
  private readonly committedQueue: BoundedQueue<StabilizedTranscriptSnapshot>

  private health: LyricTrackingHealth = 'OFF'
  private context: LyricTrackingLiveSongContext | null = null
  private document: LyricTrackingDocument | null = null
  private lastError: string | null = null
  private pendingOperator: { action: string; eventId: string; tMs: number } | null = null
  private draining = false
  /** Monotonic ms fed to the tracker (service-clock and wall-delta must not rewind). */
  private logicalMs = 0
  private bindWallMs = 0
  private lastPersistedKey: string | null = null

  constructor(options?: LyricTrackingCoordinatorOptions) {
    this.matcher = options?.matcher ?? createLexicalEvidenceMatcher()
    this.tracker = options?.tracker ?? createAdaptiveLyricTracker(options?.policy)
    this.nowMs = options?.nowMs ?? (() => Date.now())
    this.persistInterpreted = options?.persistInterpreted
    this.onSnapshot = options?.onSnapshot
    this.factualQueue = new BoundedQueue({ maxSize: options?.maxFactualQueue ?? 64 })
    this.committedQueue = new BoundedQueue({ maxSize: options?.maxFactualQueue ?? 64 })
  }

  getSnapshot(): LyricTrackingSessionSnapshot {
    return this.buildSnapshot()
  }

  queueStats(): {
    factual: number
    committed: number
    provisionalPending: boolean
    dropped: number
  } {
    return {
      factual: this.factualQueue.size(),
      committed: this.committedQueue.size(),
      provisionalPending: this.provisionalSlot.hasValue(),
      dropped: this.factualQueue.droppedCount() + this.committedQueue.droppedCount()
    }
  }

  /**
   * Bind Live song context from a command boundary (not Preview).
   */
  bindLiveSong(context: LyricTrackingLiveSongContext): LyricTrackingSessionSnapshot {
    this.clearQueuedWork()
    this.health = 'STARTING'
    this.lastError = null
    this.context = context
    this.pendingOperator = null
    this.bindWallMs = this.nowMs()
    this.lastPersistedKey = null
    // Keep logicalMs monotonic across rebinds so tracker reset is not ignored as OOO.

    try {
      const built = buildLyricsSlidesAndTracking({
        lyrics: context.lyrics,
        idPrefix: context.itemId,
        songId: context.songId,
        songUpdatedAt: context.songUpdatedAt
      })
      if (context.slides && context.slides.length > 0) {
        const finalSlides = context.slides.map(
          (slide): ProjectSlide => ({
            id: slide.id,
            text: slide.text ?? '',
            sourceSlideId: slide.sourceSlideId,
            pageIndex: slide.pageIndex,
            pageCount: slide.pageCount
          })
        )
        this.document = attachTrackingToFinalSlides(
          built.document,
          built.logicalSlideMaps,
          finalSlides,
          built.document.linesById
        )
      } else {
        this.document = built.document
      }
      if (context.sourceRevision && context.sourceRevision !== this.document.sourceRevision) {
        this.health = 'DEGRADED'
        this.lastError = 'Lyric revision mismatch; using derived document revision'
      }
      this.matcher.invalidateCache()
      this.tracker.bindDocument(this.document)
      const resetMs = this.advanceMs(this.logicalMs + 1)
      this.tracker.apply({
        type: 'reset',
        tMs: resetMs,
        sourceRevision: this.document.sourceRevision
      })
      if (context.initialSlideId) {
        const tMs = this.advanceMs(resetMs + 1)
        this.tracker.apply({
          type: 'manual_anchor',
          tMs,
          slideId: context.initialSlideId
        })
      }
      this.health = this.health === 'DEGRADED' ? 'DEGRADED' : 'ACTIVE'
    } catch (error) {
      this.health = 'ERROR'
      this.lastError = error instanceof Error ? error.message : String(error)
      this.document = null
    }

    return this.publish()
  }

  unbindLiveSong(reason = 'unbind'): LyricTrackingSessionSnapshot {
    if (this.context) {
      this.tracker.apply({ type: 'end_song', tMs: this.advanceMs(this.logicalMs + 1) })
    }
    this.clearQueuedWork()
    this.context = null
    this.document = null
    this.pendingOperator = null
    this.health = 'OFF'
    this.lastError = reason === 'unbind' ? null : reason
    this.logicalMs = 0
    this.lastPersistedKey = null
    return this.publish()
  }

  ingestFactualEvent(event: ServiceEvent): void {
    if (event.dataLevel === 'INTERPRETED' || event.dataLevel === 'SYNTHESIZED') {
      return
    }

    switch (event.eventType) {
      case 'SONG_STARTED':
        this.factualQueue.push({
          kind: 'song_started',
          event,
          payload: event.payload as SongBoundaryPayload
        })
        break
      case 'SONG_ENDED':
        this.factualQueue.push({
          kind: 'song_ended',
          event,
          payload: event.payload as SongBoundaryPayload
        })
        break
      case 'OPERATOR_ACTION':
        this.factualQueue.push({
          kind: 'operator',
          event,
          payload: event.payload as OperatorActionPayload
        })
        break
      case 'SLIDE_DISPLAYED':
        this.factualQueue.push({
          kind: 'slide',
          event,
          payload: event.payload as SlideDisplayedPayload
        })
        break
      case 'SERVICE_ENDED':
        this.factualQueue.push({ kind: 'service_ended', event })
        break
      default:
        break
    }

    this.drain()
  }

  ingestTranscript(snapshot: StabilizedTranscriptSnapshot): void {
    if (this.health !== 'ACTIVE' && this.health !== 'DEGRADED') return
    if (!this.document || !this.context) return

    if (snapshot.revision) {
      this.committedQueue.push(snapshot)
    } else {
      this.provisionalSlot.set(snapshot)
    }
    this.drain()
  }

  stop(reason = 'stopped'): LyricTrackingSessionSnapshot {
    return this.unbindLiveSong(reason)
  }

  /**
   * Operator re-anchor without mutating Preview or Live (VRS-168).
   */
  manualAnchor(input: {
    slideId: string
    sourceRevision?: string
    occurrenceId?: string
    lineId?: string
  }): LyricTrackingSessionSnapshot {
    if (!this.context || !this.document) return this.publish()
    if (this.health === 'OFF' || this.health === 'ERROR') return this.publish()
    if (input.sourceRevision && input.sourceRevision !== this.document.sourceRevision) {
      this.health = 'DEGRADED'
      this.lastError = 'Re-anchor revision mismatch'
      return this.publish()
    }

    const tMs = this.advanceMs(this.logicalMs + 1)
    const result = this.tracker.apply({
      type: 'manual_anchor',
      tMs,
      slideId: input.slideId,
      occurrenceId: input.occurrenceId,
      lineId: input.lineId
    })
    this.publish()
    this.queueInterpreted('LYRIC_TRACKER_STATE_CHANGED', result.snapshot.confidence, [
      'manual-anchor-ipc'
    ])
    if (result.snapshot.mode === 'TRACKING') {
      this.queueInterpreted('SONG_POSITION_INFERRED', result.snapshot.confidence, [
        'manual-anchor-ipc'
      ])
    }
    return this.getSnapshot()
  }

  /** Soft failure — keep session bound but mark health DEGRADED. */
  degrade(reason: string): LyricTrackingSessionSnapshot {
    if (this.health === 'OFF') return this.publish()
    this.health = 'DEGRADED'
    this.lastError = reason
    return this.publish()
  }

  private drain(): void {
    if (this.draining) return
    this.draining = true
    try {
      for (const work of this.factualQueue.drain()) {
        this.handleFactual(work)
      }

      for (const committed of this.committedQueue.drain()) {
        this.applyTranscript(committed)
      }

      const provisional = this.provisionalSlot.take()
      if (provisional) {
        this.applyTranscript(provisional)
      }
    } finally {
      this.draining = false
    }
  }

  private handleFactual(work: FactualWork): void {
    switch (work.kind) {
      case 'service_ended':
        this.unbindLiveSong('service_ended')
        return
      case 'song_ended':
        if (this.context && work.payload.itemId === this.context.itemId) {
          this.unbindLiveSong('song_ended')
        }
        return
      case 'song_started':
        // Binding requires lyrics from the Live command path; factual event alone cannot start.
        return
      case 'operator': {
        if (!this.context) return
        if (!ANCHOR_ACTIONS.has(work.payload.action)) return
        this.pendingOperator = {
          action: work.payload.action,
          eventId: work.event.id,
          tMs: work.event.startMs
        }
        return
      }
      case 'slide': {
        if (!this.context || !this.document) return
        if (work.payload.itemId && work.payload.itemId !== this.context.itemId) return
        if (!this.pendingOperator) return

        const sourceIds = [this.pendingOperator.eventId, work.event.id]
        this.pendingOperator = null
        const tMs = this.advanceMs(work.event.startMs)
        const result = this.tracker.apply({
          type: 'manual_anchor',
          tMs,
          slideId: work.payload.slideId
        })
        this.publish()
        this.queueInterpreted('LYRIC_TRACKER_STATE_CHANGED', result.snapshot.confidence, sourceIds)
        if (result.snapshot.mode === 'TRACKING') {
          this.queueInterpreted('SONG_POSITION_INFERRED', result.snapshot.confidence, sourceIds)
        }
        return
      }
      default:
        return
    }
  }

  private applyTranscript(snapshot: StabilizedTranscriptSnapshot): void {
    if (!this.document || !this.context) return
    if (this.health !== 'ACTIVE' && this.health !== 'DEGRADED') return

    const wallDelta = Math.max(0, this.nowMs() - this.bindWallMs)
    const tMs = this.advanceMs(Math.max(this.logicalMs + 1, wallDelta))
    const trackerSnap = this.tracker.getSnapshot()
    const anchorLineId = trackerSnap.lineId ?? trackerSnap.lastConfidentAnchor?.lineId

    let evidence = this.matcher.match(
      {
        committedText: snapshot.retrieval.committedText,
        provisionalTail: snapshot.display.provisionalTail,
        tMs
      },
      this.document,
      {
        mode: 'local',
        anchorLineId: anchorLineId ?? undefined,
        neighbourhoodRadius: 8,
        maxCandidates: 32
      }
    )

    const top = evidence[0]
    if (
      !top ||
      top.contentScore < 0.25 ||
      trackerSnap.mode === 'REACQUIRING' ||
      trackerSnap.mode === 'IDLE' ||
      trackerSnap.mode === 'UNCERTAIN'
    ) {
      evidence = this.matcher.match(
        {
          committedText: snapshot.retrieval.committedText,
          provisionalTail: snapshot.display.provisionalTail,
          tMs
        },
        this.document,
        { mode: 'global', maxCandidates: 64 }
      )
    }

    const result = this.tracker.apply({ type: 'evidence', tMs, evidence })
    this.publish()
    this.queueInterpreted('LYRIC_TRACKER_STATE_CHANGED', result.snapshot.confidence, [])
    if (result.snapshot.mode === 'TRACKING' && result.transition) {
      this.queueInterpreted('SONG_POSITION_INFERRED', result.snapshot.confidence, [])
    }
  }

  private clearQueuedWork(): void {
    this.factualQueue.drain()
    this.committedQueue.drain()
    this.provisionalSlot.take()
  }

  private advanceMs(preferredMs: number): number {
    const tMs = preferredMs >= this.logicalMs ? preferredMs : this.logicalMs
    this.logicalMs = tMs
    return tMs
  }

  private queueInterpreted(
    eventType: InterpretedLyricTrackerEvent['eventType'],
    confidence: number,
    sourceEventIds: string[]
  ): void {
    if (!this.context || !this.persistInterpreted) return
    const snap = this.tracker.getSnapshot()
    if (eventType === 'LYRIC_TRACKER_STATE_CHANGED') {
      const key = `${snap.mode}|${snap.slideId}|${snap.lineId}|${snap.transitionReason}`
      if (key === this.lastPersistedKey) return
      this.lastPersistedKey = key
    }
    const event: InterpretedLyricTrackerEvent = {
      eventType,
      serviceRunId: this.context.serviceRunId,
      confidence,
      policyVersion: snap.policyVersion,
      sourceEventIds,
      occurrenceId: snap.occurrenceId,
      slideId: snap.slideId,
      lineId: snap.lineId,
      mode: snap.mode,
      itemId: this.context.itemId,
      songId: this.context.songId
    }
    try {
      void Promise.resolve(this.persistInterpreted(event)).catch(() => {
        // Persistence must never stop in-memory tracking.
      })
    } catch {
      // ignore
    }
  }

  private buildFollowSuggestions(): LyricFollowSuggestion[] {
    if (!this.document || this.health === 'OFF') return []
    const snap = this.tracker.getSnapshot()
    const out: LyricFollowSuggestion[] = []
    const seen = new Set<string>()

    const pushOccurrence = (
      occurrenceId: string,
      score: number,
      kind: LyricFollowSuggestion['kind'],
      preferredSlideId?: string | null
    ): void => {
      if (seen.has(occurrenceId)) return
      const occ = this.document!.occurrencesById[occurrenceId]
      if (!occ) return
      const def = this.document!.definitionsById[occ.definitionId]
      const slides = this.document!.slides.filter((s) => s.occurrenceId === occurrenceId)
      const slide =
        (preferredSlideId ? slides.find((s) => s.slideId === preferredSlideId) : undefined) ??
        slides[0]
      if (!slide) return
      const lineId = slide.lineIds[0]
      const line = lineId ? this.document!.linesById[lineId] : undefined
      const occurrenceLabel =
        typeof occ.occurrenceIndex === 'number'
          ? `${occ.label || def?.label || occ.type} #${occ.occurrenceIndex + 1}`
          : occ.label || def?.label || occ.type
      out.push({
        slideId: slide.slideId,
        occurrenceId,
        sectionLabel: occ.label || def?.label || occ.type,
        occurrenceLabel,
        linePreview: (line?.displayText ?? '').slice(0, 80),
        score,
        kind
      })
      seen.add(occurrenceId)
    }

    if (snap.mode === 'TRACKING' && snap.occurrenceId) {
      pushOccurrence(snap.occurrenceId, snap.confidence, 'current', snap.slideId)
    }

    for (const predicted of snap.predictedNext.slice(0, 3)) {
      pushOccurrence(predicted.occurrenceId, predicted.score, 'alternative')
    }

    return out
  }

  private buildSnapshot(): LyricTrackingSessionSnapshot {
    return {
      health: this.health,
      serviceRunId: this.context?.serviceRunId ?? null,
      itemId: this.context?.itemId ?? null,
      songId: this.context?.songId ?? null,
      sourceRevision: this.document?.sourceRevision ?? null,
      tracker: this.health === 'OFF' ? null : this.tracker.getSnapshot(),
      followSuggestions: this.buildFollowSuggestions(),
      lastError: this.lastError,
      policyVersion: this.tracker.getSnapshot().policyVersion,
      updatedAtMs: this.nowMs()
    }
  }

  private publish(): LyricTrackingSessionSnapshot {
    const snapshot = this.buildSnapshot()
    this.onSnapshot?.(snapshot)
    return snapshot
  }
}

export function createLyricTrackingCoordinator(
  options?: LyricTrackingCoordinatorOptions
): LyricTrackingCoordinator {
  return new LyricTrackingCoordinator(options)
}
