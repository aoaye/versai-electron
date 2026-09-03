import { mergeTopicPolicy, type TopicDetectionPolicy } from './policy'
import {
  TOPIC_UNCLASSIFIED,
  type TopicConflict,
  type TopicOccurrence,
  type TopicOverride,
  type TopicOverrideKind,
  type TopicTaxonomyId
} from './types'
import { topicTaxonomyIdSchema } from './types'

export interface ReapplyTopicOverridesResult {
  occurrences: TopicOccurrence[]
  conflicts: Omit<TopicConflict, 'id' | 'createdAt'>[]
}

function cloneOccurrence(occurrence: TopicOccurrence): TopicOccurrence {
  return {
    ...occurrence,
    evidence: {
      ...occurrence.evidence,
      evidenceSegmentIds: [...occurrence.evidence.evidenceSegmentIds],
      scriptureOccurrenceIds: [...occurrence.evidence.scriptureOccurrenceIds],
      keywordHits: occurrence.evidence.keywordHits
        ? { ...occurrence.evidence.keywordHits }
        : undefined
    },
    relatedOccurrenceIds: [...occurrence.relatedOccurrenceIds]
  }
}

function findIndex(occurrences: TopicOccurrence[], id: string): number {
  return occurrences.findIndex((o) => o.id === id)
}

function renumber(occurrences: TopicOccurrence[]): TopicOccurrence[] {
  return occurrences
    .sort((a, b) => a.startServiceUs - b.startServiceUs || a.sequence - b.sequence)
    .map((o, i) => ({ ...o, sequence: i + 1 }))
}

function applyRelabel(
  occurrences: TopicOccurrence[],
  override: TopicOverride,
  policy: TopicDetectionPolicy
): TopicOccurrence[] | null {
  const targetId = override.targetOccurrenceIds[0]
  if (!targetId || override.relabelTaxonomyId == null) return null
  const parsed = topicTaxonomyIdSchema.safeParse(override.relabelTaxonomyId)
  if (!parsed.success) return null
  const index = findIndex(occurrences, targetId)
  if (index < 0) return null

  return occurrences.map((o, i) =>
    i === index
      ? {
          ...o,
          taxonomyId: parsed.data as TopicTaxonomyId,
          confidence: Math.max(o.confidence, 0.95),
          evidence: {
            ...o.evidence,
            notes: [o.evidence.notes, 'operator_relabel'].filter(Boolean).join('; ')
          },
          configVersion: policy.configVersion
        }
      : o
  )
}

function applyDismiss(
  occurrences: TopicOccurrence[],
  override: TopicOverride
): TopicOccurrence[] | null {
  const targets = new Set(override.targetOccurrenceIds)
  if (targets.size === 0) return null
  const missing = [...targets].filter((id) => findIndex(occurrences, id) < 0)
  if (missing.length > 0) return null
  // Preserve source evidence only in the override trail; remove from active list.
  return occurrences.filter((o) => !targets.has(o.id))
}

function applySplit(
  occurrences: TopicOccurrence[],
  override: TopicOverride,
  idFactory: (n: number) => string
): TopicOccurrence[] | null {
  const targetId = override.targetOccurrenceIds[0]
  const splitAt = override.splitAtServiceUs
  if (!targetId || splitAt == null) return null
  const index = findIndex(occurrences, targetId)
  if (index < 0) return null
  const original = occurrences[index]!
  if (splitAt <= original.startServiceUs || splitAt >= original.endServiceUs) return null

  const left = cloneOccurrence(original)
  left.id = idFactory(index)
  left.endServiceUs = splitAt
  left.evidence = {
    ...left.evidence,
    notes: [left.evidence.notes, 'operator_split_left'].filter(Boolean).join('; ')
  }

  const right = cloneOccurrence(original)
  right.id = idFactory(index + 1)
  right.startServiceUs = splitAt
  right.evidence = {
    ...right.evidence,
    notes: [right.evidence.notes, 'operator_split_right'].filter(Boolean).join('; ')
  }
  // Preserve evidence segment ids on both sides (operator may refine later).
  right.relatedOccurrenceIds = [
    ...new Set([...right.relatedOccurrenceIds, left.id].filter((id) => id !== right.id))
  ]
  left.relatedOccurrenceIds = [
    ...new Set([...left.relatedOccurrenceIds, right.id].filter((id) => id !== left.id))
  ]

  return [...occurrences.slice(0, index), left, right, ...occurrences.slice(index + 1)]
}

