import type {
  ServiceTimelineSegment,
  TimelineConflict,
  TimelineOverride,
  TimelineOverrideKind
} from './types'

export interface ReapplyOverridesResult {
  segments: ServiceTimelineSegment[]
  conflicts: Omit<TimelineConflict, 'id' | 'createdAt'>[]
}

function cloneSegment(segment: ServiceTimelineSegment, id: string): ServiceTimelineSegment {
  return {
    ...segment,
    id,
    evidenceEventIds: [...segment.evidenceEventIds],
    linkedResources: segment.linkedResources.map((r) => ({
      ...r,
      evidenceEventIds: [...r.evidenceEventIds]
    }))
  }
}

function findSegmentIndex(segments: ServiceTimelineSegment[], segmentId: string): number {
  return segments.findIndex((s) => s.id === segmentId)
}

function applyRelabel(
  segments: ServiceTimelineSegment[],
  override: TimelineOverride
): ServiceTimelineSegment[] | null {
  const targetId = override.targetSegmentIds[0]
  if (!targetId || override.phase == null) return null
  const index = findSegmentIndex(segments, targetId)
  if (index < 0) return null
  return segments.map((s, i) =>
    i === index && s.kind === 'PHASE' ? { ...s, phase: override.phase! } : s
  )
}

function applyMarkUnknown(
  segments: ServiceTimelineSegment[],
  override: TimelineOverride
): ServiceTimelineSegment[] | null {
  const targetId = override.targetSegmentIds[0]
  if (!targetId) return null
  const index = findSegmentIndex(segments, targetId)
  if (index < 0) return null
  return segments.map((s, i) =>
    i === index && s.kind === 'PHASE' ? { ...s, phase: 'UNCERTAIN', confidence: 0.2 } : s
  )
}

function applyAdjustBoundary(
  segments: ServiceTimelineSegment[],
  override: TimelineOverride
): ServiceTimelineSegment[] | null {
  const targetId = override.targetSegmentIds[0]
  if (!targetId || override.endServiceUs == null) return null
  const index = findSegmentIndex(segments, targetId)
  if (index < 0) return null
  const segment = segments[index]!
  if (override.endServiceUs <= segment.startServiceUs) return null
  const next = [...segments]
  next[index] = { ...segment, endServiceUs: override.endServiceUs }
  if (index + 1 < next.length) {
    const following = next[index + 1]!
    if (following.startServiceUs < override.endServiceUs) {
      next[index + 1] = { ...following, startServiceUs: override.endServiceUs }
    }
  }
  return next
}

function applySplit(
  segments: ServiceTimelineSegment[],
  override: TimelineOverride,
  idFactory: (index: number) => string
): ServiceTimelineSegment[] | null {
  const targetId = override.targetSegmentIds[0]
  const splitAt = override.startServiceUs
  if (!targetId || splitAt == null) return null
  const index = findSegmentIndex(segments, targetId)
  if (index < 0) return null
  const original = segments[index]!
  if (original.kind !== 'PHASE') return null
  const end = original.endServiceUs ?? splitAt + 1
  if (splitAt <= original.startServiceUs || splitAt >= end) return null

  const left = cloneSegment(original, idFactory(index))
  left.endServiceUs = splitAt
  const right = cloneSegment(original, idFactory(index + 1))
  right.startServiceUs = splitAt

  return [...segments.slice(0, index), left, right, ...segments.slice(index + 1)]
}

function applyMerge(
  segments: ServiceTimelineSegment[],
  override: TimelineOverride,
  idFactory: (index: number) => string
): ServiceTimelineSegment[] | null {
  if (override.targetSegmentIds.length < 2) return null
  const indices = override.targetSegmentIds
    .map((id) => findSegmentIndex(segments, id))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)
  if (indices.length !== override.targetSegmentIds.length) return null
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] !== indices[i - 1]! + 1) return null
  }
  const first = segments[indices[0]!]!
  const last = segments[indices[indices.length - 1]!]!
  if (first.kind !== 'PHASE' || last.kind !== 'PHASE') return null
  const merged = cloneSegment(first, idFactory(indices[0]!))
  merged.endServiceUs = last.endServiceUs
  merged.confidence = Math.min(first.confidence ?? 1, last.confidence ?? 1)
  merged.evidenceEventIds = [...new Set(indices.flatMap((i) => segments[i]!.evidenceEventIds))]
  merged.linkedResources = indices.flatMap((i) => segments[i]!.linkedResources)

  const before = segments.slice(0, indices[0])
  const after = segments.slice(indices[indices.length - 1]! + 1)
  return [...before, merged, ...after]
}

/**
 * Reapply append-only overrides onto a freshly built segment list.
 * Stale anchors produce conflicts instead of silent drops.
 */
export function reapplyOverrides(
  baseSegments: readonly ServiceTimelineSegment[],
  overrides: readonly TimelineOverride[],
  options?: {
    idFactory?: (sequence: number) => string
  }
): ReapplyOverridesResult {
  let segments = baseSegments.map((s) => cloneSegment(s, s.id))
  const conflicts: ReapplyOverridesResult['conflicts'] = []
  let idCounter = segments.length * 10

  const idFactory =
    options?.idFactory ??
    ((n: number) => {
      idCounter += 1
      return `override-seg-${idCounter}-${n}`
    })

  for (const override of overrides) {
    let next: ServiceTimelineSegment[] | null = null
    const kind = override.kind as TimelineOverrideKind

    switch (kind) {
      case 'relabel':
        next = applyRelabel(segments, override)
        break
      case 'mark_unknown':
        next = applyMarkUnknown(segments, override)
        break
      case 'adjust_boundary':
        next = applyAdjustBoundary(segments, override)
        break
      case 'split':
        next = applySplit(segments, override, idFactory)
        break
      case 'merge':
        next = applyMerge(segments, override, idFactory)
        break
      default:
        next = null
    }

    if (next == null) {
      const missing = override.targetSegmentIds.filter((id) => findSegmentIndex(segments, id) < 0)
      conflicts.push({
        overrideId: override.id,
        kind: missing.length > 0 ? 'missing_segment' : 'boundary_mismatch',
        detail:
          missing.length > 0
            ? `Override ${override.id} targets missing segment(s): ${missing.join(', ')}`
            : `Override ${override.id} (${override.kind}) could not be applied`
      })
      continue
    }
    segments = next
  }

  return { segments, conflicts }
}
