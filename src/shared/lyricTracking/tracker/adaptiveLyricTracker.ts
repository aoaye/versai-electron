import type { LyricTrackingDocument } from '../types'
import {
  createSafeMusicalSectionEvidenceProvider,
  isMusicalSectionStrategySelected,
  noopMusicalSectionEvidenceProvider,
  type MusicalSectionEvidence,
  type MusicalSectionEvidenceProvider
} from '../evidence/musicalSectionEvidence'
import { buildOrderedLyricPositions } from '../orderedLines'
import { mergeLyricTrackerPolicy, type LyricTrackerPolicy } from './policy'
import { predictNextOccurrences, rankEvidenceWithPriors } from './priors'
import type {
  LyricTrackerAnchor,
  LyricTrackerApplyResult,
  LyricTrackerCommand,
  LyricTrackerMode,
  LyricTrackerSnapshot,
  LyricTrackerTransition,
  LyricTrackerTransitionReason
} from './types'
import { LYRIC_TRACKER_POLICY_VERSION } from './types'

interface InternalState {
  mode: LyricTrackerMode
  sourceRevision: string | null
  occurrenceId: string | null
  slideId: string | null
  lineId: string | null
  confidence: number
  trackingSinceMs: number | null
  lastEventMs: number
  lastConfidentAnchor: LyricTrackerAnchor | null
  manualAnchorUntilMs: number | null
  transitionReason: LyricTrackerTransitionReason | null
  evidenceSummary: LyricTrackerSnapshot['evidenceSummary']
  pendingCrossSection: { slideId: string; occurrenceId: string; count: number } | null
  history: LyricTrackerTransition[]
}

function emptySummary(): LyricTrackerSnapshot['evidenceSummary'] {
  return { topContentScore: 0, candidateCount: 0, usedProvisional: false }
}

function idleState(tMs = 0): InternalState {
  return {
    mode: 'IDLE',
    sourceRevision: null,
    occurrenceId: null,
    slideId: null,
    lineId: null,
    confidence: 0,
    trackingSinceMs: null,
    lastEventMs: tMs,
    lastConfidentAnchor: null,
    manualAnchorUntilMs: null,
    transitionReason: null,
    evidenceSummary: emptySummary(),
    pendingCrossSection: null,
    history: []
  }
}

export interface AdaptiveLyricTrackerOptions {
  /** Optional musical section provider; defaults to no-op (VRS-170 REJECT). */
  musicalProvider?: MusicalSectionEvidenceProvider
}

/**
 * Pure adaptive lyric tracker FSM (VRS-166).
 * Does not mutate Preview, Live, IPC, or database state.
 */
export class AdaptiveLyricTracker {
  private readonly policy: LyricTrackerPolicy
  private readonly musicalProvider: MusicalSectionEvidenceProvider
  private document: LyricTrackingDocument | null = null
  private state: InternalState = idleState()

  constructor(policy?: Partial<LyricTrackerPolicy>, options?: AdaptiveLyricTrackerOptions) {
    this.policy = mergeLyricTrackerPolicy(policy)
    this.musicalProvider = createSafeMusicalSectionEvidenceProvider(
      options?.musicalProvider ?? noopMusicalSectionEvidenceProvider
    )
  }

  getSnapshot(): LyricTrackerSnapshot {
    return this.toSnapshot(this.state)
  }

  getHistory(): readonly LyricTrackerTransition[] {
    return this.state.history
  }

  /** Bound musical provider (always safe-wrapped). */
  getMusicalProvider(): MusicalSectionEvidenceProvider {
    return this.musicalProvider
  }

  /**
   * Poll optional musical evidence. With VRS-170 REJECT this never changes tracker state.
   * Returns sanitized rows for diagnostics/tests only.
   */
  pollMusicalEvidence(tMs: number): MusicalSectionEvidence[] {
    const rows = this.musicalProvider.poll(tMs)
    if (!isMusicalSectionStrategySelected() || rows.length === 0) {
      return rows
    }
    // Future SELECT path would feed transition policy here — never Preview/Live.
    return rows
  }

  /** Bind document without emitting a transition (tests / harness reset helper). */
  bindDocument(document: LyricTrackingDocument): void {
    this.document = document
  }

