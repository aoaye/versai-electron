import { mergeTopicPolicy, type TopicDetectionPolicy } from './policy'
import {
  bestTaxonomyFromHits,
  cosineSimilarity01,
  normalizeKeywordScore,
  scoreRepeatedTerms,
  scoreTaxonomyKeywordHits,
  toFloat32Array
} from './signals'
import {
  TOPIC_CONFIG_VERSION,
  TOPIC_UNCLASSIFIED,
  type ScriptureTopicOccurrence,
  type TopicCandidate,
  type TopicEvidence,
  type TopicOccurrence,
  type TopicPhaseSegment,
  type TopicTaxonomyId,
  type TopicTranscriptSegment
} from './types'
import { buildTopicWindows, collectSpokenTeachingIntervals, type TopicWindow } from './windowing'

export interface DetectTopicOccurrencesInput {
  phaseSegments: readonly TopicPhaseSegment[]
  transcriptSegments: readonly TopicTranscriptSegment[]
  scriptureOccurrences?: readonly ScriptureTopicOccurrence[]
  /**
   * Optional embedding vectors aligned to window index (after windowing).
   * Tests inject fixtures; production host may fill via EmbeddingEngine.
   */
  vectorsByWindowIndex?: ReadonlyArray<Float32Array | number[]>
  policy?: Partial<TopicDetectionPolicy>
}

function scriptureIdsOverlapping(
  scriptures: readonly ScriptureTopicOccurrence[],
  startUs: number,
  endUs: number
): string[] {
  return scriptures
    .filter((s) => {
      const sEnd = s.endServiceUs ?? s.startServiceUs
      return s.startServiceUs < endUs && sEnd > startUs
    })
    .map((s) => s.id)
}

function scoreWindow(
  window: TopicWindow,
  policy: TopicDetectionPolicy,
  previousVector: Float32Array | null,
  currentVector: Float32Array | null,
  scriptures: readonly ScriptureTopicOccurrence[]
): TopicCandidate {
  const hits = scoreTaxonomyKeywordHits(window.text)
  const best = bestTaxonomyFromHits(hits)
  const repetitionScore = scoreRepeatedTerms(window.text)
  const cohesionScore =
    previousVector && currentVector ? cosineSimilarity01(previousVector, currentVector) : null

  let taxonomyId: TopicTaxonomyId | null = null
  let confidence = 0

  if (best && !best.tied) {
    const keywordScore = normalizeKeywordScore(best.hitCount, window.text)
    // Mild boost from repetition of the winning term family
    const combined = Math.min(1, keywordScore + repetitionScore * 0.15)
    if (
      best.hitCount >= policy.minKeywordHits &&
      combined >= policy.taxonomyHitThreshold &&
      window.text.length >= policy.minTextLengthForUnclassified
    ) {
      taxonomyId = best.taxonomyId
      confidence = Math.min(
        1,
        Math.max(policy.keywordConfidenceFloor, combined + (cohesionScore ?? 0) * 0.05)
      )
    }
  }

  // Strong cohesion with previous classified window can keep label only via merge step;
  // here low cohesion does not invent labels.

  if (taxonomyId == null) {
    if (window.text.length >= policy.minTextLengthForUnclassified) {
      taxonomyId = TOPIC_UNCLASSIFIED
      confidence = policy.unclassifiedConfidence
    }
  }

  const evidence: TopicEvidence = {
    evidenceSegmentIds: [...window.segmentIds],
    scriptureOccurrenceIds: scriptureIdsOverlapping(
      scriptures,
      window.startServiceUs,
      window.endServiceUs
    ),
    keywordHits: hits,
    repetitionScore,
    cohesionScore
  }

  return {
    id: `cand-${window.index}`,
    windowIndex: window.index,
    startServiceUs: window.startServiceUs,
    endServiceUs: window.endServiceUs,
    taxonomyId,
    confidence,
    evidence,
    textLength: window.text.length
  }
}

interface MergeRun {
  taxonomyId: TopicTaxonomyId
  startServiceUs: number
  endServiceUs: number
  confidence: number
  evidenceSegmentIds: string[]
  scriptureOccurrenceIds: string[]
  keywordHits: TopicEvidence['keywordHits']
  repetitionScore: number
  cohesionScore: number | null
}

