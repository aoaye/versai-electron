import { parseLyricsIntoSections } from '../../lyrics/parseLyricsIntoSections'
import {
  attachTrackingToFinalSlides,
  buildLyricsSlidesAndTracking
} from '../buildLyricTrackingDocument'
import { createLexicalEvidenceMatcher } from '../evidence/lexicalEvidenceMatcher'
import { normalizeMatchText } from '../evidence/normalizeMatchText'
import type { LyricEvidenceMatcher, TranscriptWindow } from '../evidence/types'
import { createAdaptiveLyricTracker } from '../tracker/adaptiveLyricTracker'
import type { AdaptiveLyricTracker } from '../tracker/adaptiveLyricTracker'
import type { LyricTrackerPolicy } from '../tracker/policy'
import type { LyricTrackingDocument } from '../types'
import type { VadEvent } from '../../audioVad'
import type { StabilizedTranscriptSnapshot } from '../../transcriptStabilization'
import type {
  OperatorActionPayload,
  ServiceEvent,
  SlideDisplayedPayload,
  SongBoundaryPayload
} from '../../serviceEvents'
import type { ProjectSlide } from '../../types'
import { toLyricTrackingDocument } from '../../songModel/toLyricTrackingDocument'
import type { PersistedSongStructure } from '../../songModel/types'
import { BoundedQueue, CoalesceSlot } from './queues'
import {
  buildLyricDiagnosticsExport,
  LyricDiagnosticRingBuffer,
  percentile,
  type LyricDiagnosticTrace,
  type LyricDiagnosticsSnapshot
} from '../diagnostics'
import {
  type InterpretedLyricTrackerEvent,
  type LyricFollowSuggestion,
  type LyricTrackingHealth,
  type LyricTrackingLiveSongContext,
  type LyricTrackingSessionSnapshot
} from './types'

// VRS-449. Measured from the speechEnd event, after the detector hangover.
export const DEFAULT_INSTRUMENTAL_SILENCE_DELAY_MS = 2500

export interface LyricTrackingCoordinatorOptions {
  matcher?: LyricEvidenceMatcher
  tracker?: AdaptiveLyricTracker
  policy?: Partial<LyricTrackerPolicy>
  maxFactualQueue?: number
  nowMs?: () => number
  /** Minimum sustained VAD silence before entering INSTRUMENTAL (ms). */
  instrumentalSilenceDelayMs?: number
  /** Minimum tracker confidence before local-only scope is tried first. Default 0. */
  localScopeMinConfidence?: number
  /** Minimum local top contentScore before falling back to global scope. Default 0.25. */
  localFallbackMinScore?: number
  /** Async persistence; failures must not throw into Live path. */
  persistInterpreted?: (event: InterpretedLyricTrackerEvent) => void | Promise<void>
  onSnapshot?: (snapshot: LyricTrackingSessionSnapshot) => void
  onSongBound?: (context: LyricTrackingLiveSongContext, document: LyricTrackingDocument) => void
  onSongUnbound?: (reason: string) => void
}

type FactualWork =
  | { kind: 'song_started'; event: ServiceEvent; payload: SongBoundaryPayload }
  | { kind: 'song_ended'; event: ServiceEvent; payload: SongBoundaryPayload }
  | { kind: 'operator'; event: ServiceEvent; payload: OperatorActionPayload }
  | { kind: 'slide'; event: ServiceEvent; payload: SlideDisplayedPayload }
  | { kind: 'service_ended'; event: ServiceEvent }

