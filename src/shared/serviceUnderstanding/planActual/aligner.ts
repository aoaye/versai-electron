import { deriveDurationObservation } from './duration'
import { mergePlanActualPolicy, type PlanActualAlignmentPolicy } from './policy'
import type {
  ActualOccurrence,
  AlignmentPair,
  PlanSnapshotItem,
  PlanSnapshotItemKind
} from './types'
import type { TimelineLinkedResource } from '../timeline/types'

export interface AlignPlanToActualInput {
  planItems: readonly PlanSnapshotItem[]
  occurrences: readonly ActualOccurrence[]
  policy?: Partial<PlanActualAlignmentPolicy>
  /** Optional id factory for deterministic tests. */
  pairIdFactory?: (sequence: number) => string
}

/** Compatible kind pairs for stable-ID and title matching. */
export function kindsCompatible(
  planned: PlanSnapshotItemKind | null | undefined,
  actual: PlanSnapshotItemKind
): boolean {
  const planKind = planned ?? null
  if (planKind == null) return true
  if (planKind === actual) return true
  if (
    (planKind === 'presentation' && actual === 'slide') ||
    (planKind === 'slide' && (actual === 'slide' || actual === 'presentation'))
  ) {
    return true
  }
  if (
    (planKind === 'media' && (actual === 'media' || actual === 'other')) ||
    (planKind === 'other' && (actual === 'media' || actual === 'other'))
  ) {
    return true
  }
  return false
}

export function normalizeTitleKey(title: string): string {
  return title.trim().toLowerCase()
}

export function occurrenceIdFor(
  index: number,
  kind: string,
  resourceId: string,
  startServiceUs: number
): string {
  return `occ-${index}-${kind}-${resourceId}-${startServiceUs}`
}

/**
 * Flatten timeline linkedResources into ordered actual occurrences.
 * Sort key: (startServiceUs, resourceId).
 */
export function flattenOccurrencesFromLinkedResources(
  linked: readonly TimelineLinkedResource[]
): ActualOccurrence[] {
  const sorted = [...linked].sort((a, b) => {
    if (a.startServiceUs !== b.startServiceUs) return a.startServiceUs - b.startServiceUs
    return a.resourceId.localeCompare(b.resourceId)
  })

  return sorted.map((resource, index) => {
    const durationServiceUs =
      resource.endServiceUs != null && resource.endServiceUs >= resource.startServiceUs
        ? resource.endServiceUs - resource.startServiceUs
        : null
    return {
      id: occurrenceIdFor(index, resource.kind, resource.resourceId, resource.startServiceUs),
      kind: resource.kind,
      resourceId: resource.resourceId,
      title: resource.title,
      startServiceUs: resource.startServiceUs,
      endServiceUs: resource.endServiceUs,
      durationServiceUs,
      evidenceEventIds: [...resource.evidenceEventIds]
    }
  })
}

/** Flatten linkedResources from timeline segments, deduping cross-segment attachments. */
export function flattenOccurrencesFromTimelineSegments(
  segments: readonly { linkedResources: TimelineLinkedResource[] }[]
): ActualOccurrence[] {
  const byKey = new Map<string, TimelineLinkedResource>()
  for (const segment of segments) {
    for (const resource of segment.linkedResources) {
      const key = `${resource.kind}:${resource.resourceId}:${resource.startServiceUs}`
      const existing = byKey.get(key)
      if (!existing) {
        byKey.set(key, {
          ...resource,
          evidenceEventIds: [...resource.evidenceEventIds]
        })
        continue
      }
      const endCandidates = [existing.endServiceUs, resource.endServiceUs].filter(
        (v): v is number => v != null
      )
      const endServiceUs =
        endCandidates.length > 0 ? Math.max(...endCandidates) : existing.endServiceUs
      byKey.set(key, {
        ...existing,
        title: existing.title ?? resource.title,
        endServiceUs,
        evidenceEventIds: [...new Set([...existing.evidenceEventIds, ...resource.evidenceEventIds])]
      })
    }
  }
  return flattenOccurrencesFromLinkedResources([...byKey.values()])
}

