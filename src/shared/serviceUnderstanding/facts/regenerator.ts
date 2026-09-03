import { mergeFactPolicy, type FactExtractionPolicy } from './policy'
import type { FactConflict, FactOccurrence, FactOverride, FactOverrideKind } from './types'

export interface ReapplyFactOverridesResult {
  occurrences: FactOccurrence[]
  conflicts: Omit<FactConflict, 'id' | 'createdAt'>[]
}

function cloneOccurrence(occurrence: FactOccurrence): FactOccurrence {
  return {
    ...occurrence,
    payload: { ...occurrence.payload, canonicalIds: [...(occurrence.payload.canonicalIds ?? [])] },
    evidence: {
      segmentIds: [...occurrence.evidence.segmentIds],
      eventIds: [...occurrence.evidence.eventIds],
      charStart: occurrence.evidence.charStart ?? null,
      charEnd: occurrence.evidence.charEnd ?? null
    }
  }
}

function findIndex(occurrences: FactOccurrence[], id: string): number {
  return occurrences.findIndex((o) => o.id === id)
}

function renumber(occurrences: FactOccurrence[]): FactOccurrence[] {
  return occurrences
    .sort((a, b) => a.startServiceUs - b.startServiceUs || a.sequence - b.sequence)
    .map((o, i) => ({ ...o, sequence: i + 1 }))
}

function applyConfirm(
  occurrences: FactOccurrence[],
  override: FactOverride
): FactOccurrence[] | null {
  const targets = new Set(override.targetOccurrenceIds)
  if (targets.size === 0) return null
  const missing = [...targets].filter((id) => findIndex(occurrences, id) < 0)
  if (missing.length > 0) return null

  return occurrences.map((o) => {
    if (!targets.has(o.id)) return o
    if (o.status === 'DISMISSED') return o
    return {
      ...o,
      status: 'CONFIRMED',
      confidence: Math.max(o.confidence, 0.95),
      payload: {
        ...o.payload,
        notes: [o.payload.notes, 'operator_confirm'].filter(Boolean).join('; ')
      }
    }
  })
}

function applyDismiss(
  occurrences: FactOccurrence[],
  override: FactOverride
): FactOccurrence[] | null {
  const targets = new Set(override.targetOccurrenceIds)
  if (targets.size === 0) return null
  const missing = [...targets].filter((id) => findIndex(occurrences, id) < 0)
  if (missing.length > 0) return null

  return occurrences.map((o) =>
    targets.has(o.id)
      ? {
          ...o,
          status: 'DISMISSED' as const,
          payload: {
            ...o.payload,
            notes: [o.payload.notes, 'operator_dismiss'].filter(Boolean).join('; ')
          }
        }
      : o
  )
}

function applyEditLabel(
  occurrences: FactOccurrence[],
  override: FactOverride
): FactOccurrence[] | null {
  const targetId = override.targetOccurrenceIds[0]
  const label = override.editLabel?.trim()
  if (!targetId || !label) return null
  const index = findIndex(occurrences, targetId)
  if (index < 0) return null
  const target = occurrences[index]!
  // Soft label tweaks on INTERPRETED only — never rewrite DISPLAYED factual labels.
  if (target.source === 'FACTUAL' || target.kind.startsWith('DISPLAYED_')) return null

  return occurrences.map((o, i) =>
    i === index
      ? {
          ...o,
          payload: {
            ...o.payload,
            label,
            notes: [o.payload.notes, 'operator_edit_label'].filter(Boolean).join('; ')
          }
        }
      : o
  )
}

/**
 * Reapply append-only overrides onto a freshly extracted occurrence list.
 * Stale anchors produce conflicts instead of silent drops.
 */
export function reapplyFactOverrides(
  baseOccurrences: readonly FactOccurrence[],
  overrides: readonly FactOverride[],
  policyOverrides?: Partial<FactExtractionPolicy>
): ReapplyFactOverridesResult {
  void policyOverrides
  const policy = mergeFactPolicy(policyOverrides)
  void policy
  let occurrences = baseOccurrences.map(cloneOccurrence)
  const conflicts: ReapplyFactOverridesResult['conflicts'] = []

  for (const override of overrides) {
    let next: FactOccurrence[] | null = null
    const kind = override.kind as FactOverrideKind

    switch (kind) {
      case 'confirm':
        next = applyConfirm(occurrences, override)
        break
      case 'dismiss':
        next = applyDismiss(occurrences, override)
        break
      case 'edit_label':
        next = applyEditLabel(occurrences, override)
        break
      default:
        next = null
    }

    if (next == null) {
      const missing = override.targetOccurrenceIds.filter((id) => findIndex(occurrences, id) < 0)
      let conflictKind: FactConflict['kind'] = 'stale_occurrence'
      if (missing.length > 0) conflictKind = 'missing_occurrence'
      else if (kind === 'confirm') conflictKind = 'invalid_confirm'
      else if (kind === 'dismiss') conflictKind = 'invalid_dismiss'
      else if (kind === 'edit_label') conflictKind = 'invalid_edit_label'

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
