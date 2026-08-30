import type { DeckCommand } from './commands/types'
import type { NativeElement, NativeSlide } from './types'

function updateElementsCompound(
  slide: NativeSlide,
  elementIds: readonly string[],
  patch: (element: NativeElement) => NativeElement | null
): DeckCommand | null {
  const commands: DeckCommand[] = []
  for (const elementId of elementIds) {
    const element = slide.elements.find((candidate) => candidate.id === elementId)
    if (!element) continue
    const next = patch(element)
    if (!next) continue
    commands.push({
      type: 'updateElement',
      slideId: slide.id,
      elementId,
      element: next
    })
  }
  if (commands.length === 0) return null
  return commands.length === 1 ? commands[0]! : { type: 'compound', commands }
}

export function buildSetLockedCommand(
  slide: NativeSlide,
  elementIds: readonly string[],
  locked: boolean
): DeckCommand | null {
  return updateElementsCompound(slide, elementIds, (element) =>
    element.locked === locked ? null : { ...element, locked: locked || undefined }
  )
}

export function buildSetHiddenCommand(
  slide: NativeSlide,
  elementIds: readonly string[],
  hidden: boolean
): DeckCommand | null {
  return updateElementsCompound(slide, elementIds, (element) =>
    element.hidden === hidden ? null : { ...element, hidden: hidden || undefined }
  )
}

export function buildRenameElementCommand(
  slide: NativeSlide,
  elementId: string,
  name: string
): DeckCommand | null {
  const element = slide.elements.find((candidate) => candidate.id === elementId)
  if (!element) return null
  const trimmed = name.trim()
  if (trimmed.length === 0) {
    if (element.name === undefined) return null
    const rest = { ...element }
    delete rest.name
    return {
      type: 'updateElement',
      slideId: slide.id,
      elementId,
      element: rest
    }
  }
  if (element.name === trimmed) return null
  return {
    type: 'updateElement',
    slideId: slide.id,
    elementId,
    element: { ...element, name: trimmed }
  }
}

/**
 * Rewrite zIndex values so array order after sort matches the desired front-to-back order.
 * `orderedIdsFrontToBack[0]` becomes the topmost (highest zIndex).
 */
export function buildReorderZIndexCommand(
  slide: NativeSlide,
  orderedIdsFrontToBack: readonly string[]
): DeckCommand | null {
  const idSet = new Set(orderedIdsFrontToBack)
  const others = slide.elements
    .filter((element) => !idSet.has(element.id))
    .sort((a, b) => a.zIndex - b.zIndex)

  // Back (low z) → front (high z): others first in current order, then selection back-to-front.
  const backToFront = [
    ...others.map((element) => element.id),
    ...[...orderedIdsFrontToBack].reverse()
  ]
  // Prefer full-slide reorder when all elements are listed.
  const fullOrder =
    orderedIdsFrontToBack.length === slide.elements.length
      ? [...orderedIdsFrontToBack].reverse()
      : backToFront

  const commands: DeckCommand[] = []
  fullOrder.forEach((elementId, index) => {
    const element = slide.elements.find((candidate) => candidate.id === elementId)
    if (!element || element.zIndex === index) return
    commands.push({
      type: 'updateElement',
      slideId: slide.id,
      elementId,
      element: { ...element, zIndex: index }
    })
  })
  if (commands.length === 0) return null
  return { type: 'compound', commands }
}

/** Bring selected elements to the front (highest zIndex). */
export function buildBringToFrontCommand(
  slide: NativeSlide,
  elementIds: readonly string[]
): DeckCommand | null {
  if (elementIds.length === 0) return null
  const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex)
  const selected = new Set(elementIds)
  const rest = sorted.filter((element) => !selected.has(element.id)).map((element) => element.id)
  const moved = sorted.filter((element) => selected.has(element.id)).map((element) => element.id)
  // Front-to-back for buildReorderZIndexCommand: topmost first.
  return buildReorderZIndexCommand(slide, [...[...moved].reverse(), ...[...rest].reverse()])
}

/** Send selected elements to the back (lowest zIndex). */
export function buildSendToBackCommand(
  slide: NativeSlide,
  elementIds: readonly string[]
): DeckCommand | null {
  if (elementIds.length === 0) return null
  const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex)
  const selected = new Set(elementIds)
  const rest = sorted.filter((element) => !selected.has(element.id)).map((element) => element.id)
  const moved = sorted.filter((element) => selected.has(element.id)).map((element) => element.id)
  return buildReorderZIndexCommand(slide, [...[...rest].reverse(), ...[...moved].reverse()])
}

export function nextZIndex(slide: NativeSlide): number {
  if (slide.elements.length === 0) return 0
  return Math.max(...slide.elements.map((element) => element.zIndex)) + 1
}

export function createShapeElement(
  slide: NativeSlide,
  shapeType: 'rect' | 'ellipse' | 'line',
  id: string
): NativeElement {
  return {
    id,
    kind: 'shape',
    shapeType,
    transform:
      shapeType === 'line' ? { x: 20, y: 50, w: 60, h: 2 } : { x: 30, y: 30, w: 25, h: 25 },
    zIndex: nextZIndex(slide),
    boxStyle: {
      backgroundColor: shapeType === 'line' ? 'transparent' : 'rgba(255,255,255,0.35)',
      borderColor: '#ffffff',
      borderWidth: shapeType === 'line' ? 2 : 0
    }
  }
}

export function createImageElement(slide: NativeSlide, path: string, id: string): NativeElement {
  return {
    id,
    kind: 'image',
    transform: { x: 20, y: 20, w: 40, h: 40 },
    zIndex: nextZIndex(slide),
    asset: { kind: 'path', path },
    objectFit: 'contain'
  }
}

export function createVideoElement(slide: NativeSlide, path: string, id: string): NativeElement {
  return {
    id,
    kind: 'video',
    transform: { x: 15, y: 15, w: 50, h: 40 },
    zIndex: nextZIndex(slide),
    asset: { kind: 'path', path },
    muted: true,
    loop: false
  }
}

/** Clone elements for duplicate: offset transform and leave the source group. */
export function cloneElementsForDuplicate(elements: readonly NativeElement[]): NativeElement[] {
  return elements.map((element) => {
    const clone: NativeElement = {
      ...element,
      transform: {
        ...element.transform,
        x: Math.min(95, element.transform.x + 2),
        y: Math.min(95, element.transform.y + 2)
      }
    }
    delete clone.groupId
    return clone
  })
}

/** Build removeElement command(s) for unlocked selected ids only. */
export function buildRemoveUnlockedElementsCommand(
  slide: NativeSlide,
  elementIds: readonly string[]
): DeckCommand | null {
  const unlockedIds = elementIds.filter((id) => {
    const element = slide.elements.find((candidate) => candidate.id === id)
    return Boolean(element && !element.locked)
  })
  if (unlockedIds.length === 0) return null
  const commands: DeckCommand[] = unlockedIds.map((elementId) => ({
    type: 'removeElement',
    slideId: slide.id,
    elementId
  }))
  return commands.length === 1 ? commands[0]! : { type: 'compound', commands }
}

/** Element selection (incl. locked-only) must consume Delete before slide bulk delete. */
export function shouldConsumeElementDeleteKey(selectedElementIds: readonly string[]): boolean {
  return selectedElementIds.length > 0
}