function defaultPairId(sequence: number): string {
  return `pair-${sequence}`
}

/**
 * Deterministic greedy plan↔actual alignment.
 *
 * 1. Stable-ID matches (compatible kinds), earliest unmatched actual
 * 2. Unique title+type among remaining; ≥2 → UNRESOLVED abstention
 * 3. Remaining planned → SKIPPED
 * 4. Remaining actual: prior resourceId match → REPEATED else ADDED
 * 5. Mark REORDERED when relative plan vs actual order differs
 * 6. Duration SHORTER/LONGER only when both durations known
 */
export function alignPlanToActual(input: AlignPlanToActualInput): AlignmentPair[] {
  const policy = mergePlanActualPolicy(input.policy)
  const pairIdFactory = input.pairIdFactory ?? defaultPairId

  const planItems = [...input.planItems].sort((a, b) => a.position - b.position)
  const occurrences = [...input.occurrences]

  const unmatchedActual = new Set(occurrences.map((_, i) => i))
  const pairs: AlignmentPair[] = []
  let sequence = 0

  const matchedPlanPositions: number[] = []
  const matchedActualOrders: number[] = []

  const pushPair = (partial: Omit<AlignmentPair, 'id' | 'sequence'>): AlignmentPair => {
    sequence += 1
    const pair: AlignmentPair = {
      id: pairIdFactory(sequence),
      sequence,
      ...partial
    }
    pairs.push(pair)
    return pair
  }

  const takeEarliestMatching = (
    predicate: (occ: ActualOccurrence, index: number) => boolean
  ): { occ: ActualOccurrence; index: number } | null => {
    let best: { occ: ActualOccurrence; index: number } | null = null
    for (const index of unmatchedActual) {
      const occ = occurrences[index]!
      if (!predicate(occ, index)) continue
      if (
        best == null ||
        occ.startServiceUs < best.occ.startServiceUs ||
        (occ.startServiceUs === best.occ.startServiceUs && occ.resourceId < best.occ.resourceId)
      ) {
        best = { occ, index }
      }
    }
    return best
  }

  // Pass 1: stable-ID matches (linkedResourceId or plan item id — timeline uses itemId)
  for (const item of planItems) {
    const stableIds = new Set<string>()
    if (item.linkedResourceId) stableIds.add(item.linkedResourceId)
    stableIds.add(item.id)
    if (stableIds.size === 0) continue

    const hit = takeEarliestMatching(
      (occ) =>
        stableIds.has(occ.resourceId) &&
        kindsCompatible(item.linkedResourceKind ?? item.type, occ.kind)
    )
    if (!hit) continue
    unmatchedActual.delete(hit.index)
    matchedPlanPositions.push(item.position)
    matchedActualOrders.push(hit.index)

    pushPair({
      plannedItemId: item.id,
      actualOccurrenceId: hit.occ.id,
      observation: 'MATCHED',
      confidence: policy.stableIdConfidence,
      evidence: {
        matchBasis: 'stable_id',
        planPosition: item.position,
        actualOrder: hit.index
      },
      plannedDurationUs: item.plannedDurationServiceUs,
      actualDurationUs: hit.occ.durationServiceUs
    })
  }

  const matchedPlannedIds = new Set(
    pairs.map((p) => p.plannedItemId).filter((id): id is string => id != null)
  )

  // Pass 2: unique title+type among remaining
  for (const item of planItems) {
    if (matchedPlannedIds.has(item.id)) continue

    const titleKey = normalizeTitleKey(item.title)
    const candidates: number[] = []
    for (const index of unmatchedActual) {
      const occ = occurrences[index]!
      if (!kindsCompatible(item.type, occ.kind)) continue
      const occTitle = occ.title != null ? normalizeTitleKey(occ.title) : ''
      if (occTitle === titleKey && titleKey.length > 0) {
        candidates.push(index)
      }
    }

    if (candidates.length >= 2) {
      pushPair({
        plannedItemId: item.id,
        actualOccurrenceId: null,
        observation: 'UNRESOLVED',
        confidence: 0,
        evidence: {
          matchBasis: 'none',
          planPosition: item.position,
          titleKey,
          notes: `abstain: ${candidates.length} remaining actuals share title+type`
        },
        plannedDurationUs: item.plannedDurationServiceUs,
        actualDurationUs: null
      })
      matchedPlannedIds.add(item.id)
      continue
    }

    if (candidates.length === 1) {
      const index = candidates[0]!
      const occ = occurrences[index]!
      unmatchedActual.delete(index)
      matchedPlannedIds.add(item.id)
      matchedPlanPositions.push(item.position)
      matchedActualOrders.push(index)

      pushPair({
        plannedItemId: item.id,
        actualOccurrenceId: occ.id,
        observation: 'MATCHED',
        confidence: policy.titleTypeConfidence,
        evidence: {
          matchBasis: 'title_type',
          planPosition: item.position,
          actualOrder: index,
          titleKey
        },
        plannedDurationUs: item.plannedDurationServiceUs,
        actualDurationUs: occ.durationServiceUs
      })
    }
  }

  // Pass 3: remaining planned → SKIPPED
  for (const item of planItems) {
    if (matchedPlannedIds.has(item.id)) continue
    const alreadyUnresolved = pairs.some(
      (p) => p.plannedItemId === item.id && p.observation === 'UNRESOLVED'
    )
    if (alreadyUnresolved) continue

    pushPair({
      plannedItemId: item.id,
      actualOccurrenceId: null,
      observation: 'SKIPPED',
      confidence: 0.9,
      evidence: {
        matchBasis: 'none',
        planPosition: item.position
      },
      plannedDurationUs: item.plannedDurationServiceUs,
      actualDurationUs: null
    })
    matchedPlannedIds.add(item.id)
  }

  // Pass 4: mark REORDERED when relative order differs
  const byPlan = matchedPlanPositions
    .map((planPos, i) => ({ planPos, actualOrder: matchedActualOrders[i]! }))
    .sort((a, b) => a.planPos - b.planPos)
  let maxActualSeen = -1
  const reorderedPlanPositions = new Set<number>()
  for (const entry of byPlan) {
    if (entry.actualOrder < maxActualSeen) {
      reorderedPlanPositions.add(entry.planPos)
    }
    maxActualSeen = Math.max(maxActualSeen, entry.actualOrder)
  }

  for (const pair of pairs) {
    if (pair.observation !== 'MATCHED') continue
    const planPos = pair.evidence.planPosition
    if (planPos != null && reorderedPlanPositions.has(planPos)) {
      pair.observation = 'REORDERED'
    }
  }

  // Pass 5: remaining actual → REPEATED or ADDED
  const matchedResourceIds = new Set<string>()
  for (const pair of pairs) {
    if (!pair.actualOccurrenceId) continue
    const occ = occurrences.find((o) => o.id === pair.actualOccurrenceId)
    if (occ) matchedResourceIds.add(occ.resourceId)
  }

  const remainingIndexes = [...unmatchedActual].sort((a, b) => a - b)
  for (const index of remainingIndexes) {
    const occ = occurrences[index]!
    const isRepeat = matchedResourceIds.has(occ.resourceId)
    pushPair({
      plannedItemId: null,
      actualOccurrenceId: occ.id,
      observation: isRepeat ? 'REPEATED' : 'ADDED',
      confidence: isRepeat ? 0.85 : 0.9,
      evidence: {
        matchBasis: 'actual_only',
        actualOrder: index,
        notes: isRepeat ? 'resourceId already matched earlier' : undefined
      },
      plannedDurationUs: null,
      actualDurationUs: occ.durationServiceUs
    })
    matchedResourceIds.add(occ.resourceId)
  }

  // Pass 6: duration derivation (never invent planned duration)
  for (const pair of pairs) {
    pair.observation = deriveDurationObservation(
      pair.observation,
      pair.plannedDurationUs,
      pair.actualDurationUs,
      policy
    )
  }

  return pairs
}
