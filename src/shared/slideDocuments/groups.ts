import { LEGACY_PROJECTION_GROUP_PREFIX } from './migrate'
import { stableUuid } from './stableIds'
import {
  MAX_GROUP_DEPTH,
  type NativeElement,
  type NativeSlide,
  type SlideGroup,
  type Transform
} from './types'
import type { DeckCommand } from './commands/types'
import { rotatedAabb } from '../designCanvas/hitTest'
import { transformRotation } from '../designCanvas/transformOps'

/** True when a groupId is a reserved legacy projection marker, not an operator group. */
export function isLegacyGroupId(groupId: string | undefined): boolean {
  return typeof groupId === 'string' && groupId.startsWith(LEGACY_PROJECTION_GROUP_PREFIX)
}

/** Operator-facing group ids only — excludes legacy layout/flat markers. */
export function isOperatorGroupId(groupId: string | undefined): boolean {
  return typeof groupId === 'string' && groupId.length > 0 && !isLegacyGroupId(groupId)
}

export function groupDepth(
  groupId: string,
  groups: readonly SlideGroup[],
  visited = new Set<string>()
): number {
  if (visited.has(groupId)) return Number.POSITIVE_INFINITY
  visited.add(groupId)
  const entry = groups.find((group) => group.id === groupId)
  if (!entry?.parentGroupId) return 1
  return 1 + groupDepth(entry.parentGroupId, groups, visited)
}

export function collectGroupMemberIds(slide: NativeSlide, groupId: string): string[] {
  const childGroupIds = new Set<string>()
  const walk = (id: string): void => {
    childGroupIds.add(id)
    for (const group of slide.groups ?? []) {
      if (group.parentGroupId === id) walk(group.id)
    }
  }
  walk(groupId)
  return slide.elements
    .filter((element) => element.groupId !== undefined && childGroupIds.has(element.groupId))
    .map((element) => element.id)
}

function visualBounds(transform: Transform): {
  x: number
  y: number
  w: number
  h: number
} {
  return rotatedAabb(
    { x: transform.x, y: transform.y, w: transform.w, h: transform.h },
    transformRotation(transform)
  )
}

/**
 * Max absolute delta between corresponding visual-bound edges.
 * Used by ungroup inverse tests (≤ 0.01 document units).
 */
export function maxVisualBoundsDelta(a: Transform, b: Transform): number {
  const left = visualBounds(a)
  const right = visualBounds(b)
  return Math.max(
    Math.abs(left.x - right.x),
    Math.abs(left.y - right.y),
    Math.abs(left.w - right.w),
    Math.abs(left.h - right.h)
  )
}

export type GroupCommandResult =
  | { ok: true; command: DeckCommand; groupId: string }
  | { ok: false; reason: 'too_few' | 'depth_exceeded' | 'legacy' | 'locked_only' }

/**
 * Group selected elements under a new operator group.
 * Rejects legacy groupIds, empty/single selections, and depth > MAX_GROUP_DEPTH.
 */
export function buildGroupElementsCommand(
  slide: NativeSlide,
  elementIds: readonly string[],
  options: { seed?: string; name?: string; parentGroupId?: string } = {}
): GroupCommandResult {
  const uniqueIds = [...new Set(elementIds)]
  if (uniqueIds.length < 2) return { ok: false, reason: 'too_few' }

  const elements = uniqueIds
    .map((id) => slide.elements.find((element) => element.id === id))
    .filter((element): element is NativeElement => element !== undefined)

  if (elements.length < 2) return { ok: false, reason: 'too_few' }
  if (elements.some((element) => isLegacyGroupId(element.groupId))) {
    return { ok: false, reason: 'legacy' }
  }

  const parentGroupId = options.parentGroupId
  if (parentGroupId && isLegacyGroupId(parentGroupId)) {
    return { ok: false, reason: 'legacy' }
  }

  const groups = slide.groups ?? []
  const nextDepth = parentGroupId ? groupDepth(parentGroupId, groups) + 1 : 1
  if (nextDepth > MAX_GROUP_DEPTH) return { ok: false, reason: 'depth_exceeded' }

  const seed = options.seed ?? `${Date.now()}:${Math.random()}`
  const groupId = stableUuid(`deck-group:${seed}`)
  const groupEntry: SlideGroup = {
    id: groupId,
    ...(options.name ? { name: options.name } : {}),
    ...(parentGroupId ? { parentGroupId } : {})
  }

  const elementCommands: DeckCommand[] = elements.map((element) => ({
    type: 'updateElement' as const,
    slideId: slide.id,
    elementId: element.id,
    element: { ...element, groupId }
  }))

  const selectedIdSet = new Set(elements.map((element) => element.id))
  const referencedGroupIds = new Set<string>()
  for (const element of slide.elements) {
    const nextGroupId = selectedIdSet.has(element.id) ? groupEntry.id : element.groupId
    if (typeof nextGroupId === 'string' && isOperatorGroupId(nextGroupId)) {
      referencedGroupIds.add(nextGroupId)
    }
  }
  referencedGroupIds.add(groupEntry.id)
  if (groupEntry.parentGroupId) referencedGroupIds.add(groupEntry.parentGroupId)
  // Keep ancestors of referenced groups so nested registries stay valid.
  let grew = true
  while (grew) {
    grew = false
    for (const group of groups) {
      if (
        referencedGroupIds.has(group.id) &&
        group.parentGroupId &&
        !referencedGroupIds.has(group.parentGroupId)
      ) {
        referencedGroupIds.add(group.parentGroupId)
        grew = true
      }
    }
  }
  const nextGroups = [
    ...groups.filter((group) => referencedGroupIds.has(group.id) && group.id !== groupEntry.id),
    groupEntry
  ]
  return {
    ok: true,
    groupId,
    command: {
      type: 'compound',
      commands: [
        ...elementCommands,
        {
          type: 'updateSlideFields',
          slideId: slide.id,
          fields: { groups: nextGroups }
        }
      ]
    }
  }
}