  apply(command: LyricTrackerCommand): LyricTrackerApplyResult {
    // Soft-poll musical provider on every command so a throwing/overflowing provider
    // cannot break the transcript/VAD path (VRS-170 safety).
    this.pollMusicalEvidence(command.tMs)
    if (command.tMs < this.state.lastEventMs) {
      const snapshot = {
        ...this.toSnapshot(this.state),
        transitionReason: 'ignored_out_of_order' as const
      }
      return { snapshot, transition: null }
    }

    switch (command.type) {
      case 'reset':
        return this.handleReset(command.tMs, command.sourceRevision)
      case 'song_revision':
        return this.handleReset(command.tMs, command.sourceRevision, 'song_revision')
      case 'end_song':
        return this.handleEndSong(command.tMs)
      case 'interrupt':
        return this.transitionTo(
          command.tMs,
          'UNCERTAIN',
          'uncertain',
          this.state.lastConfidentAnchor,
          { confidence: 0.1 }
        )
      case 'silence_start':
        return this.transitionTo(
          command.tMs,
          'INSTRUMENTAL',
          'instrumental',
          this.state.lastConfidentAnchor,
          { confidence: 0.9, clearPosition: true }
        )
      case 'silence_end':
        return this.transitionTo(
          command.tMs,
          'REACQUIRING',
          'reacquiring',
          this.state.lastConfidentAnchor,
          { confidence: 0.35, clearPosition: true }
        )
      case 'manual_anchor':
        return this.handleManualAnchor(command)
      case 'evidence':
        return this.handleEvidence(command.tMs, command.evidence)
      default:
        return this.emit(this.state, null, 'ignored_empty', this.state.lastEventMs, true)
    }
  }

  private handleReset(
    tMs: number,
    sourceRevision: string,
    reason: LyricTrackerTransitionReason = 'reset'
  ): LyricTrackerApplyResult {
    this.musicalProvider.reset()
    const from = this.state.mode
    this.state = {
      ...idleState(tMs),
      sourceRevision,
      transitionReason: reason,
      history: this.pushHistory({
        from,
        to: 'IDLE',
        reason,
        tMs,
        policyVersion: LYRIC_TRACKER_POLICY_VERSION
      })
    }
    return {
      snapshot: this.toSnapshot(this.state),
      transition: this.state.history[this.state.history.length - 1] ?? null
    }
  }

  private handleEndSong(tMs: number): LyricTrackerApplyResult {
    this.musicalProvider.reset()
    const from = this.state.mode
    this.document = null
    this.state = {
      ...idleState(tMs),
      transitionReason: 'end_song',
      history: this.pushHistory({
        from,
        to: 'IDLE',
        reason: 'end_song',
        tMs,
        policyVersion: LYRIC_TRACKER_POLICY_VERSION
      })
    }
    return {
      snapshot: this.toSnapshot(this.state),
      transition: this.state.history[this.state.history.length - 1] ?? null
    }
  }

  private handleManualAnchor(
    command: Extract<LyricTrackerCommand, { type: 'manual_anchor' }>
  ): LyricTrackerApplyResult {
    if (!this.document) {
      return this.emit(this.state, null, 'ignored_empty', command.tMs, true)
    }

    const resolved = this.resolveStructuralIds(command)
    if (!resolved) {
      return this.transitionTo(
        command.tMs,
        'REACQUIRING',
        'reacquiring',
        this.state.lastConfidentAnchor,
        { confidence: 0.2, clearPosition: true }
      )
    }

    const anchor: LyricTrackerAnchor = {
      tMs: command.tMs,
      ...resolved,
      source: 'manual',
      confidence: 1
    }

    const next: InternalState = {
      ...this.state,
      mode: 'TRACKING',
      occurrenceId: resolved.occurrenceId,
      slideId: resolved.slideId,
      lineId: resolved.lineId,
      confidence: 1,
      trackingSinceMs: command.tMs,
      lastEventMs: command.tMs,
      lastConfidentAnchor: anchor,
      manualAnchorUntilMs: command.tMs + this.policy.anchorExpiryMs,
      pendingCrossSection: null,
      transitionReason: 'manual_anchor',
      evidenceSummary: emptySummary()
    }

    return this.commit(next, this.state.mode, 'manual_anchor', command.tMs)
  }

