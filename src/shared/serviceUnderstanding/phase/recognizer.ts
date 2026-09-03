import type { ServicePhaseLabel } from '../replay/types'
import { mergePhaseCandidates } from './evidenceScorer'
import { mergeServicePhasePolicy, type ServicePhasePolicy } from './policy'
import {
  PHASE_RECOGNIZER_VERSION,
  type PhaseCandidate,
  type PhaseEvidenceSignal,
  type PhaseScoreComponent,
  type ServicePhaseInterpretation,
  type ServicePhaseSnapshot,
  type ServicePhaseTransition,
  type ServicePhaseTransitionReason
} from './types'

interface InternalState {
  phase: ServicePhaseLabel
  confidence: number
  phaseSinceUs: number | null
  lastEventUs: number
  evidenceIds: string[]
  scoreComponents: PhaseScoreComponent[]
  transitionReason: ServicePhaseTransitionReason | null
  manualAnchorUntilUs: number | null
  manualAnchorPhase: ServicePhaseLabel | null
  history: ServicePhaseTransition[]
  lastCandidates: PhaseCandidate[]
  caseId: string
}

export interface ServicePhaseRecognizerApplyResult {
  snapshot: ServicePhaseSnapshot
  transition: ServicePhaseTransition | null
  interpretation: ServicePhaseInterpretation
}

function emptyState(serviceUs = 0): InternalState {
  return {
    phase: 'UNCERTAIN',
    confidence: 0,
    phaseSinceUs: null,
    lastEventUs: serviceUs,
    evidenceIds: [],
    scoreComponents: [],
    transitionReason: null,
    manualAnchorUntilUs: null,
    manualAnchorPhase: null,
    history: [],
    lastCandidates: [],
    caseId: ''
  }
}

/**
 * Pure temporal service-phase recognizer (VRS-220 Slice A).
 * Hysteresis, dwell, abstention, and manual anchors — no I/O.
 */
export class ServicePhaseRecognizer {
  private readonly policy: ServicePhasePolicy
  private state: InternalState = emptyState()

  constructor(policy?: Partial<ServicePhasePolicy>) {
    this.policy = mergeServicePhasePolicy(policy)
  }

  getPolicy(): ServicePhasePolicy {
    return this.policy
  }

  getSnapshot(): ServicePhaseSnapshot {
    return this.toSnapshot(this.state)
  }

  getHistory(): readonly ServicePhaseTransition[] {
    return this.state.history
  }

  reset(caseId: string, serviceUs = 0): ServicePhaseRecognizerApplyResult {
    const from = this.state.phase
    this.state = {
      ...emptyState(serviceUs),
      caseId,
      transitionReason: 'reset',
      history: this.pushHistory(
        {
          from,
          to: 'UNCERTAIN',
          reason: 'reset',
          serviceUs,
          configVersion: this.policy.configVersion
        },
        []
      )
    }
    return this.emitResult(this.state, this.state.history[this.state.history.length - 1] ?? null)
  }

  /**
   * Ingest scored evidence signals at a serviceUs instant.
   * Out-of-order times are ignored without rewinding state.
   */
  ingestSignals(
    serviceUs: number,
    signals: PhaseEvidenceSignal[],
    options?: { manualPhase?: ServicePhaseLabel; forceManual?: boolean }
  ): ServicePhaseRecognizerApplyResult {
    if (serviceUs < this.state.lastEventUs) {
      const snapshot = {
        ...this.toSnapshot(this.state),
        transitionReason: 'ignored_out_of_order' as const
      }
      return {
        snapshot,
        transition: null,
        interpretation: this.toInterpretation(snapshot)
      }
    }

    if (options?.forceManual && options.manualPhase !== undefined) {
      return this.applyManualAnchor(serviceUs, options.manualPhase, signals)
    }

    const candidates = mergePhaseCandidates(signals, this.policy.maxCandidateBuffer)
    return this.resolveCandidates(serviceUs, candidates, signals)
  }

