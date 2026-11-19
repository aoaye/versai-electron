import type {
  OperatorPhaseAnchor,
  ReplayPlanSnapshot,
  ReplayServiceEvent,
  ReplayTranscriptSegment,
  RecognizerResetReceipt,
  ServicePhaseLabel,
  ServiceUnderstandingPrediction,
  ServiceUnderstandingRecognizer,
  ServiceUnderstandingResetContext
} from './types'

const TITLE_PHASE_RULES: Array<{ pattern: RegExp; phase: ServicePhaseLabel }> = [
  { pattern: /\b(worship|song|praise|hymn|sing)\b/i, phase: 'WORSHIP' },
  { pattern: /\b(pray|prayer|intercession)\b/i, phase: 'PRAYER' },
  { pattern: /\b(announce|announcement|welcome|greeting)\b/i, phase: 'ANNOUNCEMENTS' },
  { pattern: /\b(offer|offering|tithe|giving)\b/i, phase: 'OFFERING' },
  { pattern: /\b(sermon|message|preach|homily|teaching)\b/i, phase: 'SERMON' },
  { pattern: /\b(communion|eucharist|lord'?s\s+supper)\b/i, phase: 'COMMUNION' },
  { pattern: /\b(ministry|altar|response|invitation)\b/i, phase: 'MINISTRY' },
  { pattern: /\b(pre[\s-]?service|countdown|gather)\b/i, phase: 'PRE_SERVICE' }
]

const EVENT_TYPE_PHASE: Partial<Record<ReplayServiceEvent['eventType'], ServicePhaseLabel>> = {
  SONG_STARTED: 'WORSHIP',
  SONG_ENDED: 'WORSHIP'
}

function phaseFromText(text: string | undefined): ServicePhaseLabel | null {
  if (!text?.trim()) return null
  for (const rule of TITLE_PHASE_RULES) {
    if (rule.pattern.test(text)) return rule.phase
  }
  return null
}

function phaseFromPlanItem(title: string, type: string): ServicePhaseLabel | null {
  const fromTitle = phaseFromText(title)
  if (fromTitle) return fromTitle
  if (type === 'song') return 'WORSHIP'
  if (type === 'scripture') return 'SERMON'
  return null
}

/**
 * Deliberately weak baseline — maps obvious plan/event keywords to phases,
 * otherwise abstains with UNCERTAIN. Proves the harness, not quality.
 */
export class HeuristicBaselineRecognizer implements ServiceUnderstandingRecognizer {
  private caseId = ''
  private plan: ReplayPlanSnapshot | null = null
  private planCursor = 0
  private currentPhase: ServicePhaseLabel = 'UNCERTAIN'
  private tipBySuperseded = new Map<string, string>()

  reset(context: ServiceUnderstandingResetContext): RecognizerResetReceipt {
    this.caseId = context.caseId
    this.plan = context.planSnapshot
    this.planCursor = 0
    this.currentPhase = 'UNCERTAIN'
    this.tipBySuperseded.clear()
    return {
      accepted: true,
      serviceUs: 0,
      caseId: context.caseId
    }
  }

  ingestOperatorAnchor(anchor: OperatorPhaseAnchor): ServiceUnderstandingPrediction[] {
    this.currentPhase = anchor.phase
    return [this.prediction(anchor.serviceUs, anchor.phase, [anchor.id], 0.95)]
  }

  ingestPlanCue(plan: ReplayPlanSnapshot, serviceUs: number): ServiceUnderstandingPrediction[] {
    this.plan = plan
    this.planCursor = 0
    const first = plan.items[0]
    if (!first) {
      this.currentPhase = 'UNCERTAIN'
      return [this.prediction(serviceUs, 'UNCERTAIN', [], 0.1)]
    }
    const phase = phaseFromPlanItem(first.title, first.type) ?? 'UNCERTAIN'
    this.currentPhase = phase
    return [this.prediction(serviceUs, phase, [first.id], phase === 'UNCERTAIN' ? 0.15 : 0.55)]
  }

  ingestFactualEvent(event: ReplayServiceEvent): ServiceUnderstandingPrediction[] {
    const evidenceIds = [event.id]
    let phase: ServicePhaseLabel | null = EVENT_TYPE_PHASE[event.eventType] ?? null

    if (event.eventType === 'AGENDA_ITEM_DISPLAYED') {
      const payload = event.payload as { title?: string; itemType?: string; itemId?: string }
      phase = phaseFromPlanItem(payload.title ?? '', payload.itemType ?? 'other')
      if (payload.itemId) evidenceIds.push(payload.itemId)
      this.advancePlanCursor(payload.itemId)
    } else if (event.eventType === 'SLIDE_DISPLAYED') {
      const payload = event.payload as { textPreview?: string; slideId?: string }
      phase = phaseFromText(payload.textPreview)
      if (payload.slideId) evidenceIds.push(payload.slideId)
    } else if (event.eventType === 'SONG_STARTED' || event.eventType === 'SONG_ENDED') {
      const payload = event.payload as { title?: string; itemId?: string }
      phase = phaseFromText(payload.title) ?? 'WORSHIP'
      if (payload.itemId) evidenceIds.push(payload.itemId)
    } else if (event.eventType === 'SERVICE_STARTED') {
      phase = 'PRE_SERVICE'
    } else if (event.eventType === 'SERVICE_ENDED') {
      phase = 'OTHER'
    }

    if (!phase) {
      phase = this.phaseFromCurrentPlanItem() ?? 'UNCERTAIN'
    }

    this.currentPhase = phase
    return [this.prediction(event.serviceUs, phase, evidenceIds, phase === 'UNCERTAIN' ? 0.2 : 0.6)]
  }

  ingestTranscriptSegment(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[] {
    return this.ingestTextCue(segment)
  }

  ingestCorrection(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[] {
    if (segment.supersedesSegmentId) {
      this.tipBySuperseded.set(segment.supersedesSegmentId, segment.id)
    }
    return this.ingestTextCue(segment)
  }

  private ingestTextCue(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[] {
    const phase = phaseFromText(segment.text) ?? this.phaseFromCurrentPlanItem() ?? 'UNCERTAIN'
    this.currentPhase = phase
    return [
      this.prediction(
        segment.startServiceUs,
        phase,
        [segment.id],
        phase === 'UNCERTAIN' ? 0.15 : 0.45
      )
    ]
  }

  private advancePlanCursor(itemId: string | undefined): void {
    if (!itemId || !this.plan) return
    const index = this.plan.items.findIndex((item) => item.id === itemId)
    if (index >= 0) this.planCursor = index
  }

  private phaseFromCurrentPlanItem(): ServicePhaseLabel | null {
    const item = this.plan?.items[this.planCursor]
    if (!item) return null
    return phaseFromPlanItem(item.title, item.type)
  }

  private prediction(
    serviceUs: number,
    phase: ServicePhaseLabel,
    evidenceIds: string[],
    confidence: number
  ): ServiceUnderstandingPrediction {
    return {
      serviceUs,
      phase,
      confidence,
      evidenceIds,
      topicId: null,
      processingLatencyMs: null
    }
  }

  /** Test helper — tip resolution after corrections. */
  resolveTip(segmentId: string): string {
    let current = segmentId
    const seen = new Set<string>()
    while (this.tipBySuperseded.has(current) && !seen.has(current)) {
      seen.add(current)
      current = this.tipBySuperseded.get(current)!
    }
    return current
  }

  getCurrentPhase(): ServicePhaseLabel {
    return this.currentPhase
  }

  getCaseId(): string {
    return this.caseId
  }
}

export function createHeuristicBaselineRecognizer(): ServiceUnderstandingRecognizer {
  return new HeuristicBaselineRecognizer()
}
