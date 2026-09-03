import type {
  AlignmentConflict,
  AlignmentOverride,
  AlignmentOverrideKind,
  AlignmentPair
} from './types'
import { mergePlanActualPolicy, type PlanActualAlignmentPolicy } from './policy'

export interface ReapplyAlignmentOverridesResult {
  pairs: AlignmentPair[]
  conflicts: Omit<AlignmentConflict, 'id' | 'createdAt'>[]
}

function clonePair(pair: AlignmentPair): AlignmentPair {
  return {
    ...pair,
    evidence: { ...pair.evidence }
  }
}

function findPairIndex(pairs: AlignmentPair[], pairId: string): number {
  return pairs.findIndex((p) => p.id === pairId)
}

function applyConfirm(
  pairs: AlignmentPair[],
  override: AlignmentOverride,
  policy: PlanActualAlignmentPolicy
): AlignmentPair[] | null {
  const targetId = override.targetPairIds[0]
  if (!targetId) return null
  const index = findPairIndex(pairs, targetId)
  if (index < 0) return null
  const target = pairs[index]!
  if (target.plannedItemId == null || target.actualOccurrenceId == null) return null

  return pairs.map((p, i) =>
    i === index
      ? {
          ...p,
          observation: 'MATCHED',
          confidence: policy.confirmConfidence,
          evidence: {
            ...p.evidence,
            matchBasis: 'override',
            notes: [p.evidence.notes, 'operator_confirm'].filter(Boolean).join('; ')
          }
        }
      : p
  )
}

function applyUnlink(pairs: AlignmentPair[], override: AlignmentOverride): AlignmentPair[] | null {
  const targetId = override.targetPairIds[0]
  if (!targetId) return null
  const index = findPairIndex(pairs, targetId)
  if (index < 0) return null
  const target = pairs[index]!

  // Split linked pair into SKIPPED planned + ADDED actual when both sides present
  const next = pairs.filter((_, i) => i !== index)
  let sequence = Math.max(0, ...next.map((p) => p.sequence))

  if (target.plannedItemId) {
    sequence += 1
    next.push({
      id: `${target.id}-unlinked-plan`,
      sequence,
      plannedItemId: target.plannedItemId,
      actualOccurrenceId: null,
      observation: 'SKIPPED',
      confidence: 0.9,
      evidence: {
        matchBasis: 'override',
        planPosition: target.evidence.planPosition,
        notes: 'operator_unlink'
      },
      plannedDurationUs: target.plannedDurationUs,
      actualDurationUs: null
    })
  }
  if (target.actualOccurrenceId) {
    sequence += 1
    next.push({
      id: `${target.id}-unlinked-actual`,
      sequence,
      plannedItemId: null,
      actualOccurrenceId: target.actualOccurrenceId,
      observation: 'ADDED',
      confidence: 0.9,
      evidence: {
        matchBasis: 'override',
        actualOrder: target.evidence.actualOrder,
        notes: 'operator_unlink'
      },
      plannedDurationUs: null,
      actualDurationUs: target.actualDurationUs
    })
  }

  return next.sort((a, b) => a.sequence - b.sequence)
}

function applyRemap(
  pairs: AlignmentPair[],
  override: AlignmentOverride,
  policy: PlanActualAlignmentPolicy
): AlignmentPair[] | null {
  const targetId = override.targetPairIds[0]
  if (!targetId) return null
  const index = findPairIndex(pairs, targetId)
  if (index < 0) return null

  const remappedPlanned = override.remappedPlannedItemId
  const remappedActual = override.remappedActualOccurrenceId
  if (!remappedPlanned && !remappedActual) return null

  // Clear any other pair currently claiming the remapped sides
  let next = pairs.map((p, i) => {
    if (i === index) return p
    let plannedItemId = p.plannedItemId
    let actualOccurrenceId = p.actualOccurrenceId
    let observation = p.observation
    if (remappedPlanned && p.plannedItemId === remappedPlanned) {
      plannedItemId = null
      observation = actualOccurrenceId ? 'ADDED' : observation
    }
    if (remappedActual && p.actualOccurrenceId === remappedActual) {
      actualOccurrenceId = null
      observation = plannedItemId ? 'SKIPPED' : observation
    }
    if (plannedItemId === p.plannedItemId && actualOccurrenceId === p.actualOccurrenceId) {
      return p
    }
    return {
      ...p,
      plannedItemId,
      actualOccurrenceId,
      observation:
        plannedItemId && actualOccurrenceId
          ? observation
          : plannedItemId
            ? 'SKIPPED'
            : actualOccurrenceId
              ? 'ADDED'
              : observation,
      evidence: {
        ...p.evidence,
        matchBasis: 'override' as const,
        notes: [p.evidence.notes, 'displaced_by_remap'].filter(Boolean).join('; ')
      }
    }
  })

  next = next.map((p, i) =>
    i === index
      ? {
          ...p,
          plannedItemId: remappedPlanned ?? p.plannedItemId,
          actualOccurrenceId: remappedActual ?? p.actualOccurrenceId,
          observation: 'MATCHED',
          confidence: policy.confirmConfidence,
          evidence: {
            ...p.evidence,
            matchBasis: 'override',
            notes: [p.evidence.notes, 'operator_remap'].filter(Boolean).join('; ')
          }
        }
      : p
  )

  const remapped = next[index]!
  if (remapped.plannedItemId == null || remapped.actualOccurrenceId == null) {
    return null
  }
  return next
}

/**
 * Reapply append-only overrides onto a freshly aligned pair list.
 * Stale anchors produce conflicts instead of silent drops.
 *
 * Pair ids from a fresh align may differ from override target ids; callers should
 * remap targets by planned/actual identity before calling when regenerating.
 */
export function reapplyAlignmentOverrides(
  basePairs: readonly AlignmentPair[],
  overrides: readonly AlignmentOverride[],
  policyOverrides?: Partial<PlanActualAlignmentPolicy>
): ReapplyAlignmentOverridesResult {
  const policy = mergePlanActualPolicy(policyOverrides)
  let pairs = basePairs.map(clonePair)
  const conflicts: ReapplyAlignmentOverridesResult['conflicts'] = []

  for (const override of overrides) {
    let next: AlignmentPair[] | null = null
    const kind = override.kind as AlignmentOverrideKind

    switch (kind) {
      case 'confirm':
        next = applyConfirm(pairs, override, policy)
        break
      case 'unlink':
        next = applyUnlink(pairs, override)
        break
      case 'remap':
        next = applyRemap(pairs, override, policy)
        break
      default:
        next = null
    }

    if (next == null) {
      const missing = override.targetPairIds.filter((id) => findPairIndex(pairs, id) < 0)
      let conflictKind: AlignmentConflict['kind'] = 'invalid_remap'
      if (missing.length > 0) conflictKind = 'stale_pair'
      else if (kind === 'remap' && !override.remappedPlannedItemId) {
        conflictKind = 'missing_planned'
      } else if (kind === 'remap' && !override.remappedActualOccurrenceId) {
        conflictKind = 'missing_actual'
      }

      conflicts.push({
        overrideId: override.id,
        kind: conflictKind,
        detail:
          missing.length > 0
            ? `Override ${override.id} targets missing pair(s): ${missing.join(', ')}`
            : `Override ${override.id} (${override.kind}) could not be applied`
      })
      continue
    }
    pairs = next
  }

  return { pairs, conflicts }
}
