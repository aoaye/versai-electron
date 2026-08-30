import type {
  Rect,
  SafeAreaInsets,
  SnapCandidate,
  SnapGuide,
  SnapResult,
  SnapSourceKind
} from './types'

export const DEFAULT_SNAP_THRESHOLD = 0.75

export interface SnapSources {
  canvas?: boolean
  safeArea?: SafeAreaInsets | null
  guides?: readonly SnapGuide[]
  siblings?: readonly { id: string; x: number; y: number; w: number; h: number }[]
  /** Exclude these sibling ids (usually the moving selection). */
  excludeIds?: ReadonlySet<string>
}

function pushUnique(
  list: SnapCandidate[],
  kind: SnapSourceKind,
  orientation: 'horizontal' | 'vertical',
  position: number,
  sourceId?: string
): void {
  if (
    list.some(
      (candidate) =>
        candidate.kind === kind &&
        candidate.orientation === orientation &&
        Math.abs(candidate.position - position) < 1e-9 &&
        candidate.sourceId === sourceId
    )
  ) {
    return
  }
  list.push({ kind, orientation, position, ...(sourceId !== undefined ? { sourceId } : {}) })
}

export function collectSnapCandidates(sources: SnapSources): SnapCandidate[] {
  const candidates: SnapCandidate[] = []
  if (sources.canvas !== false) {
    for (const position of [0, 50, 100]) {
      pushUnique(candidates, 'canvas', 'vertical', position)
      pushUnique(candidates, 'canvas', 'horizontal', position)
    }
  }
  const safe = sources.safeArea
  if (safe) {
    pushUnique(candidates, 'safeArea', 'vertical', safe.left)
    pushUnique(candidates, 'safeArea', 'vertical', 100 - safe.right)
    pushUnique(candidates, 'safeArea', 'vertical', 50)
    pushUnique(candidates, 'safeArea', 'horizontal', safe.top)
    pushUnique(candidates, 'safeArea', 'horizontal', 100 - safe.bottom)
    pushUnique(candidates, 'safeArea', 'horizontal', 50)
  }
  for (const guide of sources.guides ?? []) {
    pushUnique(
      candidates,
      'guide',
      guide.orientation === 'vertical' ? 'vertical' : 'horizontal',
      guide.position,
      guide.id
    )
  }
  const exclude = sources.excludeIds ?? new Set<string>()
  for (const sibling of sources.siblings ?? []) {
    if (exclude.has(sibling.id)) continue
    for (const position of [sibling.x, sibling.x + sibling.w / 2, sibling.x + sibling.w]) {
      const kind: SnapSourceKind =
        position === sibling.x + sibling.w / 2 ? 'elementCentre' : 'elementEdge'
      pushUnique(candidates, kind, 'vertical', position, sibling.id)
    }
    for (const position of [sibling.y, sibling.y + sibling.h / 2, sibling.y + sibling.h]) {
      const kind: SnapSourceKind =
        position === sibling.y + sibling.h / 2 ? 'elementCentre' : 'elementEdge'
      pushUnique(candidates, kind, 'horizontal', position, sibling.id)
    }
  }
  return candidates
}

interface EdgeSample {
  value: number
  role: 'start' | 'centre' | 'end'
}

function edgesForRect(rect: Rect, axis: 'x' | 'y'): EdgeSample[] {
  if (axis === 'x') {
    return [
      { value: rect.x, role: 'start' },
      { value: rect.x + rect.w / 2, role: 'centre' },
      { value: rect.x + rect.w, role: 'end' }
    ]
  }
  return [
    { value: rect.y, role: 'start' },
    { value: rect.y + rect.h / 2, role: 'centre' },
    { value: rect.y + rect.h, role: 'end' }
  ]
}

function snapAxis(
  rect: Rect,
  axis: 'x' | 'y',
  candidates: readonly SnapCandidate[],
  threshold: number
): { delta: number; active: SnapCandidate[] } {
  const orientation = axis === 'x' ? 'vertical' : 'horizontal'
  const samples = edgesForRect(rect, axis)
  let bestDelta = 0
  let bestDistance = threshold + 1
  const active: SnapCandidate[] = []
  for (const sample of samples) {
    for (const candidate of candidates) {
      if (candidate.orientation !== orientation) continue
      const delta = candidate.position - sample.value
      const distance = Math.abs(delta)
      if (distance <= threshold && distance < bestDistance) {
        bestDistance = distance
        bestDelta = delta
        active.length = 0
        active.push(candidate)
      } else if (distance <= threshold && Math.abs(distance - bestDistance) < 1e-9) {
        active.push(candidate)
      }
    }
  }
  return { delta: bestDistance <= threshold ? bestDelta : 0, active }
}

/**
 * Snap a moving AABB (document %) to candidates. When `disabled`, returns the
 * input origin unchanged with no active indicators.
 */
export function snapRect(
  rect: Rect,
  sources: SnapSources,
  options: { threshold?: number; disabled?: boolean } = {}
): SnapResult {
  if (options.disabled) {
    return { x: rect.x, y: rect.y, snappedX: false, snappedY: false, active: [] }
  }
  const threshold = options.threshold ?? DEFAULT_SNAP_THRESHOLD
  const candidates = collectSnapCandidates(sources)
  const xSnap = snapAxis(rect, 'x', candidates, threshold)
  const ySnap = snapAxis(rect, 'y', candidates, threshold)
  return {
    x: rect.x + xSnap.delta,
    y: rect.y + ySnap.delta,
    snappedX: xSnap.delta !== 0,
    snappedY: ySnap.delta !== 0,
    active: [...xSnap.active, ...ySnap.active]
  }
}