  private applyManualAnchor(
    serviceUs: number,
    phase: ServicePhaseLabel,
    signals: PhaseEvidenceSignal[]
  ): ServicePhaseRecognizerApplyResult {
    const evidenceIds = signals.map((s) => s.evidenceId)
    const scoreComponents: PhaseScoreComponent[] = signals
      .filter((s) => s.phase !== null || phase === 'UNCERTAIN')
      .map((s) => ({
        signalKind: s.kind,
        phase: s.phase ?? phase,
        weight: s.score,
        evidenceId: s.evidenceId
      }))

    const from = this.state.phase
    const next: InternalState = {
      ...this.state,
      phase,
      confidence: phase === 'UNCERTAIN' ? 0.2 : 1,
      phaseSinceUs: serviceUs,
      lastEventUs: serviceUs,
      evidenceIds,
      scoreComponents,
      transitionReason: 'manual_anchor',
      manualAnchorUntilUs: serviceUs + this.policy.manualAnchorExpiryUs,
      manualAnchorPhase: phase,
      lastCandidates: mergePhaseCandidates(signals, this.policy.maxCandidateBuffer)
    }

    return this.commit(next, from, 'manual_anchor', serviceUs)
  }

  private resolveCandidates(
    serviceUs: number,
    candidates: PhaseCandidate[],
    signals: PhaseEvidenceSignal[]
  ): ServicePhaseRecognizerApplyResult {
    const adjusted = this.applyIncumbency(candidates)
    const ranked = [...adjusted].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return a.phase.localeCompare(b.phase)
    })

    const top = ranked[0] ?? null
    const second = ranked[1] ?? null
    const anchorActive =
      this.state.manualAnchorUntilUs !== null && serviceUs <= this.state.manualAnchorUntilUs

    // Factual SERVICE_ENDED outranks an active manual anchor (lifecycle closes the service).
    const lifecycleEnded = hasServiceEnded(signals)

    if (anchorActive && this.state.manualAnchorPhase !== null && !lifecycleEnded) {
      // Keep the anchor's evidence; do not swap in model challenger citations.
      return this.emitHold(
        serviceUs,
        ranked,
        signals,
        this.state.manualAnchorPhase,
        this.state.confidence,
        'dwell_hold',
        this.state.evidenceIds,
        this.state.scoreComponents
      )
    }

    // No-evidence ticks must not demote a named phase — silence is not leave evidence.
    if ((!top || top.score <= 0) && this.state.phase !== 'UNCERTAIN') {
      return this.emitHold(
        serviceUs,
        ranked,
        signals,
        this.state.phase,
        this.state.confidence,
        'dwell_hold',
        this.state.evidenceIds,
        this.state.scoreComponents
      )
    }

    const target = this.chooseTargetPhase(ranked, top, second)
    const dwellUs =
      this.state.phaseSinceUs !== null
        ? serviceUs - this.state.phaseSinceUs
        : this.policy.minDwellUs
    const serviceEnded = lifecycleEnded && target === 'OTHER'

    // Same phase — refresh confidence / evidence only when the top candidate matches.
    if (target === this.state.phase) {
      const topMatches = top !== null && top.phase === target
      const confidence = topMatches ? top.score : this.state.confidence
      return this.emitHold(
        serviceUs,
        ranked,
        signals,
        target,
        confidence,
        target === 'UNCERTAIN' ? 'abstain' : 'dwell_hold',
        topMatches ? top.evidenceIds : this.state.evidenceIds,
        topMatches ? top.scoreComponents : this.state.scoreComponents
      )
    }

    // Leaving a named phase: hysteresis — incumbent must fall below leave, challenger enter.
    // SERVICE_ENDED → OTHER bypasses hysteresis/dwell so lifecycle can close the service.
    if (this.state.phase !== 'UNCERTAIN' && target !== 'UNCERTAIN' && !serviceEnded) {
      const incumbentScore = scoreForPhase(ranked, this.state.phase)
      const challengerScore = top?.score ?? 0
      if (
        incumbentScore >= this.policy.leaveThreshold &&
        challengerScore < this.policy.enterThreshold + this.policy.incumbencyBoost
      ) {
        return this.emitHold(
          serviceUs,
          ranked,
          signals,
          this.state.phase,
          Math.max(this.state.confidence, incumbentScore),
          'hysteresis_hold',
          this.state.evidenceIds,
          this.state.scoreComponents
        )
      }
      if (dwellUs < this.policy.minDwellUs) {
        return this.emitHold(
          serviceUs,
          ranked,
          signals,
          this.state.phase,
          this.state.confidence,
          'dwell_hold',
          this.state.evidenceIds,
          this.state.scoreComponents
        )
      }
    }

    // Entering named from UNCERTAIN: require enter threshold.
    if (this.state.phase === 'UNCERTAIN' && target !== 'UNCERTAIN') {
      if ((top?.score ?? 0) < this.policy.enterThreshold) {
        return this.emitHold(
          serviceUs,
          ranked,
          signals,
          'UNCERTAIN',
          top?.score ?? 0.1,
          'abstain',
          top?.evidenceIds ?? collectEvidenceIds(signals),
          top?.scoreComponents ?? []
        )
      }
    }

    // Leaving named → UNCERTAIN (remove): require incumbent below leave threshold.
    // Empty candidate windows are handled above; here challengers exist but target abstained.
    if (this.state.phase !== 'UNCERTAIN' && target === 'UNCERTAIN') {
      const incumbentScore = scoreForPhase(ranked, this.state.phase)
      if (incumbentScore >= this.policy.leaveThreshold) {
        return this.emitHold(
          serviceUs,
          ranked,
          signals,
          this.state.phase,
          Math.max(this.state.confidence, incumbentScore),
          'hysteresis_hold',
          this.state.evidenceIds,
          this.state.scoreComponents
        )
      }
      if (dwellUs < this.policy.minDwellUs) {
        return this.emitHold(
          serviceUs,
          ranked,
          signals,
          this.state.phase,
          this.state.confidence,
          'dwell_hold',
          this.state.evidenceIds,
          this.state.scoreComponents
        )
      }
    }

    // Named → named with dwell already satisfied (or from UNCERTAIN).
    if (
      this.state.phase !== 'UNCERTAIN' &&
      target !== 'UNCERTAIN' &&
      !serviceEnded &&
      dwellUs < this.policy.minDwellUs
    ) {
      return this.emitHold(
        serviceUs,
        ranked,
        signals,
        this.state.phase,
        this.state.confidence,
        'dwell_hold',
        this.state.evidenceIds,
        this.state.scoreComponents
      )
    }

    const reason: ServicePhaseTransitionReason =
      target === 'UNCERTAIN'
        ? 'abstain'
        : serviceEnded
          ? 'service_ended'
          : this.state.phase !== 'UNCERTAIN' && target !== this.state.phase
            ? 'promote'
            : 'promote'

    const from = this.state.phase
    const next: InternalState = {
      ...this.state,
      phase: target,
      confidence: target === 'UNCERTAIN' ? Math.min(0.35, top?.score ?? 0.15) : (top?.score ?? 0.5),
      phaseSinceUs: serviceUs,
      lastEventUs: serviceUs,
      evidenceIds: top?.evidenceIds ?? collectEvidenceIds(signals),
      scoreComponents: top?.scoreComponents ?? [],
      transitionReason: reason,
      lastCandidates: ranked,
      // Clear expired manual anchors once evidence drives a new phase.
      manualAnchorUntilUs: null,
      manualAnchorPhase: null
    }
    return this.commit(next, from, reason, serviceUs)
  }

  private chooseTargetPhase(
    ranked: PhaseCandidate[],
    top: PhaseCandidate | null,
    second: PhaseCandidate | null
  ): ServicePhaseLabel {
    if (!top || top.score <= 0) return 'UNCERTAIN'

    const namedTop = top.phase === 'UNCERTAIN' ? null : top
    if (!namedTop) return 'UNCERTAIN'

    if (namedTop.score < this.policy.enterThreshold && this.state.phase === 'UNCERTAIN') {
      return 'UNCERTAIN'
    }

    // Within abstention margin → UNCERTAIN (abstain > argmax), even when both are strong.
    if (
      second &&
      second.phase !== 'UNCERTAIN' &&
      second.phase !== namedTop.phase &&
      namedTop.score - second.score < this.policy.abstentionMargin
    ) {
      return 'UNCERTAIN'
    }

    if (namedTop.score < this.policy.enterThreshold && this.state.phase !== namedTop.phase) {
      // Keep incumbent if still viable; otherwise abstain.
      const incumbent = scoreForPhase(ranked, this.state.phase)
      if (this.state.phase !== 'UNCERTAIN' && incumbent >= this.policy.leaveThreshold) {
        return this.state.phase
      }
      return 'UNCERTAIN'
    }

    return namedTop.phase
  }

  private applyIncumbency(candidates: PhaseCandidate[]): PhaseCandidate[] {
    if (this.state.phase === 'UNCERTAIN') return candidates
    return candidates.map((candidate) => {
      if (candidate.phase !== this.state.phase) return candidate
      return {
        ...candidate,
        score: Math.min(1, candidate.score + this.policy.incumbencyBoost)
      }
    })
  }

  private emitHold(
    serviceUs: number,
    ranked: PhaseCandidate[],
    _signals: PhaseEvidenceSignal[],
    phase: ServicePhaseLabel,
    confidence: number,
    reason: ServicePhaseTransitionReason,
    evidenceIds: string[],
    scoreComponents: PhaseScoreComponent[]
  ): ServicePhaseRecognizerApplyResult {
    const next: InternalState = {
      ...this.state,
      phase,
      confidence,
      lastEventUs: serviceUs,
      evidenceIds,
      scoreComponents,
      transitionReason: reason,
      lastCandidates: ranked,
      phaseSinceUs: this.state.phaseSinceUs ?? serviceUs
    }
    this.state = next
    return this.emitResult(next, null)
  }

  private commit(
    next: InternalState,
    from: ServicePhaseLabel,
    reason: ServicePhaseTransitionReason,
    serviceUs: number
  ): ServicePhaseRecognizerApplyResult {
    const transition: ServicePhaseTransition | null =
      from === next.phase && reason !== 'manual_anchor'
        ? null
        : {
            from,
            to: next.phase,
            reason,
            serviceUs,
            configVersion: this.policy.configVersion
          }

    next.history = transition ? this.pushHistory(transition, next.history) : next.history
    this.state = next
    return this.emitResult(next, transition)
  }

  private pushHistory(
    transition: ServicePhaseTransition,
    existing: ServicePhaseTransition[] = this.state.history
  ): ServicePhaseTransition[] {
    const history = [...existing, transition]
    if (history.length <= this.policy.maxHistoryEvents) return history
    return history.slice(history.length - this.policy.maxHistoryEvents)
  }

  private emitResult(
    state: InternalState,
    transition: ServicePhaseTransition | null
  ): ServicePhaseRecognizerApplyResult {
    const snapshot = this.toSnapshot(state)
    return {
      snapshot,
      transition,
      interpretation: this.toInterpretation(snapshot)
    }
  }

  private toSnapshot(state: InternalState): ServicePhaseSnapshot {
    const dwellUs =
      state.phaseSinceUs !== null ? Math.max(0, state.lastEventUs - state.phaseSinceUs) : 0
    return {
      serviceUs: state.lastEventUs,
      phase: state.phase,
      confidence: state.confidence,
      dwellUs,
      evidenceIds: state.evidenceIds,
      scoreComponents: state.scoreComponents,
      transitionReason: state.transitionReason,
      recognizerVersion: PHASE_RECOGNIZER_VERSION,
      configVersion: this.policy.configVersion,
      candidates: state.lastCandidates
    }
  }

  private toInterpretation(snapshot: ServicePhaseSnapshot): ServicePhaseInterpretation {
    return {
      phase: snapshot.phase,
      serviceUs: snapshot.serviceUs,
      confidence: snapshot.confidence,
      evidenceIds: snapshot.evidenceIds,
      scoreComponents: snapshot.scoreComponents,
      recognizerVersion: PHASE_RECOGNIZER_VERSION,
      configVersion: snapshot.configVersion,
      transitionReason: snapshot.transitionReason
    }
  }
}

function scoreForPhase(candidates: PhaseCandidate[], phase: ServicePhaseLabel): number {
  return candidates.find((c) => c.phase === phase)?.score ?? 0
}

function collectEvidenceIds(signals: PhaseEvidenceSignal[]): string[] {
  const ids: string[] = []
  for (const signal of signals) {
    if (!ids.includes(signal.evidenceId)) ids.push(signal.evidenceId)
  }
  return ids
}

function hasServiceEnded(signals: PhaseEvidenceSignal[]): boolean {
  return signals.some((s) => s.kind === 'serviceLifecycle' && s.phase === 'OTHER')
}

export function createServicePhaseRecognizer(
  policy?: Partial<ServicePhasePolicy>
): ServicePhaseRecognizer {
  return new ServicePhaseRecognizer(policy)
}
