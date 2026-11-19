import { detectTopicOccurrences } from '../../../../src/shared/serviceUnderstanding/topic/detector'
import type { TopicOccurrence } from '../../../../src/shared/serviceUnderstanding/topic/types'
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
import { createHeuristicBaselineRecognizer } from '../replay/heuristicBaselineRecognizer'

/**
 * Thin VRS-219 harness adapter: runs deterministic topic detection over buffered
 * transcript + spoken-teaching phase intervals derived from streaming predictions.
 * Sets topicId on predictions when an occurrence covers the cue time.
 */
export class TopicDetectorRecognizerAdapter implements ServiceUnderstandingRecognizer {
  private readonly baseline: ServiceUnderstandingRecognizer
  private transcripts: ReplayTranscriptSegment[] = []
  private phaseIntervals: Array<{
    id: string
    kind: 'PHASE'
    phase: string
    startServiceUs: number
    endServiceUs: number | null
  }> = []
  private lastPhase: string | null = null
  private lastPhaseStartUs = 0
  private occurrences: TopicOccurrence[] = []
  private phaseSegCounter = 0

  constructor() {
    this.baseline = createHeuristicBaselineRecognizer()
  }

  reset(context: ServiceUnderstandingResetContext): RecognizerResetReceipt {
    this.transcripts = []
    this.phaseIntervals = []
    this.lastPhase = null
    this.lastPhaseStartUs = 0
    this.occurrences = []
    this.phaseSegCounter = 0
    return this.baseline.reset(context)
  }

  private closeOpenPhase(atUs: number): void {
    if (this.lastPhase == null) return
    const open = this.phaseIntervals[this.phaseIntervals.length - 1]
    if (open && open.endServiceUs == null) {
      open.endServiceUs = Math.max(atUs, open.startServiceUs + 1)
    }
  }

  private notePhase(phase: string, serviceUs: number): void {
    if (phase === this.lastPhase) return
    this.closeOpenPhase(serviceUs)
    this.phaseSegCounter += 1
    this.phaseIntervals.push({
      id: `phase-${this.phaseSegCounter}`,
      kind: 'PHASE',
      phase,
      startServiceUs: serviceUs,
      endServiceUs: null
    })
    this.lastPhase = phase
    this.lastPhaseStartUs = serviceUs
  }

  private redetect(): void {
    this.closeOpenPhase(
      Math.max(
        this.lastPhaseStartUs + 1,
        ...this.transcripts.map((t) => t.endServiceUs ?? t.startServiceUs),
        ...this.phaseIntervals.map((p) => p.startServiceUs)
      )
    )
    this.occurrences = detectTopicOccurrences({
      phaseSegments: this.phaseIntervals.map((p) => ({
        ...p,
        endServiceUs: p.endServiceUs ?? p.startServiceUs + 1
      })),
      transcriptSegments: this.transcripts.map((t) => ({
        id: t.id,
        text: t.text,
        startServiceUs: t.startServiceUs,
        endServiceUs: t.endServiceUs ?? null
      }))
    })
  }

  private withTopic(prediction: ServiceUnderstandingPrediction): ServiceUnderstandingPrediction {
    this.notePhase(prediction.phase, prediction.serviceUs)
    this.redetect()
    const covering = this.occurrences.find(
      (o) => o.startServiceUs <= prediction.serviceUs && prediction.serviceUs < o.endServiceUs
    )
    return {
      ...prediction,
      topicId: covering?.taxonomyId ?? null
    }
  }

  ingestOperatorAnchor(anchor: OperatorPhaseAnchor): ServiceUnderstandingPrediction[] {
    return this.baseline.ingestOperatorAnchor(anchor).map((p) => this.withTopic(p))
  }

  ingestPlanCue(plan: ReplayPlanSnapshot, serviceUs: number): ServiceUnderstandingPrediction[] {
    return this.baseline.ingestPlanCue(plan, serviceUs).map((p) => this.withTopic(p))
  }

  ingestFactualEvent(event: ReplayServiceEvent): ServiceUnderstandingPrediction[] {
    return this.baseline.ingestFactualEvent(event).map((p) => this.withTopic(p))
  }

  ingestTranscriptSegment(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[] {
    this.transcripts.push(segment)
    return this.baseline.ingestTranscriptSegment(segment).map((p) => this.withTopic(p))
  }

  ingestCorrection(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[] {
    if (segment.supersedesSegmentId) {
      this.transcripts = this.transcripts.filter((t) => t.id !== segment.supersedesSegmentId)
    }
    this.transcripts.push(segment)
    return this.baseline.ingestCorrection(segment).map((p) => this.withTopic(p))
  }
}

export function createTopicDetectorV1(): ServiceUnderstandingRecognizer {
  return new TopicDetectorRecognizerAdapter()
}
