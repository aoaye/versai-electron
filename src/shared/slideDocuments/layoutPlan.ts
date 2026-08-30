import { stableUuid } from './stableIds'
import type { LayoutPlaceholderRole, NativeElement, NativeSlide, NativeSlideLayout } from './types'

export type LayoutApplyMode = 'replace' | 'mapPlaceholders' | 'duplicateSlide'

export interface LayoutApplyPlan {
  mode: LayoutApplyMode
  layoutId: string
  sourceSlideId: string
  /** Elements that would be removed (replace) or left unmatched (map). */
  removedElementIds: string[]
  /** Authored elements with no compatible placeholder mapping. */
  unmatchedAuthoredElementIds: string[]
  /** Placeholder ids that receive no authored content. */
  unmatchedPlaceholderIds: string[]
  /** True when applying would destroy authored content without an explicit confirm. */
  requiresDestructiveConfirm: boolean
  /** Preview of the resulting slide (ids may be temporary for duplicate). */
  previewSlide: NativeSlide
  mapping: Array<{ placeholderId: string; sourceElementId?: string; layoutElementId: string }>
}

export interface PlanLayoutApplicationOptions {
  mode: LayoutApplyMode
  /** Explicit placeholderId → authored elementId map for mapPlaceholders. */
  placeholderMap?: Record<string, string>
  /** Required when the plan would delete unmatched authored content. */
  confirmDestructive?: boolean
  seed?: string
}

function cloneElement(element: NativeElement, id: string): NativeElement {
  return { ...element, id }
}

function compatibleRole(element: NativeElement, role: LayoutPlaceholderRole): boolean {
  if (role === 'title' || role === 'body' || role === 'custom') {
    return element.kind === 'richText'
  }
  if (role === 'media') {
    return element.kind === 'image' || element.kind === 'video'
  }
  if (role === 'background') {
    return true
  }
  return false
}

function autoMap(slide: NativeSlide, layout: NativeSlideLayout): Map<string, string> {
  const map = new Map<string, string>()
  const used = new Set<string>()
  for (const placeholder of layout.placeholders) {
    const candidate = slide.elements.find(
      (element) => !used.has(element.id) && compatibleRole(element, placeholder.role)
    )
    if (candidate) {
      map.set(placeholder.id, candidate.id)
      used.add(candidate.id)
    }
  }
  return map
}

function buildMappedElements(
  slide: NativeSlide,
  layout: NativeSlideLayout,
  map: Map<string, string>,
  seed: string
): {
  elements: NativeElement[]
  mapping: LayoutApplyPlan['mapping']
  unmatchedAuthoredElementIds: string[]
  unmatchedPlaceholderIds: string[]
} {
  const mapping: LayoutApplyPlan['mapping'] = []
  const elements: NativeElement[] = []
  const matchedAuthored = new Set<string>()

  for (const placeholder of layout.placeholders) {
    const layoutElement = layout.elements.find((el) => el.id === placeholder.elementId)
    if (!layoutElement) continue
    const sourceElementId = map.get(placeholder.id)
    const newId = stableUuid(`${seed}:layout:${layout.id}:${placeholder.id}`)
    if (sourceElementId) {
      const source = slide.elements.find((el) => el.id === sourceElementId)
      if (source && compatibleRole(source, placeholder.role)) {
        matchedAuthored.add(source.id)
        // Keep authored content/asset; take geometry/style scaffolding from layout element.
        const merged: NativeElement = {
          ...cloneElement(layoutElement, newId),
          ...(source.kind === 'richText' && layoutElement.kind === 'richText'
            ? { content: source.content }
            : {}),
          ...(source.kind === 'image' && layoutElement.kind === 'image'
            ? {
                asset: source.asset,
                objectFit: source.objectFit,
                crop: source.crop,
                focalPoint: source.focalPoint
              }
            : {}),
          ...(source.kind === 'video' && layoutElement.kind === 'video'
            ? { asset: source.asset, muted: source.muted, loop: source.loop, poster: source.poster }
            : {})
        }
        elements.push(merged)
        mapping.push({
          placeholderId: placeholder.id,
          sourceElementId: source.id,
          layoutElementId: layoutElement.id
        })
        continue
      }
    }
    elements.push(cloneElement(layoutElement, newId))
    mapping.push({ placeholderId: placeholder.id, layoutElementId: layoutElement.id })
  }

  // Preserve non-placeholder layout chrome (elements not referenced by placeholders).
  const placeholderElementIds = new Set(layout.placeholders.map((p) => p.elementId))
  for (const layoutElement of layout.elements) {
    if (placeholderElementIds.has(layoutElement.id)) continue
    elements.push(
      cloneElement(layoutElement, stableUuid(`${seed}:layout-chrome:${layoutElement.id}`))
    )
  }

  const unmatchedAuthoredElementIds = slide.elements
    .filter((el) => !matchedAuthored.has(el.id))
    .map((el) => el.id)
  const unmatchedPlaceholderIds = layout.placeholders
    .filter((ph) => !map.has(ph.id))
    .map((ph) => ph.id)

  return { elements, mapping, unmatchedAuthoredElementIds, unmatchedPlaceholderIds }
}