function mergeCandidates(
  candidates: readonly TopicCandidate[],
  policy: TopicDetectionPolicy
): TopicOccurrence[] {
  const runs: MergeRun[] = []

  for (const candidate of candidates) {
    if (candidate.taxonomyId == null) continue // abstain — skip
    const last = runs[runs.length - 1]
    const gap = last ? candidate.startServiceUs - last.endServiceUs : Number.POSITIVE_INFINITY
    const sameTaxonomy = last != null && last.taxonomyId === candidate.taxonomyId
    const withinMergeGap = gap <= policy.mergeSameTaxonomyGapUs
    const cohesionOk =
      candidate.evidence.cohesionScore == null ||
      candidate.evidence.cohesionScore >= policy.cohesionChangeThreshold ||
      !sameTaxonomy

    // Low cohesion between adjacent same-label windows → force revisit (new run)
    const forceRevisit =
      sameTaxonomy &&
      candidate.evidence.cohesionScore != null &&
      candidate.evidence.cohesionScore < policy.cohesionChangeThreshold

    if (last && sameTaxonomy && withinMergeGap && cohesionOk && !forceRevisit) {
      last.endServiceUs = Math.max(last.endServiceUs, candidate.endServiceUs)
      last.confidence = Math.max(last.confidence, candidate.confidence)
      last.evidenceSegmentIds = [
        ...new Set([...last.evidenceSegmentIds, ...candidate.evidence.evidenceSegmentIds])
      ]
      last.scriptureOccurrenceIds = [
        ...new Set([...last.scriptureOccurrenceIds, ...candidate.evidence.scriptureOccurrenceIds])
      ]
      last.repetitionScore = Math.max(last.repetitionScore, candidate.evidence.repetitionScore ?? 0)
      if (candidate.evidence.cohesionScore != null) {
        last.cohesionScore =
          last.cohesionScore == null
            ? candidate.evidence.cohesionScore
            : Math.min(last.cohesionScore, candidate.evidence.cohesionScore)
      }
      if (candidate.evidence.keywordHits) {
        last.keywordHits = { ...(last.keywordHits ?? {}) }
        for (const [key, value] of Object.entries(candidate.evidence.keywordHits)) {
          const k = key as keyof NonNullable<TopicEvidence['keywordHits']>
          last.keywordHits[k] = (last.keywordHits[k] ?? 0) + (value ?? 0)
        }
      }
    } else {
      runs.push({
        taxonomyId: candidate.taxonomyId,
        startServiceUs: candidate.startServiceUs,
        endServiceUs: candidate.endServiceUs,
        confidence: candidate.confidence,
        evidenceSegmentIds: [...candidate.evidence.evidenceSegmentIds],
        scriptureOccurrenceIds: [...candidate.evidence.scriptureOccurrenceIds],
        keywordHits: candidate.evidence.keywordHits
          ? { ...candidate.evidence.keywordHits }
          : undefined,
        repetitionScore: candidate.evidence.repetitionScore ?? 0,
        cohesionScore: candidate.evidence.cohesionScore ?? null
      })
    }
  }

  const byTaxonomy = new Map<TopicTaxonomyId, string[]>()
  const occurrences: TopicOccurrence[] = []
  let sequence = 0

  for (const run of runs) {
    const duration = run.endServiceUs - run.startServiceUs
    if (duration < policy.minOccurrenceDurationUs) continue
    if (run.evidenceSegmentIds.length === 0) continue

    sequence += 1
    const id = `topic-${sequence}`
    const related = byTaxonomy.get(run.taxonomyId) ?? []
    occurrences.push({
      id,
      sequence,
      taxonomyId: run.taxonomyId,
      startServiceUs: run.startServiceUs,
      endServiceUs: run.endServiceUs,
      confidence: run.confidence,
      evidence: {
        evidenceSegmentIds: run.evidenceSegmentIds,
        scriptureOccurrenceIds: run.scriptureOccurrenceIds,
        keywordHits: run.keywordHits,
        repetitionScore: run.repetitionScore,
        cohesionScore: run.cohesionScore
      },
      relatedOccurrenceIds: [...related],
      configVersion: policy.configVersion || TOPIC_CONFIG_VERSION
    })
    byTaxonomy.set(run.taxonomyId, [...related, id])
  }

  // Link earlier occurrences forward to later revisits (symmetric related ids)
  for (const occurrence of occurrences) {
    const allSame = byTaxonomy.get(occurrence.taxonomyId) ?? []
    occurrence.relatedOccurrenceIds = allSame.filter((id) => id !== occurrence.id)
  }

  return occurrences
}

/**
 * Deterministic topic detection from spoken-teaching phases + transcript windows.
 * Never invents taxonomy labels outside the allowlist; ambiguous → UNCLASSIFIED or abstain.
 */
export function detectTopicOccurrences(input: DetectTopicOccurrencesInput): TopicOccurrence[] {
  const policy = mergeTopicPolicy(input.policy)
  const intervals = collectSpokenTeachingIntervals(input.phaseSegments, policy.spokenTeachingPhases)
  if (intervals.length === 0) return []

  const windows = buildTopicWindows(intervals, input.transcriptSegments, policy)
  if (windows.length === 0) return []

  const scriptures = input.scriptureOccurrences ?? []
  const vectors = input.vectorsByWindowIndex ?? []

  const candidates: TopicCandidate[] = []
  let previousVector: Float32Array | null = null

  for (const window of windows) {
    const raw = vectors[window.index]
    const currentVector = raw ? toFloat32Array(raw) : null
    candidates.push(scoreWindow(window, policy, previousVector, currentVector, scriptures))
    if (currentVector) previousVector = currentVector
  }

  return mergeCandidates(candidates, policy)
}