  private handleEvidence(
    tMs: number,
    evidence: import('../evidence/types').LyricMatchEvidence[]
  ): LyricTrackerApplyResult {
    if (!this.document) {
      return this.emit(this.state, null, 'ignored_empty', tMs, true)
    }

    const summary = {
      topContentScore: evidence[0]?.contentScore ?? 0,
      candidateCount: evidence.length,
      usedProvisional: evidence.some((e) => e.usedProvisional)
    }

    if (evidence.length === 0 || (evidence[0]?.contentScore ?? 0) <= 0) {
      if (this.state.mode === 'INSTRUMENTAL') {
        return this.emit(
          { ...this.state, lastEventMs: tMs, evidenceSummary: summary },
          null,
          'instrumental',
          tMs,
          true
        )
      }
      return this.transitionTo(tMs, 'UNCERTAIN', 'uncertain', this.state.lastConfidentAnchor, {
        confidence: 0.1,
        clearPosition: true,
        evidenceSummary: summary
      })
    }

    const anchorActive =
      this.state.manualAnchorUntilMs !== null && tMs <= this.state.manualAnchorUntilMs

    const ranked = rankEvidenceWithPriors(evidence, this.document, this.policy, {
      currentLineId: this.state.lineId,
      currentOccurrenceId: this.state.occurrenceId,
      anchorLineId: this.state.lastConfidentAnchor?.lineId ?? null,
      anchorActive
    })

    const top = ranked[0]
    if (!top) {
      return this.transitionTo(tMs, 'UNCERTAIN', 'uncertain', this.state.lastConfidentAnchor, {
        confidence: 0.1,
        clearPosition: true,
        evidenceSummary: summary
      })
    }

    const rawScore = top.evidence.contentScore
    const score = top.priorAdjustedScore
    const mode = this.state.mode

    if (mode === 'REACQUIRING' || mode === 'IDLE' || mode === 'UNCERTAIN') {
      const threshold =
        mode === 'REACQUIRING' ? this.policy.reacquireEnterScore : this.policy.enterTrackingScore
      if (rawScore >= threshold) {
        return this.enterTracking(
          tMs,
          top,
          summary,
          mode === 'REACQUIRING' ? 'reacquired' : 'enter_tracking'
        )
      }
      return this.transitionTo(tMs, 'REACQUIRING', 'reacquiring', this.state.lastConfidentAnchor, {
        confidence: score,
        clearPosition: true,
        evidenceSummary: summary
      })
    }

    if (mode === 'INSTRUMENTAL') {
      if (rawScore >= this.policy.enterTrackingScore) {
        return this.enterTracking(tMs, top, summary, 'enter_tracking')
      }
      return this.emit(
        { ...this.state, lastEventMs: tMs, evidenceSummary: summary, confidence: score },
        null,
        'instrumental',
        tMs,
        true
      )
    }

    if (mode === 'AD_LIB') {
      if (rawScore >= this.policy.enterTrackingScore) {
        return this.enterTracking(tMs, top, summary, 'enter_tracking')
      }
      return this.emit(
        {
          ...this.state,
          lastEventMs: tMs,
          evidenceSummary: summary,
          confidence: score,
          occurrenceId: null,
          slideId: null,
          lineId: null
        },
        null,
        'ad_lib',
        tMs,
        true
      )
    }

    // TRACKING — leave/enter gates use raw content score; priors only disambiguate candidates.
    if (rawScore < this.policy.leaveTrackingScore) {
      if (this.state.lastConfidentAnchor && rawScore <= this.policy.adLibMaxScore) {
        return this.transitionTo(tMs, 'AD_LIB', 'ad_lib', this.state.lastConfidentAnchor, {
          confidence: score,
          clearPosition: true,
          evidenceSummary: summary
        })
      }
      return this.transitionTo(tMs, 'UNCERTAIN', 'uncertain', this.state.lastConfidentAnchor, {
        confidence: score,
        clearPosition: true,
        evidenceSummary: summary
      })
    }

    const sameLine = top.evidence.lineId === this.state.lineId
    const dwellMs =
      this.state.trackingSinceMs !== null
        ? tMs - this.state.trackingSinceMs
        : this.policy.minDwellMs

    // Manual anchors outrank AI: hold the anchored line until expiry.
    if (
      anchorActive &&
      this.state.lastConfidentAnchor?.source === 'manual' &&
      this.state.lineId === this.state.lastConfidentAnchor.lineId &&
      !sameLine
    ) {
      return this.emit(
        {
          ...this.state,
          lastEventMs: tMs,
          evidenceSummary: summary,
          confidence: Math.max(this.state.confidence, score),
          pendingCrossSection: null,
          transitionReason: 'dwell_hold'
        },
        null,
        'dwell_hold',
        tMs,
        true
      )
    }

    if (!sameLine && dwellMs < this.policy.minDwellMs && !anchorActive) {
      return this.emit(
        {
          ...this.state,
          lastEventMs: tMs,
          evidenceSummary: summary,
          confidence: Math.max(this.state.confidence, score),
          pendingCrossSection: null,
          transitionReason: 'dwell_hold'
        },
        null,
        'dwell_hold',
        tMs,
        true
      )
    }

    if (sameLine) {
      return this.emit(
        {
          ...this.state,
          lastEventMs: tMs,
          evidenceSummary: summary,
          confidence: score,
          pendingCrossSection: null,
          transitionReason: 'dwell_hold'
        },
        null,
        'dwell_hold',
        tMs,
        true
      )
    }

    if (this.policy.crossSectionConfirmWindows > 1 && this.document) {
      const currentSlideIdx = this.state.slideId
        ? this.document.slides.findIndex((s) => s.slideId === this.state.slideId)
        : -1
      const topSlideIdx = this.document.slides.findIndex((s) => s.slideId === top.evidence.slideId)
      const isSameSlide = top.evidence.slideId === this.state.slideId
      const isSequentialNext =
        isSameSlide || (currentSlideIdx >= 0 && topSlideIdx === currentSlideIdx + 1)
      if (!isSequentialNext && rawScore < this.policy.crossSectionFastConfidence) {
        const prev = this.state.pendingCrossSection
        const count = prev && prev.slideId === top.evidence.slideId ? prev.count + 1 : 1
        if (count < this.policy.crossSectionConfirmWindows) {
          return this.emit(
            {
              ...this.state,
              lastEventMs: tMs,
              evidenceSummary: summary,
              confidence: this.state.confidence,
              pendingCrossSection: {
                slideId: top.evidence.slideId,
                occurrenceId: top.evidence.occurrenceId,
                count
              },
              transitionReason: 'dwell_hold'
            },
            null,
            'dwell_hold',
            tMs,
            true
          )
        }
      }
    }

    return this.enterTracking(tMs, top, summary, 'enter_tracking')
  }

