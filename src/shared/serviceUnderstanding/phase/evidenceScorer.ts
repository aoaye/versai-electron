import type {
  ReplayPlanItem,
  ReplayPlanSnapshot,
  ReplayServiceEvent,
  ReplayTranscriptSegment,
  ServicePhaseLabel
} from '../replay/types'
import { NAMED_SERVICE_PHASES } from '../replay/types'
import type { PhaseEmbeddingScorer } from './embeddingScorer'
import { disabledPhaseEmbeddingScorer } from './embeddingScorer'
import type { ServicePhasePolicy } from './policy'
import type { PhaseCandidate, PhaseEvidenceSignal, PhaseScoreComponent } from './types'

type NamedPhase = Exclude<ServicePhaseLabel, 'UNCERTAIN'>

interface KeywordRule {
  pattern: RegExp
  phase: NamedPhase
  weight: number
}

/** Deterministic closed-set keyword / title rules (no network, no embeddings). */
export const PHASE_KEYWORD_RULES: readonly KeywordRule[] = [
  {
    pattern: /\b(worship|song|praise|hymn|sing|singing|lifting\s+praise)\b/i,
    phase: 'WORSHIP',
    weight: 0.72
  },
  { pattern: /\b(pray|prayer|intercession|let\s+us\s+pray)\b/i, phase: 'PRAYER', weight: 0.7 },
  {
    pattern: /\b(announce|announcement|welcome|greeting)\b/i,
    phase: 'ANNOUNCEMENTS',
    weight: 0.68
  },
  { pattern: /\b(offer|offering|tithe|giving)\b/i, phase: 'OFFERING', weight: 0.68 },
  {
    pattern: /\b(sermon|message|preach|homily|teaching|scripture\s+reading)\b/i,
    phase: 'SERMON',
    weight: 0.72
  },
  { pattern: /\b(communion|eucharist|lord'?s\s+supper)\b/i, phase: 'COMMUNION', weight: 0.75 },
  { pattern: /\b(ministry|altar|response|invitation)\b/i, phase: 'MINISTRY', weight: 0.68 },
  { pattern: /\b(pre[\s-]?service|countdown|gather)\b/i, phase: 'PRE_SERVICE', weight: 0.65 }
]

const PLAN_TYPE_PHASE: Partial<Record<ReplayPlanItem['type'], NamedPhase>> = {
  song: 'WORSHIP',
  scripture: 'SERMON'
}

export function matchPhaseFromText(text: string | undefined): {
  phase: NamedPhase
  weight: number
} | null {
  if (!text?.trim()) return null
  for (const rule of PHASE_KEYWORD_RULES) {
    if (rule.pattern.test(text)) return { phase: rule.phase, weight: rule.weight }
  }
  return null
}

export function matchPhaseFromPlanItem(
  title: string,
  type: ReplayPlanItem['type']
): {
  phase: NamedPhase
  weight: number
} | null {
  const fromTitle = matchPhaseFromText(title)
  if (fromTitle) return fromTitle
  const fromType = PLAN_TYPE_PHASE[type]
  if (fromType) return { phase: fromType, weight: type === 'song' ? 0.6 : 0.55 }
  return null
}

function signalToCandidate(signal: PhaseEvidenceSignal): PhaseCandidate | null {
  if (!signal.phase || signal.score <= 0) return null
  const component: PhaseScoreComponent = {
    signalKind: signal.kind,
    phase: signal.phase,
    weight: signal.score,
    evidenceId: signal.evidenceId
  }
  return {
    phase: signal.phase,
    score: Math.min(1, signal.score),
    evidenceIds: [signal.evidenceId],
    scoreComponents: [component]
  }
}

/** Merge same-phase signals: max score, union evidence (bounded). */
export function mergePhaseCandidates(
  signals: PhaseEvidenceSignal[],
  maxCandidates: number
): PhaseCandidate[] {
  const byPhase = new Map<ServicePhaseLabel, PhaseCandidate>()

  for (const signal of signals) {
    const candidate = signalToCandidate(signal)
    if (!candidate) continue
    const existing = byPhase.get(candidate.phase)
    if (!existing) {
      byPhase.set(candidate.phase, candidate)
      continue
    }
    const evidenceIds = [...existing.evidenceIds]
    for (const id of candidate.evidenceIds) {
      if (!evidenceIds.includes(id)) evidenceIds.push(id)
    }
    byPhase.set(candidate.phase, {
      phase: candidate.phase,
      score: Math.min(1, Math.max(existing.score, candidate.score)),
      evidenceIds,
      scoreComponents: [...existing.scoreComponents, ...candidate.scoreComponents]
    })
  }

  return [...byPhase.values()]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return a.phase.localeCompare(b.phase)
    })
    .slice(0, maxCandidates)
}

export function scorePlanCue(plan: ReplayPlanSnapshot, serviceUs: number): PhaseEvidenceSignal[] {
  const first = plan.items[0]
  if (!first) return []
  const match = matchPhaseFromPlanItem(first.title, first.type)
  if (!match) return []
  return [
    {
      kind: 'planCue',
      serviceUs,
      evidenceId: first.id,
      phase: match.phase,
      score: match.weight * 0.85,
      detail: first.title
    }
  ]
}