export type UngroupCommandResult =
  | { ok: true; command: DeckCommand; beforeTransforms: Map<string, Transform> }
  | { ok: false; reason: 'not_grouped' | 'legacy' }

/**
 * Ungroup elements: clear operator groupId and drop the registry entry when unused.
 * Element transforms are unchanged (absolute), so visual bounds delta is 0.
 */
export function buildUngroupElementsCommand(
  slide: NativeSlide,
  elementIds: readonly string[]
): UngroupCommandResult {
  const uniqueIds = [...new Set(elementIds)]
  const elements = uniqueIds
    .map((id) => slide.elements.find((element) => element.id === id))
    .filter((element): element is NativeElement => element !== undefined)

  const groupIds = new Set(
    elements.map((element) => element.groupId).filter((id): id is string => isOperatorGroupId(id))
  )
  if (groupIds.size === 0) {
    if (elements.some((element) => isLegacyGroupId(element.groupId))) {
      return { ok: false, reason: 'legacy' }
    }
    return { ok: false, reason: 'not_grouped' }
  }

  const beforeTransforms = new Map<string, Transform>()
  const memberIds = new Set<string>()
  for (const groupId of groupIds) {
    for (const id of collectGroupMemberIds(slide, groupId)) memberIds.add(id)
  }

  const elementCommands: DeckCommand[] = []
  for (const element of slide.elements) {
    if (!memberIds.has(element.id)) continue
    if (!isOperatorGroupId(element.groupId)) continue
    beforeTransforms.set(element.id, { ...element.transform })
    const rest = { ...element }
    delete rest.groupId
    elementCommands.push({
      type: 'updateElement',
      slideId: slide.id,
      elementId: element.id,
      element: rest
    })
  }

  const remainingGroups = (slide.groups ?? []).filter((group) => {
    if (groupIds.has(group.id)) return false
    // Drop orphan children of removed groups
    if (group.parentGroupId && groupIds.has(group.parentGroupId)) return false
    return true
  })

  return {
    ok: true,
    beforeTransforms,
    command: {
      type: 'compound',
      commands: [
        ...elementCommands,
        {
          type: 'updateSlideFields',
          slideId: slide.id,
          fields: { groups: remainingGroups.length > 0 ? remainingGroups : undefined }
        }
      ]
    }
  }
}

/**
 * Apply a transform delta to every member of a group (and nested child groups).
 * Children keep absolute transforms; the delta is applied uniformly.
 */
export function buildGroupTransformCommand(
  slide: NativeSlide,
  groupId: string,
  applyDelta: (transform: Transform) => Transform
): DeckCommand | null {
  if (isLegacyGroupId(groupId)) return null
  const memberIds = collectGroupMemberIds(slide, groupId)
  if (memberIds.length === 0) return null
  const commands: DeckCommand[] = []
  for (const elementId of memberIds) {
    const element = slide.elements.find((candidate) => candidate.id === elementId)
    if (!element || element.locked) continue
    commands.push({
      type: 'updateElement',
      slideId: slide.id,
      elementId,
      element: { ...element, transform: applyDelta(element.transform) }
    })
  }
  if (commands.length === 0) return null
  return commands.length === 1 ? commands[0]! : { type: 'compound', commands }
}