  private enterTracking(
    tMs: number,
    top: import('./priors').ScoredCandidate,
    summary: LyricTrackerSnapshot['evidenceSummary'],
    reason: LyricTrackerTransitionReason
  ): LyricTrackerApplyResult {
    const anchor: LyricTrackerAnchor = {
      tMs,
      occurrenceId: top.evidence.occurrenceId,
      slideId: top.evidence.slideId,
      lineId: top.evidence.lineId,
      source: 'evidence',
      confidence: top.priorAdjustedScore
    }
    const next: InternalState = {
      ...this.state,
      mode: 'TRACKING',
      occurrenceId: top.evidence.occurrenceId,
      slideId: top.evidence.slideId,
      lineId: top.evidence.lineId,
      confidence: top.priorAdjustedScore,
      trackingSinceMs: tMs,
      lastEventMs: tMs,
      lastConfidentAnchor: anchor,
      pendingCrossSection: null,
      transitionReason: reason,
      evidenceSummary: summary
    }
    return this.commit(next, this.state.mode, reason, tMs)
  }

  private transitionTo(
    tMs: number,
    mode: LyricTrackerMode,
    reason: LyricTrackerTransitionReason,
    anchor: LyricTrackerAnchor | null,
    opts?: {
      confidence?: number
      clearPosition?: boolean
      evidenceSummary?: LyricTrackerSnapshot['evidenceSummary']
    }
  ): LyricTrackerApplyResult {
    const next: InternalState = {
      ...this.state,
      mode,
      confidence: opts?.confidence ?? this.state.confidence,
      lastEventMs: tMs,
      lastConfidentAnchor: anchor,
      trackingSinceMs: mode === 'TRACKING' ? tMs : null,
      pendingCrossSection: null,
      transitionReason: reason,
      evidenceSummary: opts?.evidenceSummary ?? this.state.evidenceSummary,
      occurrenceId: opts?.clearPosition ? null : this.state.occurrenceId,
      slideId: opts?.clearPosition ? null : this.state.slideId,
      lineId: opts?.clearPosition ? null : this.state.lineId
    }
    return this.commit(next, this.state.mode, reason, tMs)
  }