export function planLayoutApplication(
  slide: NativeSlide,
  layout: NativeSlideLayout,
  options: PlanLayoutApplicationOptions
): LayoutApplyPlan {
  const seed = options.seed ?? `layout-apply:${slide.id}:${layout.id}`
  const mode = options.mode

  if (mode === 'duplicateSlide') {
    const map = options.placeholderMap
      ? new Map(Object.entries(options.placeholderMap))
      : autoMap(slide, layout)
    const built = buildMappedElements(slide, layout, map, seed)
    const previewSlide: NativeSlide = {
      id: stableUuid(`${seed}:dup-slide`),
      ...(layout.background ? { background: layout.background } : {}),
      elements: built.elements,
      layoutId: layout.id,
      ...(slide.notes !== undefined ? { notes: slide.notes } : {})
    }
    return {
      mode,
      layoutId: layout.id,
      sourceSlideId: slide.id,
      removedElementIds: [],
      unmatchedAuthoredElementIds: built.unmatchedAuthoredElementIds,
      unmatchedPlaceholderIds: built.unmatchedPlaceholderIds,
      requiresDestructiveConfirm: false,
      previewSlide,
      mapping: built.mapping
    }
  }

  if (mode === 'replace') {
    const requiresDestructiveConfirm = slide.elements.length > 0
    if (requiresDestructiveConfirm && !options.confirmDestructive) {
      // Still produce a preview, but flag confirmation requirement.
    }
    const elements = layout.elements.map((el) =>
      cloneElement(el, stableUuid(`${seed}:replace:${el.id}`))
    )
    const previewSlide: NativeSlide = {
      ...slide,
      ...(layout.background ? { background: layout.background } : {}),
      elements,
      layoutId: layout.id
    }
    return {
      mode,
      layoutId: layout.id,
      sourceSlideId: slide.id,
      removedElementIds: slide.elements.map((el) => el.id),
      unmatchedAuthoredElementIds: slide.elements.map((el) => el.id),
      unmatchedPlaceholderIds: [],
      requiresDestructiveConfirm,
      previewSlide,
      mapping: layout.placeholders.map((ph) => ({
        placeholderId: ph.id,
        layoutElementId: ph.elementId
      }))
    }
  }

  // mapPlaceholders
  const map = options.placeholderMap
    ? new Map(Object.entries(options.placeholderMap))
    : autoMap(slide, layout)
  const built = buildMappedElements(slide, layout, map, seed)
  const requiresDestructiveConfirm = built.unmatchedAuthoredElementIds.length > 0
  // Never silently drop unmatched authored content: keep them appended unless confirmed replace-like drop.
  const retained =
    requiresDestructiveConfirm && !options.confirmDestructive
      ? slide.elements
          .filter((el) => built.unmatchedAuthoredElementIds.includes(el.id))
          .map((el) => cloneElement(el, stableUuid(`${seed}:retain:${el.id}`)))
      : []
  const previewSlide: NativeSlide = {
    ...slide,
    ...(layout.background ? { background: layout.background } : {}),
    elements: [...built.elements, ...retained],
    layoutId: layout.id
  }
  return {
    mode,
    layoutId: layout.id,
    sourceSlideId: slide.id,
    removedElementIds:
      options.confirmDestructive && requiresDestructiveConfirm
        ? built.unmatchedAuthoredElementIds
        : [],
    unmatchedAuthoredElementIds: built.unmatchedAuthoredElementIds,
    unmatchedPlaceholderIds: built.unmatchedPlaceholderIds,
    requiresDestructiveConfirm,
    previewSlide,
    mapping: built.mapping
  }
}

export function assertLayoutPlanApplicable(
  plan: LayoutApplyPlan,
  confirmDestructive?: boolean
): void {
  // mapPlaceholders may retain unmatched content when confirmDestructive is false —
  // only block when the plan would actually remove elements.
  if (plan.removedElementIds.length > 0 && !confirmDestructive) {
    throw new Error(
      `Applying layout "${plan.layoutId}" would remove authored elements (${plan.removedElementIds.join(', ') || 'none'}). Pass confirmDestructive: true after operator confirmation.`
    )
  }
}

export function summarizeLayoutPlan(plan: LayoutApplyPlan): string {
  const parts = [
    `Mode: ${plan.mode}`,
    `Mapped placeholders: ${plan.mapping.filter((m) => m.sourceElementId).length}`,
    `Unmatched authored: ${plan.unmatchedAuthoredElementIds.length}`,
    `Would remove: ${plan.removedElementIds.length}`
  ]
  if (plan.removedElementIds.length > 0) {
    parts.push('Destructive confirmation required')
  } else if (plan.requiresDestructiveConfirm) {
    parts.push('Unmatched content will be retained unless confirmed')
  }
  return parts.join(' · ')
}