export function scoreFactualEvent(event: ReplayServiceEvent): PhaseEvidenceSignal[] {
  const signals: PhaseEvidenceSignal[] = []

  if (event.eventType === 'SERVICE_STARTED') {
    signals.push({
      kind: 'serviceLifecycle',
      serviceUs: event.serviceUs,
      evidenceId: event.id,
      phase: 'PRE_SERVICE',
      score: 0.7
    })
    return signals
  }

  if (event.eventType === 'SERVICE_ENDED') {
    signals.push({
      kind: 'serviceLifecycle',
      serviceUs: event.serviceUs,
      evidenceId: event.id,
      phase: 'OTHER',
      score: 0.8
    })
    return signals
  }

  if (event.eventType === 'AGENDA_ITEM_DISPLAYED') {
    const payload = event.payload as {
      title?: string
      itemType?: ReplayPlanItem['type']
      itemId?: string
    }
    const match = matchPhaseFromPlanItem(payload.title ?? '', payload.itemType ?? 'other')
    if (match) {
      signals.push({
        kind: 'agendaDisplayed',
        serviceUs: event.serviceUs,
        evidenceId: event.id,
        phase: match.phase,
        score: Math.min(1, match.weight + 0.05),
        detail: payload.title
      })
    }
    if (payload.itemId && payload.itemId !== event.id && match) {
      signals.push({
        kind: 'agendaDisplayed',
        serviceUs: event.serviceUs,
        evidenceId: payload.itemId,
        phase: match.phase,
        score: Math.min(1, match.weight),
        detail: payload.title
      })
    }
    return signals
  }

  if (event.eventType === 'SLIDE_DISPLAYED') {
    const payload = event.payload as { textPreview?: string; slideId?: string }
    const match = matchPhaseFromText(payload.textPreview)
    if (match) {
      signals.push({
        kind: 'slideText',
        serviceUs: event.serviceUs,
        evidenceId: event.id,
        phase: match.phase,
        score: match.weight,
        detail: payload.textPreview
      })
      if (payload.slideId) {
        signals.push({
          kind: 'slideText',
          serviceUs: event.serviceUs,
          evidenceId: payload.slideId,
          phase: match.phase,
          score: match.weight * 0.95
        })
      }
    }
    return signals
  }

  if (event.eventType === 'SONG_STARTED' || event.eventType === 'SONG_ENDED') {
    const payload = event.payload as { title?: string; itemId?: string }
    const match = matchPhaseFromText(payload.title)
    const phase = match?.phase ?? 'WORSHIP'
    const score = match?.weight ?? 0.62
    signals.push({
      kind: 'songBoundary',
      serviceUs: event.serviceUs,
      evidenceId: event.id,
      phase,
      score: event.eventType === 'SONG_STARTED' ? score : score * 0.9,
      detail: payload.title
    })
    if (payload.itemId) {
      signals.push({
        kind: 'songBoundary',
        serviceUs: event.serviceUs,
        evidenceId: payload.itemId,
        phase,
        score: score * 0.95
      })
    }
    return signals
  }

  return signals
}

export function scoreTranscriptSegment(segment: ReplayTranscriptSegment): PhaseEvidenceSignal[] {
  const match = matchPhaseFromText(segment.text)
  if (!match) return []
  const confidence = segment.confidence ?? 0.7
  return [
    {
      kind: 'transcriptWindow',
      serviceUs: segment.startServiceUs,
      evidenceId: segment.id,
      phase: match.phase,
      score: Math.min(1, match.weight * (0.55 + 0.45 * confidence)),
      detail: segment.text.slice(0, 80)
    }
  ]
}

/**
 * Keyword transcriptWindow signals plus optional closed-set embeddingTerm signals.
 * When `embeddingEnabled` is false, behaviour is identical to `scoreTranscriptSegment`
 * regardless of the injected scorer (Slice A parity).
 */
export function scoreTranscriptWithEmbedding(
  segment: ReplayTranscriptSegment,
  scorer: PhaseEmbeddingScorer = disabledPhaseEmbeddingScorer,
  policy: Pick<ServicePhasePolicy, 'embeddingEnabled' | 'embeddingWeight'> = {
    embeddingEnabled: false,
    embeddingWeight: 0.12
  }
): PhaseEvidenceSignal[] {
  const keywordSignals = scoreTranscriptSegment(segment)
  if (!policy.embeddingEnabled) {
    return keywordSignals
  }

  const weight = Math.max(0, policy.embeddingWeight)
  if (weight <= 0) {
    return keywordSignals
  }

  const embeddingSignals: PhaseEvidenceSignal[] = []
  for (const phase of NAMED_SERVICE_PHASES) {
    const raw = scorer.score(segment.text, phase)
    if (raw == null || raw <= 0) continue
    embeddingSignals.push({
      kind: 'embeddingTerm',
      serviceUs: segment.startServiceUs,
      evidenceId: segment.id,
      phase,
      score: Math.min(1, raw * weight),
      detail: `embedding:${phase}`
    })
  }

  return [...keywordSignals, ...embeddingSignals]
}

export function scoreManualAnchor(params: {
  id: string
  serviceUs: number
  phase: ServicePhaseLabel
}): PhaseEvidenceSignal[] {
  if (params.phase === 'UNCERTAIN') {
    return [
      {
        kind: 'manualAnchor',
        serviceUs: params.serviceUs,
        evidenceId: params.id,
        phase: null,
        score: 0
      }
    ]
  }
  return [
    {
      kind: 'manualAnchor',
      serviceUs: params.serviceUs,
      evidenceId: params.id,
      phase: params.phase,
      score: 1
    }
  ]
}