  private commit(
    next: InternalState,
    from: LyricTrackerMode,
    reason: LyricTrackerTransitionReason,
    tMs: number
  ): LyricTrackerApplyResult {
    const transition =
      from === next.mode && reason !== 'manual_anchor' && reason !== 'dwell_hold'
        ? null
        : from !== next.mode
          ? {
              from,
              to: next.mode,
              reason,
              tMs,
              policyVersion: LYRIC_TRACKER_POLICY_VERSION as typeof LYRIC_TRACKER_POLICY_VERSION
            }
          : reason === 'manual_anchor'
            ? {
                from,
                to: next.mode,
                reason,
                tMs,
                policyVersion: LYRIC_TRACKER_POLICY_VERSION as typeof LYRIC_TRACKER_POLICY_VERSION
              }
            : null

    next.history = transition ? this.pushHistory(transition, next.history) : next.history
    this.state = next
    return { snapshot: this.toSnapshot(next), transition }
  }

  private emit(
    next: InternalState,
    transition: LyricTrackerTransition | null,
    reason: LyricTrackerTransitionReason,
    tMs: number,
    replaceState: boolean
  ): LyricTrackerApplyResult {
    const state: InternalState = {
      ...next,
      lastEventMs: tMs,
      transitionReason: reason
    }
    if (replaceState) this.state = state
    return { snapshot: this.toSnapshot(state), transition }
  }

  private pushHistory(
    transition: LyricTrackerTransition,
    existing: LyricTrackerTransition[] = this.state.history
  ): LyricTrackerTransition[] {
    const history = [...existing, transition]
    if (history.length <= this.policy.maxHistoryEvents) return history
    return history.slice(history.length - this.policy.maxHistoryEvents)
  }

  private resolveStructuralIds(command: {
    lineId?: string
    slideId?: string
    occurrenceId?: string
  }): { occurrenceId: string; slideId: string; lineId: string } | null {
    if (!this.document) return null
    const ordered = buildOrderedLyricPositions(this.document)

    if (command.lineId) {
      const pos = ordered.find((p) => p.lineId === command.lineId)
      if (pos) {
        return {
          lineId: pos.lineId,
          slideId: pos.slideId,
          occurrenceId: pos.occurrenceId
        }
      }
    }
    if (command.slideId) {
      const pos = ordered.find((p) => p.slideId === command.slideId)
      if (pos) {
        return {
          lineId: pos.lineId,
          slideId: pos.slideId,
          occurrenceId: pos.occurrenceId
        }
      }
    }
    if (command.occurrenceId) {
      const pos = ordered.find((p) => p.occurrenceId === command.occurrenceId)
      if (pos) {
        return {
          lineId: pos.lineId,
          slideId: pos.slideId,
          occurrenceId: pos.occurrenceId
        }
      }
    }
    return null
  }

  private toSnapshot(state: InternalState): LyricTrackerSnapshot {
    const predictedNext =
      this.document && state.mode === 'TRACKING'
        ? predictNextOccurrences(this.document, state.occurrenceId, this.policy.maxPredictedNext)
        : []

    const dwellMs =
      state.mode === 'TRACKING' && state.trackingSinceMs !== null
        ? Math.max(0, state.lastEventMs - state.trackingSinceMs)
        : 0

    return {
      tMs: state.lastEventMs,
      mode: state.mode,
      sourceRevision: state.sourceRevision,
      occurrenceId: state.mode === 'TRACKING' ? state.occurrenceId : null,
      slideId: state.mode === 'TRACKING' ? state.slideId : null,
      lineId: state.mode === 'TRACKING' ? state.lineId : null,
      confidence: state.confidence,
      dwellMs,
      lastConfidentAnchor: state.lastConfidentAnchor,
      transitionReason: state.transitionReason,
      evidenceSummary: state.evidenceSummary,
      predictedNext,
      policyVersion: LYRIC_TRACKER_POLICY_VERSION
    }
  }
}

export function createAdaptiveLyricTracker(
  policy?: Partial<LyricTrackerPolicy>,
  options?: AdaptiveLyricTrackerOptions
): AdaptiveLyricTracker {
  return new AdaptiveLyricTracker(policy, options)
}
