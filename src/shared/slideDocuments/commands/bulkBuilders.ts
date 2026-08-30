import type { DeckCommand, SlideFieldPatch } from '../commands/types'
import type { NativeSlide } from '../types'
import { stableUuid } from '../stableIds'
import { reorderPreservingSelection } from '../../orderedSelection'

/** One undoable remove of many slides. Returns null when the deck would drop below one slide. */
export function buildBulkRemoveSlides(
  orderedIds: readonly string[],
  selectedIds: readonly string[]
): DeckCommand | null {
  if (selectedIds.length === 0) return null
  if (orderedIds.length - selectedIds.length < 1) return null
  return {
    type: 'compound',
    commands: selectedIds.map((slideId) => ({ type: 'removeSlide' as const, slideId }))
  }
}

/** Apply the same field patch to every selected slide as one undo entry. */
export function buildBulkUpdateSlideFields(
  slideIds: readonly string[],
  fields: SlideFieldPatch
): DeckCommand {
  return {
    type: 'compound',
    commands: slideIds.map((slideId) => ({
      type: 'updateSlideFields' as const,
      slideId,
      fields
    }))
  }
}

/**
 * Duplicate each selected slide (document order) immediately after its source.
 * New ids are minted from `seed`.
 */
export function buildBulkDuplicateSlides(
  documentSlides: readonly NativeSlide[],
  selectedIds: readonly string[],
  seed = `${Date.now()}:${Math.random()}`
): { command: DeckCommand; newIds: string[] } {
  const selected = new Set(selectedIds)
  const commands: DeckCommand[] = []
  const newIds: string[] = []
  // Walk original order; insert after each selected source, accounting for prior inserts.
  let insertOffset = 0
  documentSlides.forEach((slide, index) => {
    if (!selected.has(slide.id)) return
    const newId = stableUuid(`deck-editor:bulk-dup:${seed}:${slide.id}`)
    newIds.push(newId)
    const duplicated: NativeSlide = {
      ...slide,
      id: newId,
      elements: slide.elements.map((element, elementIndex) => ({
        ...element,
        id: stableUuid(`deck-editor:bulk-dup:${seed}:${slide.id}:el:${elementIndex}:${element.id}`),
        transform: { ...element.transform }
      }))
    }
    commands.push({
      type: 'insertSlide',
      slide: duplicated,
      index: index + 1 + insertOffset
    })
    insertOffset += 1
  })
  return {
    command: commands.length === 1 ? commands[0]! : { type: 'compound', commands },
    newIds
  }
}

/**
 * Build reorder commands that move `selectedIds` to `insertBeforeIndex` while
 * preserving their relative document order. Returns null when the order is unchanged.
 */
export function buildBulkReorderSlides(
  orderedIds: readonly string[],
  selectedIds: readonly string[],
  insertBeforeIndex: number
): DeckCommand | null {
  const nextOrder = reorderPreservingSelection(orderedIds, selectedIds, insertBeforeIndex)
  if (nextOrder.length !== orderedIds.length) return null
  if (nextOrder.every((id, index) => id === orderedIds[index])) return null

  const working = [...orderedIds]
  const commands: DeckCommand[] = []
  for (let toIndex = 0; toIndex < nextOrder.length; toIndex += 1) {
    const id = nextOrder[toIndex]!
    const fromIndex = working.indexOf(id)
    if (fromIndex === toIndex) continue
    working.splice(fromIndex, 1)
    working.splice(toIndex, 0, id)
    commands.push({ type: 'reorderSlide', slideId: id, toIndex })
  }
  if (commands.length === 0) return null
  return commands.length === 1 ? commands[0]! : { type: 'compound', commands }
}
