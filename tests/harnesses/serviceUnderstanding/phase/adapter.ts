import type {
  OperatorPhaseAnchor,
  ReplayPlanSnapshot,
  ReplayServiceEvent,
  ReplayTranscriptSegment,
  RecognizerResetReceipt,
  ServiceUnderstandingPrediction,
  ServiceUnderstandingRecognizer,
  ServiceUnderstandingResetContext
} from '../replay/types'
import {
  scoreFactualEvent,
  scoreManualAnchor,
  scorePlanCue,
  scoreTranscriptWithEmbedding
} from '../../../../src/shared/serviceUnderstanding/phase/evidenceScorer'
import {
  disabledPhaseEmbeddingScorer,
  type PhaseEmbeddingScorer
} from '../../../../src/shared/serviceUnderstanding/phase/embeddingScorer'
import {
  mergeServicePhasePolicy,
  type ServicePhasePolicy
} from '../../../../src/shared/serviceUnderstanding/phase/policy'
import {
  createServicePhaseRecognizer,
  type ServicePhaseRecognizer
} from '../../../../src/shared/serviceUnderstanding/phase/recognizer'
import type { ServicePhaseSnapshot } from '../../../../src/shared/serviceUnderstanding/phase/types'

/**
 * Bridge ServicePhaseRecognizer → ServiceUnderstandingRecognizer for VRS-219 harness.
 * Optional embedding scorer is injected at the edge; Transformers.js stays out of shared.
 */
export class ServicePhaseRecognizerAdapter implements ServiceUnderstandingRecognizer {
  private readonly recognizer: ServicePhaseRecognizer
  private readonly policy: ServicePhasePolicy
  private readonly embeddingScorer: PhaseEmbeddingScorer
  private tipBySuperseded = new Map<string, string>()

  constructor(options?: {
    policy?: Partial<ServicePhasePolicy>
    recognizer?: ServicePhaseRecognizer
    embeddingScorer?: PhaseEmbeddingScorer
  }) {
    this.policy = mergeServicePhasePolicy(options?.policy)
    this.embeddingScorer = options?.embeddingScorer ?? disabledPhaseEmbeddingScorer
    this.recognizer = options?.recognizer ?? createServicePhaseRecognizer(this.policy)
  }

  getRecognizer(): ServicePhaseRecognizer {
    return this.recognizer
  }

  reset(context: ServiceUnderstandingResetContext): RecognizerResetReceipt {
    this.tipBySuperseded.clear()
    this.recognizer.reset(context.caseId, 0)
    return {
      accepted: true,
      serviceUs: 0,
      caseId: context.caseId
    }
  }

  ingestOperatorAnchor(anchor: OperatorPhaseAnchor): ServiceUnderstandingPrediction[] {
    const signals = scoreManualAnchor(anchor)
    const result = this.recognizer.ingestSignals(anchor.serviceUs, signals, {
      forceManual: true,
      manualPhase: anchor.phase
    })
    return [this.toPrediction(result.snapshot)]
  }

  ingestPlanCue(plan: ReplayPlanSnapshot, serviceUs: number): ServiceUnderstandingPrediction[] {
    const signals = scorePlanCue(plan, serviceUs)
    const result = this.recognizer.ingestSignals(serviceUs, signals)
    return [this.toPrediction(result.snapshot)]
  }

  ingestFactualEvent(event: ReplayServiceEvent): ServiceUnderstandingPrediction[] {
    const signals = scoreFactualEvent(event)
    const result = this.recognizer.ingestSignals(event.serviceUs, signals)
    return [this.toPrediction(result.snapshot)]
  }

  ingestTranscriptSegment(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[] {
    const signals = scoreTranscriptWithEmbedding(segment, this.embeddingScorer, this.policy)
    const result = this.recognizer.ingestSignals(segment.startServiceUs, signals)
    return [this.toPrediction(result.snapshot)]
  }

  ingestCorrection(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[] {
    if (segment.supersedesSegmentId) {
      this.tipBySuperseded.set(segment.supersedesSegmentId, segment.id)
    }
    return this.ingestTranscriptSegment(segment)
  }

  /** Test helper — tip resolution after corrections (does not mutate FACTUAL history). */
  resolveTip(segmentId: string): string {
    let current = segmentId
    const seen = new Set<string>()
    while (this.tipBySuperseded.has(current) && !seen.has(current)) {
      seen.add(current)
      current = this.tipBySuperseded.get(current)!
    }
    return current
  }

  private toPrediction(snapshot: ServicePhaseSnapshot): ServiceUnderstandingPrediction {
    return {
      serviceUs: snapshot.serviceUs,
      phase: snapshot.phase,
      confidence: snapshot.confidence,
      evidenceIds: snapshot.evidenceIds,
      topicId: null,
      processingLatencyMs: null
    }
  }
}

export function createPhaseRecognizerV1(
  policy?: Partial<ServicePhasePolicy>
): ServiceUnderstandingRecognizer {
  return new ServicePhaseRecognizerAdapter({
    policy: mergeServicePhasePolicy(policy)
  })
}