function applyMerge(
  occurrences: TopicOccurrence[],
  override: TopicOverride,
  idFactory: (n: number) => string
): TopicOccurrence[] | null {
  if (override.targetOccurrenceIds.length < 2) return null
  const indices = override.targetOccurrenceIds
    .map((id) => findIndex(occurrences, id))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)
  if (indices.length !== override.targetOccurrenceIds.length) return null
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] !== indices[i - 1]! + 1) return null
  }

  const first = occurrences[indices[0]!]!
  const last = occurrences[indices[indices.length - 1]!]!
  const taxonomyIds = new Set(indices.map((i) => occurrences[i]!.taxonomyId))
  // Merge requires same taxonomy (or all UNCLASSIFIED / operator will relabel after).
  if (taxonomyIds.size > 1) return null

  const merged = cloneOccurrence(first)
  merged.id = idFactory(indices[0]!)
  merged.endServiceUs = last.endServiceUs
  merged.confidence = Math.min(...indices.map((i) => occurrences[i]!.confidence))
  merged.evidence = {
    evidenceSegmentIds: [
      ...new Set(indices.flatMap((i) => occurrences[i]!.evidence.evidenceSegmentIds))
    ],
    scriptureOccurrenceIds: [
      ...new Set(indices.flatMap((i) => occurrences[i]!.evidence.scriptureOccurrenceIds))
    ],
    keywordHits: first.evidence.keywordHits,
    repetitionScore: Math.max(...indices.map((i) => occurrences[i]!.evidence.repetitionScore ?? 0)),
    cohesionScore: first.evidence.cohesionScore ?? null,
    notes: [first.evidence.notes, 'operator_merge'].filter(Boolean).join('; ')
  }
  merged.relatedOccurrenceIds = [
    ...new Set(
      indices
        .flatMap((i) => occurrences[i]!.relatedOccurrenceIds)
        .filter((id) => !override.targetOccurrenceIds.includes(id))
    )
  ]

  const before = occurrences.slice(0, indices[0])
  const after = occurrences.slice(indices[indices.length - 1]! + 1)
  return [...before, merged, ...after]
}

/**
 * Reapply append-only overrides onto a freshly detected occurrence list.
 * Stale anchors produce conflicts instead of silent drops.
 * Source evidence segment/scripture ids are preserved on surviving occurrences.
 */
export function reapplyTopicOverrides(
  baseOccurrences: readonly TopicOccurrence[],
  overrides: readonly TopicOverride[],
  policyOverrides?: Partial<TopicDetectionPolicy>
): ReapplyTopicOverridesResult {
  const policy = mergeTopicPolicy(policyOverrides)
  let occurrences = baseOccurrences.map(cloneOccurrence)
  const conflicts: ReapplyTopicOverridesResult['conflicts'] = []
  let idCounter = occurrences.length * 10

  const idFactory = (n: number): string => {
    idCounter += 1
    return `override-topic-${idCounter}-${n}`
  }

  for (const override of overrides) {
    let next: TopicOccurrence[] | null = null
    const kind = override.kind as TopicOverrideKind

    switch (kind) {
      case 'relabel':
        next = applyRelabel(occurrences, override, policy)
        break
      case 'dismiss':
        next = applyDismiss(occurrences, override)
        break
      case 'split':
        next = applySplit(occurrences, override, idFactory)
        break
      case 'merge':
        next = applyMerge(occurrences, override, idFactory)
        break
      default:
        next = null
    }

    if (next == null) {
      const missing = override.targetOccurrenceIds.filter((id) => findIndex(occurrences, id) < 0)
      let conflictKind: TopicConflict['kind'] = 'stale_occurrence'
      if (missing.length > 0) conflictKind = 'missing_occurrence'
      else if (kind === 'split') conflictKind = 'invalid_split'
      else if (kind === 'merge') conflictKind = 'invalid_merge'
      else if (kind === 'relabel') conflictKind = 'invalid_relabel'

      conflicts.push({
        overrideId: override.id,
        kind: conflictKind,
        detail:
          missing.length > 0
            ? `Override ${override.id} targets missing occurrence(s): ${missing.join(', ')}`
            : `Override ${override.id} (${override.kind}) could not be applied`
      })
      continue
    }
    occurrences = renumber(next)
  }

  return { occurrences: renumber(occurrences), conflicts }
}

/** Ensure UNCLASSIFIED constant is referenced for tree-shaking clarity in tests. */
export const TOPIC_REGENERATOR_UNCLASSIFIED = TOPIC_UNCLASSIFIED