const ANCHOR_ACTIONS = new Set(['take', 'next', 'previous', 'hot-take'])
const RECENT_COMMIT_LIMIT = 3
const EARLY_CUE_PREFIX_WORDS = 3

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
  private readonly instrumentalSilenceDelayMs: number
  private readonly localScopeMinConfidence: number
  private readonly localFallbackMinScore: number
  private readonly onSongBound?: (
    context: LyricTrackingLiveSongContext,
    document: LyricTrackingDocument
  ) => void
  private readonly onSongUnbound?: (reason: string) => void
  private readonly factualQueue: BoundedQueue<FactualWork>
  private readonly vadQueue: BoundedQueue<VadEvent>
  private readonly provisionalSlot = new CoalesceSlot<StabilizedTranscriptSnapshot>()
  private readonly windowSlot = new CoalesceSlot<TranscriptWindow>()
  private readonly committedQueue: BoundedQueue<StabilizedTranscriptSnapshot>

  private health: LyricTrackingHealth = 'OFF'
  private context: LyricTrackingLiveSongContext | null = null
  private document: LyricTrackingDocument | null = null
  private lastError: string | null = null
  private pendingOperator: { action: string; eventId: string; tMs: number } | null = null
  private draining = false
  /** Monotonic ms fed to the tracker (service-clock and wall-delta must not rewind). */
  private logicalMs = 0
  private logicalClockOriginMs = 0
  private lastPersistedKey: string | null = null
  private readonly diagnostics = new LyricDiagnosticRingBuffer(64)
  private readonly stageLatenciesMs: number[] = []
  private traceSeq = 0
  /** Last evidence/suggestion trace id for correlating operator/display outcomes. */
  private lastEvidenceTraceId: string | null = null
  /** Last document reference included in a published snapshot (ASR thrift). */
  private lastEmittedDocument: LyricTrackingDocument | null | undefined = undefined
  private silenceTimer: ReturnType<typeof setTimeout> | null = null
  private pendingSilenceActive = false
  private lyricLines = new Set<string>()
  private recentCommits: string[] = []
  private matchedCommit: string | null = null
  private earlyCueSlideId: string | null = null

  constructor(options?: LyricTrackingCoordinatorOptions) {
    this.matcher = options?.matcher ?? createLexicalEvidenceMatcher()
    this.tracker = options?.tracker ?? createAdaptiveLyricTracker(options?.policy)
    this.nowMs = options?.nowMs ?? (() => Date.now())
    this.instrumentalSilenceDelayMs =
      options?.instrumentalSilenceDelayMs ?? DEFAULT_INSTRUMENTAL_SILENCE_DELAY_MS
    this.persistInterpreted = options?.persistInterpreted
    this.onSnapshot = options?.onSnapshot
    this.localScopeMinConfidence = options?.localScopeMinConfidence ?? 0
    this.localFallbackMinScore = options?.localFallbackMinScore ?? 0.25
    this.onSongBound = options?.onSongBound
    this.onSongUnbound = options?.onSongUnbound
    this.factualQueue = new BoundedQueue({ maxSize: options?.maxFactualQueue ?? 64 })
    this.vadQueue = new BoundedQueue({ maxSize: options?.maxFactualQueue ?? 64 })
    this.committedQueue = new BoundedQueue({ maxSize: options?.maxFactualQueue ?? 64 })
  }

  getSnapshot(): LyricTrackingSessionSnapshot {
    return this.buildSnapshot({ includeDocument: 'always' })
  }

  queueStats(): {
    factual: number
    vad: number
    committed: number
    provisionalPending: boolean
    dropped: number
    provisionalOverwrites: number
  } {
    return {
      factual: this.factualQueue.size(),
      vad: this.vadQueue.size(),
      committed: this.committedQueue.size(),
      provisionalPending: this.provisionalSlot.hasValue(),
      dropped:
        this.factualQueue.droppedCount() +
        this.vadQueue.droppedCount() +
        this.committedQueue.droppedCount(),
      provisionalOverwrites: this.provisionalSlot.overwriteCount()
    }
  }

  getDiagnostics(options?: { includeRawText?: boolean }): LyricDiagnosticsSnapshot {
    const queue = this.queueStats()
    const sorted = [...this.stageLatenciesMs].sort((a, b) => a - b)
    const snapshot: LyricDiagnosticsSnapshot = {
      schemaVersion: 1,
      policyVersion: this.tracker.getSnapshot().policyVersion,
      health: this.health,
      queue,
      latencyP50Ms: percentile(sorted, 50),
      latencyP95Ms: percentile(sorted, 95),
      traces: this.diagnostics.list(),
      redacted: true
    }
    return buildLyricDiagnosticsExport(snapshot, options)
  }

  /**
   * Bind Live song context from a command boundary (not Preview).
   */
  bindLiveSong(context: LyricTrackingLiveSongContext): LyricTrackingSessionSnapshot {
    const hadPreviousSong = Boolean(this.context)
    this.clearQueuedWork()
    this.diagnostics.clear()
    this.stageLatenciesMs.length = 0
    this.lastEvidenceTraceId = null
    this.health = 'STARTING'
    this.lastError = null
    this.context = context
    this.pendingOperator = null
    this.logicalClockOriginMs = this.nowMs() - this.logicalMs
    this.lastPersistedKey = null
    // Keep logicalMs monotonic across rebinds so tracker reset is not ignored as OOO.

    try {
      const structure = isUsableSongStructure(context.structure) ? context.structure : null
      if (structure) {
        const provisional = toLyricTrackingDocument({
          structure,
          songId: context.songId,
          idPrefix: context.itemId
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
          const logicalSlideMaps = provisional.slides.map((s) => ({
            slideId: s.slideId,
            occurrenceId: s.occurrenceId,
            lineIds: s.lineIds
          }))
          this.document = attachTrackingToFinalSlides(
            provisional,
            logicalSlideMaps,
            finalSlides,
            provisional.linesById
          )
        } else {
          this.document = provisional
        }
      } else {
        // Portable songs may carry raw section markers on their slides. Parse
        // both sides from the same normalized source, without changing output.
        const inlinePages = context.slides?.map((slide) => slide.text ?? '')
        const normalizedPages =
          inlinePages?.join('\n\n') === context.lyrics
            ? inlinePages.map((text) =>
                text
                  .split(/\r\n?|\n/)
                  .map((line) => line.trim())
                  .join('\n')
              )
            : undefined
        const built = buildLyricsSlidesAndTracking({
          lyrics: normalizedPages?.join('\n\n') ?? context.lyrics,
          idPrefix: context.itemId,
          songId: context.songId,
          songUpdatedAt: context.songUpdatedAt
        })
        if (context.slides && context.slides.length > 0) {
          const finalSlides = context.slides.map(
            (slide, index): ProjectSlide => ({
              id: slide.id,
              text: normalizedPages
                ? parseLyricsIntoSections(normalizedPages[index])
                    .map((section) => section.content)
                    .join('\n')
                : (slide.text ?? ''),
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
      }
      if (context.sourceRevision && context.sourceRevision !== this.document.sourceRevision) {
        this.health = 'DEGRADED'
        this.lastError = 'Lyric revision mismatch; using derived document revision'
      }
      if (!this.document.slides.some((slide) => slide.lineIds.length)) {
        this.health = 'DEGRADED'
        this.lastError = 'No lyrics could be matched to the live slides. Advance slides manually.'
      }
      this.lyricLines = new Set(
        Object.values(this.document.linesById).map(
          (line) => normalizeMatchText(line.matchingText).text
        )
      )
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
      this.context = null
      if (hadPreviousSong) {
        this.onSongUnbound?.('bind_error')
      }
    }

    if (this.document && this.context && (this.health === 'ACTIVE' || this.health === 'DEGRADED')) {
      this.onSongBound?.(this.context, this.document)
    }

    return this.publish()
  }

  unbindLiveSong(reason = 'unbind'): LyricTrackingSessionSnapshot {
    const hadContext = Boolean(this.context)
    if (this.context) {
      this.tracker.apply({ type: 'end_song', tMs: this.advanceMs(this.logicalMs + 1) })
    }
    this.clearQueuedWork()
    this.diagnostics.clear()
    this.stageLatenciesMs.length = 0
    this.lastEvidenceTraceId = null
    this.context = null
    this.document = null
    this.pendingOperator = null
    this.health = 'OFF'
    this.lastError = reason === 'unbind' ? null : reason
    this.lastPersistedKey = null
    this.lastEmittedDocument = undefined
    if (hadContext) {
      this.onSongUnbound?.(reason)
    }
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

  ingestTranscriptWindow(window: TranscriptWindow): void {
    if (this.health !== 'ACTIVE' && this.health !== 'DEGRADED') return
    if (!this.document || !this.context) return
    if (!window.committedText.trim() && !window.provisionalTail?.trim()) return

    this.windowSlot.set(window)
    this.drain()
  }

  ingestVadEvent(event: VadEvent): void {
    if (this.health !== 'ACTIVE' && this.health !== 'DEGRADED') return
    if (!this.document || !this.context) return
    if (event.reason === 'disabled' || event.reason === 'reset') return

    this.vadQueue.push(event)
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

    this.clearPendingSilence()
    this.earlyCueSlideId = null
    const tMs = this.advanceMs(this.logicalMs + 1)
    const result = this.tracker.apply({
      type: 'manual_anchor',
      tMs,
      slideId: input.slideId,
      occurrenceId: input.occurrenceId,
      lineId: input.lineId
    })
    this.recordTrace({
      parentTraceId: this.lastEvidenceTraceId,
      tMs,
      transcriptCommittedPreview: null,
      transcriptProvisionalPreview: null,
      transcriptHasRevision: false,
      evidence: null,
      mode: result.snapshot.mode,
      transitionReason: result.snapshot.transitionReason,
      confidence: result.snapshot.confidence,
      slideId: result.snapshot.slideId,
      lineId: result.snapshot.lineId,
      occurrenceId: result.snapshot.occurrenceId,
      suggestedSlideId: result.snapshot.slideId,
      displayedSlideId: null,
      operatorAction: 'reanchor',
      latency: { matchMs: null, trackerMs: null, totalMs: null }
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

  /**
   * Record a Preview cue for diagnostics only — does not mutate tracker state.
   */
  recordOperatorCue(input: { slideId: string }): void {
    if (this.health === 'OFF') return
    const trackerSnap = this.tracker.getSnapshot()
    this.recordTrace({
      parentTraceId: this.lastEvidenceTraceId,
      tMs: this.logicalMs,
      transcriptCommittedPreview: null,
      transcriptProvisionalPreview: null,
      transcriptHasRevision: false,
      evidence: null,
      mode: trackerSnap.mode,
      transitionReason: trackerSnap.transitionReason,
      confidence: trackerSnap.confidence,
      slideId: input.slideId,
      lineId: trackerSnap.lineId,
      occurrenceId: trackerSnap.occurrenceId,
      suggestedSlideId: input.slideId,
      displayedSlideId: input.slideId,
      operatorAction: 'cue',
      latency: { matchMs: null, trackerMs: null, totalMs: null }
    })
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

      for (const vadEvent of this.vadQueue.drain()) {
        this.applyVadEvent(vadEvent)
      }

      for (const committed of this.committedQueue.drain()) {
        this.applyTranscript(committed)
      }

      const provisional = this.provisionalSlot.take()
      if (provisional) {
        this.applyTranscript(provisional)
      }

      const rollingWindow = this.windowSlot.take()
      if (rollingWindow) {
        this.applyTranscriptWindow(rollingWindow)
      }
    } finally {
      this.draining = false
    }
  }

  private applyVadEvent(event: VadEvent): void {
    if (!this.document || !this.context) return
    if (this.health !== 'ACTIVE' && this.health !== 'DEGRADED') return

    const trackerSnap = this.tracker.getSnapshot()
    if (event.type === 'speechEnd') {
      if (this.earlyCueSlideId) {
        this.earlyCueSlideId = null
        this.publish()
      }
      if (trackerSnap.mode !== 'TRACKING' && trackerSnap.mode !== 'AD_LIB') return
      if (this.instrumentalSilenceDelayMs <= 0) {
        this.clearPendingSilence()
        this.applyVadTransition('silence_start', 'vad:speechEnd')
        return
      }
      if (!this.pendingSilenceActive) {
        this.pendingSilenceActive = true
        const timer = setTimeout(() => {
          this.silenceTimer = null
          this.commitPendingSilenceIfReady()
        }, this.instrumentalSilenceDelayMs)
        if (typeof (timer as { unref?: () => void }).unref === 'function') {
          ;(timer as { unref: () => void }).unref()
        }
        this.silenceTimer = timer
      }
      return
    }

    if (event.type === 'speechStart') {
      this.clearPendingSilence()
      if (trackerSnap.mode === 'INSTRUMENTAL') {
        this.applyVadTransition('silence_end', 'vad:speechStart')
      }
    }
  }

  private commitPendingSilenceIfReady(): void {
    if (!this.pendingSilenceActive) return
    this.pendingSilenceActive = false
    if (!this.document || !this.context) return
    if (this.health !== 'ACTIVE' && this.health !== 'DEGRADED') return
    const mode = this.tracker.getSnapshot().mode
    if (mode !== 'TRACKING' && mode !== 'AD_LIB') return
    this.applyVadTransition('silence_start', 'vad:speechEnd')
  }

  private applyVadTransition(commandType: 'silence_start' | 'silence_end', sourceId: string): void {
    const wallDelta = Math.max(0, this.nowMs() - this.logicalClockOriginMs)
    const tMs = this.advanceMs(Math.max(this.logicalMs + 1, wallDelta))
    const result = this.tracker.apply({ type: commandType, tMs })
    this.recordTrace({
      parentTraceId: this.lastEvidenceTraceId,
      tMs,
      transcriptCommittedPreview: null,
      transcriptProvisionalPreview: null,
      transcriptHasRevision: false,
      evidence: null,
      mode: result.snapshot.mode,
      transitionReason: result.snapshot.transitionReason,
      confidence: result.snapshot.confidence,
      slideId: result.snapshot.slideId,
      lineId: result.snapshot.lineId,
      occurrenceId: result.snapshot.occurrenceId,
      suggestedSlideId: null,
      displayedSlideId: null,
      operatorAction: null,
      latency: { matchMs: null, trackerMs: null, totalMs: null }
    })
    this.publish()
    this.queueInterpreted('LYRIC_TRACKER_STATE_CHANGED', result.snapshot.confidence, [sourceId])
  }

  private clearPendingSilence(): void {
    this.pendingSilenceActive = false
    if (this.silenceTimer !== null) {
      clearTimeout(this.silenceTimer)
      this.silenceTimer = null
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
        this.earlyCueSlideId = null
        const tMs = this.advanceMs(
          Math.max(work.event.startMs, this.nowMs() - this.logicalClockOriginMs)
        )
        this.logicalClockOriginMs = this.nowMs() - tMs
        const result = this.tracker.apply({
          type: 'manual_anchor',
          tMs,
          slideId: work.payload.slideId
        })
        this.recordTrace({
          parentTraceId: this.lastEvidenceTraceId,
          tMs,
          transcriptCommittedPreview: null,
          transcriptProvisionalPreview: null,
          transcriptHasRevision: false,
          evidence: null,
          mode: result.snapshot.mode,
          transitionReason: result.snapshot.transitionReason,
          confidence: result.snapshot.confidence,
          slideId: result.snapshot.slideId,
          lineId: result.snapshot.lineId,
          occurrenceId: result.snapshot.occurrenceId,
          suggestedSlideId: result.snapshot.slideId,
          displayedSlideId: work.payload.slideId,
          operatorAction: 'reanchor',
          latency: { matchMs: null, trackerMs: null, totalMs: null }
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
    // A final may arrive after speechEnd. Only a new speechStart cancels the silence timer.

    if (!snapshot.retrieval.committedText) {
      this.recentCommits = []
      this.matchedCommit = null
    }
    if (snapshot.revision) {
      const { previousCommitted, committedText } = snapshot.revision
      const delta = committedText.startsWith(previousCommitted)
        ? committedText.slice(previousCommitted.length).trim()
        : ''
      // Speech finals can divide one sung line into several fragments.
      // Bound the context so previous verses and spoken introductions age out.
      if (!delta || !previousCommitted) this.recentCommits = []
      if (delta) this.recentCommits = [...this.recentCommits, delta].slice(-RECENT_COMMIT_LIMIT)
      const phrase = normalizeMatchText(delta)
      this.matchedCommit =
        phrase.tokens.length >= 3 && this.lyricLines.has(phrase.text) ? delta : null
    }
    const trackerSnap = this.tracker.getSnapshot()
    const committedText =
      (trackerSnap.lastConfidentAnchor && this.matchedCommit) ||
      this.recentCommits.join(' ') ||
      snapshot.retrieval.committedText

    this.evaluateTranscriptWindow(
      {
        committedText,
        provisionalTail: snapshot.display.provisionalTail
      },
      Boolean(snapshot.revision),
      snapshot.retrieval.committedText
    )
  }

  private applyTranscriptWindow(window: TranscriptWindow): void {
    if (!this.document || !this.context) return
    if (this.health !== 'ACTIVE' && this.health !== 'DEGRADED') return
    this.evaluateTranscriptWindow(window, true, window.committedText)
  }

  private evaluateTranscriptWindow(
    window: TranscriptWindow,
    hasRevision: boolean,
    rawCommittedPreview: string
  ): void {
    if (!this.document || !this.context) return
    const started = this.nowMs()
    const wallDelta = Math.max(0, this.nowMs() - this.logicalClockOriginMs)
    const tMs = this.advanceMs(Math.max(this.logicalMs + 1, wallDelta))
    const trackerSnap = this.tracker.getSnapshot()
    const anchorLineId = trackerSnap.lineId ?? trackerSnap.lastConfidentAnchor?.lineId

    const tryLocalFirst =
      trackerSnap.mode === 'TRACKING' &&
      Boolean(anchorLineId) &&
      trackerSnap.confidence >= this.localScopeMinConfidence

    let scope: 'local' | 'global' = tryLocalFirst ? 'local' : 'global'
    let evidence = tryLocalFirst
      ? this.matcher.match({ ...window, tMs }, this.document, {
          mode: 'local',
          anchorLineId: anchorLineId ?? undefined,
          neighbourhoodRadius: 8,
          maxCandidates: 32
        })
      : this.matcher.match({ ...window, tMs }, this.document, { mode: 'global', maxCandidates: 64 })

    const top = evidence[0]
    if (
      tryLocalFirst &&
      (!top ||
        top.contentScore < this.localFallbackMinScore ||
        trackerSnap.mode === 'REACQUIRING' ||
        trackerSnap.mode === 'IDLE' ||
        trackerSnap.mode === 'UNCERTAIN')
    ) {
      scope = 'global'
      evidence = this.matcher.match({ ...window, tMs }, this.document, {
        mode: 'global',
        maxCandidates: 64
      })
    }

    const matchMs = Math.max(0, this.nowMs() - started)
    const trackerStarted = this.nowMs()
    const result = this.tracker.apply({ type: 'evidence', tMs, evidence })
    this.earlyCueSlideId = this.findEarlyCue(window.provisionalTail ?? '', result.snapshot)
    const trackerMs = Math.max(0, this.nowMs() - trackerStarted)
    const totalMs = Math.max(0, this.nowMs() - started)
    this.recordStageLatency(totalMs)
    this.recordTrace({
      parentTraceId: null,
      tMs,
      transcriptCommittedPreview: rawCommittedPreview,
      transcriptProvisionalPreview: window.provisionalTail ?? '',
      transcriptHasRevision: hasRevision,
      evidence: {
        scope,
        topContentScore: evidence[0]?.contentScore ?? 0,
        candidateCount: evidence.length,
        usedProvisional: evidence.some((e) => e.usedProvisional),
        lexicalScore: evidence[0]?.scores.lexical ?? null,
        orderedTokenScore: evidence[0]?.scores.orderedToken ?? null,
        semanticScore: evidence[0]?.scores.semantic ?? null
      },
      mode: result.snapshot.mode,
      transitionReason: result.snapshot.transitionReason,
      confidence: result.snapshot.confidence,
      slideId: result.snapshot.slideId,
      lineId: result.snapshot.lineId,
      occurrenceId: result.snapshot.occurrenceId,
      suggestedSlideId:
        this.earlyCueSlideId ??
        (result.snapshot.mode === 'TRACKING' ? result.snapshot.slideId : null),
      displayedSlideId: null,
      operatorAction: null,
      latency: { matchMs, trackerMs, totalMs }
    })

    this.publish()
    this.queueInterpreted('LYRIC_TRACKER_STATE_CHANGED', result.snapshot.confidence, [])
    if (result.snapshot.mode === 'TRACKING' && result.transition) {
      this.queueInterpreted('SONG_POSITION_INFERRED', result.snapshot.confidence, [])
    }
  }

  private clearQueuedWork(): void {
    this.matchedCommit = null
    this.recentCommits = []
    this.lyricLines.clear()
    this.clearPendingSilence()
    this.earlyCueSlideId = null
    this.factualQueue.drain()
    this.vadQueue.drain()
    this.committedQueue.drain()
    this.provisionalSlot.take()
    this.windowSlot.take()
  }

  private recordStageLatency(totalMs: number): void {
    this.stageLatenciesMs.push(totalMs)
    if (this.stageLatenciesMs.length > 256) {
      this.stageLatenciesMs.splice(0, this.stageLatenciesMs.length - 256)
    }
  }

  private recordTrace(
    partial: Omit<
      LyricDiagnosticTrace,
      'traceId' | 'serviceRunId' | 'itemId' | 'songId' | 'sourceRevision' | 'queue'
    >
  ): void {
    this.traceSeq += 1
    const queue = this.queueStats()
    const traceId = `lt-${this.traceSeq}`
    this.diagnostics.push({
      traceId,
      serviceRunId: this.context?.serviceRunId ?? null,
      itemId: this.context?.itemId ?? null,
      songId: this.context?.songId ?? null,
      sourceRevision: this.document?.sourceRevision ?? null,
      queue,
      ...partial
    })
    if (partial.operatorAction == null && partial.evidence != null) {
      this.lastEvidenceTraceId = traceId
    }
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

  private findEarlyCue(
    provisionalTail: string,
    tracker: ReturnType<AdaptiveLyricTracker['getSnapshot']>
  ): string | null {
    const document = this.document
    if (!document || tracker.mode !== 'TRACKING' || !tracker.slideId || !provisionalTail) {
      return null
    }

    const currentIndex = document.slides.findIndex((slide) => slide.slideId === tracker.slideId)
    if (currentIndex < 0) return null
    const current = document.slides[currentIndex]!
    const next = document.slides[currentIndex + 1]
    const firstLine = next?.lineIds[0] ? document.linesById[next.lineIds[0]] : undefined
    if (!next || !firstLine) return null

    const partialWords = normalizeMatchText(provisionalTail, { maxTokens: 16 }).tokens
    const targetWords = normalizeMatchText(firstLine.matchingText).tokens
    let overlap = Math.min(partialWords.length, targetWords.length)
    while (
      overlap >= EARLY_CUE_PREFIX_WORDS &&
      !targetWords.slice(0, overlap).every((word, i) => word === partialWords.at(i - overlap))
    ) {
      overlap -= 1
    }
    if (overlap < EARLY_CUE_PREFIX_WORDS) return null

    // The opening phrase must also distinguish the next slide from the slide being sung.
    const prefix = targetWords.slice(0, overlap)
    const currentWords = current.lineIds.flatMap(
      (id) => normalizeMatchText(document.linesById[id]?.matchingText ?? '').tokens
    )
    if (currentWords.some((_, i) => prefix.every((word, j) => word === currentWords[i + j]))) {
      return null
    }

    const currentLine = tracker.lineId ? document.linesById[tracker.lineId] : undefined
    if (
      currentLine &&
      document.slides.some((other) => {
        if (other.slideId === next.slideId || other.occurrenceId === next.occurrenceId) return false
        const opening = other.lineIds[0] ? document.linesById[other.lineIds[0]] : undefined
        const words = opening ? normalizeMatchText(opening.matchingText).tokens : []
        if (!prefix.every((word, i) => word === words[i])) return false
        const otherOccurrence = document.occurrencesById[other.occurrenceId]
        return (
          document.occurrencesById[currentLine.occurrenceId]?.definitionId ===
            otherOccurrence?.definitionId ||
          Object.values(document.linesById).some(
            (candidate) =>
              candidate.occurrenceId === other.occurrenceId &&
              candidate.matchingText === currentLine.matchingText
          )
        )
      })
    )
      return null

    return next.slideId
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
      if (kind === 'alternative' && seen.has(occurrenceId)) return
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
      // Keep the predicted section available to Stage, which consumes alternatives.
      if (kind !== 'early') seen.add(occurrenceId)
    }

    if (snap.mode === 'TRACKING' && snap.occurrenceId) {
      pushOccurrence(snap.occurrenceId, snap.confidence, 'current', snap.slideId)
      const earlySlide = this.document.slides.find(
        (slide) => slide.slideId === this.earlyCueSlideId
      )
      if (earlySlide)
        pushOccurrence(earlySlide.occurrenceId, snap.confidence, 'early', earlySlide.slideId)
    }

    for (const predicted of snap.predictedNext.slice(0, 3)) {
      pushOccurrence(predicted.occurrenceId, predicted.score, 'alternative')
    }

    return out
  }

  private buildSnapshot(opts?: {
    includeDocument?: 'always' | 'thrift'
  }): LyricTrackingSessionSnapshot {
    const mode = opts?.includeDocument ?? 'thrift'
    let document: LyricTrackingDocument | null | undefined
    if (this.health === 'OFF') {
      document = null
      this.lastEmittedDocument = null
    } else if (mode === 'always' || this.document !== this.lastEmittedDocument) {
      document = this.document
      this.lastEmittedDocument = this.document
    } else {
      document = undefined
    }
    return {
      health: this.health,
      serviceRunId: this.context?.serviceRunId ?? null,
      itemId: this.context?.itemId ?? null,
      songId: this.context?.songId ?? null,
      sourceRevision: this.document?.sourceRevision ?? null,
      document,
      tracker: this.health === 'OFF' ? null : this.tracker.getSnapshot(),
      followSuggestions: this.buildFollowSuggestions(),
      lastError: this.lastError,
      policyVersion: this.tracker.getSnapshot().policyVersion,
      updatedAtMs: this.nowMs()
    }
  }

  private publish(): LyricTrackingSessionSnapshot {
    const snapshot = this.buildSnapshot({ includeDocument: 'thrift' })
    this.onSnapshot?.(snapshot)
    return snapshot
  }
}

export function createLyricTrackingCoordinator(
  options?: LyricTrackingCoordinatorOptions
): LyricTrackingCoordinator {
  return new LyricTrackingCoordinator(options)
}

function isUsableSongStructure(value: unknown): value is PersistedSongStructure {
  if (!value || typeof value !== 'object') return false
  const o = value as PersistedSongStructure
  return (
    Boolean(o.version?.id) &&
    Array.isArray(o.lines) &&
    Array.isArray(o.definitions) &&
    Array.isArray(o.occurrences) &&
    Array.isArray(o.chords)
  )
}
