import type {
  OrderedSelectionAction,
  OrderedSelectionState,
  PointerModifiers,
  PointerSelectionIntent
} from './types'

export type {
  OrderedSelectionAction,
  OrderedSelectionState,
  PointerModifiers,
  PointerSelectionIntent
} from './types'

export function createOrderedSelection(initialId: string | null = null): OrderedSelectionState {
  if (!initialId) {
    return { selectedIds: [], cursorId: null, anchorId: null }
  }
  return { selectedIds: [initialId], cursorId: initialId, anchorId: initialId }
}

export function pointerSelectionIntent(modifiers: PointerModifiers): PointerSelectionIntent {
  if (modifiers.mod && modifiers.shift) return 'additiveRange'
  if (modifiers.shift) return 'range'
  if (modifiers.mod) return 'toggle'
  return 'replace'
}

function indexOf(orderedIds: readonly string[], id: string | null): number {
  if (!id) return -1
  return orderedIds.indexOf(id)
}

/** Keep selected ids in document order, dropping unknowns. */
export function orderSelectedIds(
  orderedIds: readonly string[],
  selectedIds: readonly string[]
): string[] {
  const selected = new Set(selectedIds)
  return orderedIds.filter((id) => selected.has(id))
}

function rangeIds(orderedIds: readonly string[], fromId: string | null, toId: string): string[] {
  const toIndex = indexOf(orderedIds, toId)
  if (toIndex < 0) return []
  const fromIndex = indexOf(orderedIds, fromId)
  if (fromIndex < 0) return [toId]
  const start = Math.min(fromIndex, toIndex)
  const end = Math.max(fromIndex, toIndex)
  return orderedIds.slice(start, end + 1)
}

/**
 * Nearest surviving id after deleting `deletedIds` from `orderedIdsBefore`.
 * Prefers the item at the first deleted cursor index among survivors, else the
 * previous survivor, else the first remaining id.
 */
export function nearestSurvivor(
  orderedIdsBefore: readonly string[],
  deletedIds: readonly string[],
  preferredId: string | null
): string | null {
  const deleted = new Set(deletedIds)
  const survivors = orderedIdsBefore.filter((id) => !deleted.has(id))
  if (survivors.length === 0) return null

  const preferredIndex =
    preferredId && deleted.has(preferredId)
      ? indexOf(orderedIdsBefore, preferredId)
      : preferredId
        ? indexOf(orderedIdsBefore, preferredId)
        : indexOf(orderedIdsBefore, deletedIds[0] ?? null)

  if (preferredId && !deleted.has(preferredId) && survivors.includes(preferredId)) {
    return preferredId
  }

  const pivot = preferredIndex >= 0 ? preferredIndex : 0
  for (let i = pivot; i < orderedIdsBefore.length; i += 1) {
    const id = orderedIdsBefore[i]
    if (!deleted.has(id)) return id
  }
  for (let i = pivot - 1; i >= 0; i -= 1) {
    const id = orderedIdsBefore[i]
    if (!deleted.has(id)) return id
  }
  return survivors[0] ?? null
}

function resolveAnchor(state: OrderedSelectionState, orderedIds: readonly string[]): string | null {
  if (state.anchorId && orderedIds.includes(state.anchorId)) return state.anchorId
  if (state.cursorId && orderedIds.includes(state.cursorId)) return state.cursorId
  return state.selectedIds.find((id) => orderedIds.includes(id)) ?? null
}

export function reduceOrderedSelection(
  state: OrderedSelectionState,
  action: OrderedSelectionAction
): OrderedSelectionState {
  switch (action.type) {
    case 'replace': {
      return {
        selectedIds: [action.id],
        cursorId: action.id,
        anchorId: action.id
      }
    }
    case 'toggle': {
      const isSelected = state.selectedIds.includes(action.id)
      const nextSelected = isSelected
        ? state.selectedIds.filter((id) => id !== action.id)
        : [...state.selectedIds, action.id]
      return {
        selectedIds: orderSelectedIds(action.orderedIds, nextSelected),
        cursorId: action.id,
        // Toggle sets a new range anchor (explorer grammar).
        anchorId: action.id
      }
    }
    case 'range': {
      const anchor = resolveAnchor(state, action.orderedIds)
      const ids = rangeIds(action.orderedIds, anchor, action.id)
      return {
        selectedIds: ids,
        cursorId: action.id,
        anchorId: anchor ?? action.id
      }
    }
    case 'additiveRange': {
      const anchor = resolveAnchor(state, action.orderedIds)
      const added = rangeIds(action.orderedIds, anchor, action.id)
      return {
        selectedIds: orderSelectedIds(action.orderedIds, [...state.selectedIds, ...added]),
        cursorId: action.id,
        anchorId: anchor ?? action.id
      }
    }
    case 'moveCursor': {
      if (action.extend) {
        const anchor = resolveAnchor(state, action.orderedIds)
        const ids = rangeIds(action.orderedIds, anchor, action.id)
        return {
          selectedIds: ids,
          cursorId: action.id,
          anchorId: anchor ?? action.id
        }
      }
      return {
        selectedIds: [action.id],
        cursorId: action.id,
        anchorId: action.id
      }
    }
    case 'selectAll': {
      if (action.orderedIds.length === 0) {
        return { selectedIds: [], cursorId: null, anchorId: null }
      }
      return {
        selectedIds: [...action.orderedIds],
        cursorId: action.orderedIds[action.orderedIds.length - 1] ?? null,
        anchorId: action.orderedIds[0] ?? null
      }
    }
    case 'clear': {
      // Collapse to cursor-only when possible so the inspector retains a target.
      if (state.cursorId) {
        return {
          selectedIds: [state.cursorId],
          cursorId: state.cursorId,
          anchorId: state.cursorId
        }
      }
      return { selectedIds: [], cursorId: null, anchorId: null }
    }
    case 'reconcile': {
      const selectedIds = orderSelectedIds(action.orderedIds, state.selectedIds)
      const cursorId =
        state.cursorId && action.orderedIds.includes(state.cursorId)
          ? state.cursorId
          : (selectedIds[0] ?? action.orderedIds[0] ?? null)
      const anchorId =
        state.anchorId && action.orderedIds.includes(state.anchorId) ? state.anchorId : cursorId
      const nextSelected = selectedIds.length > 0 ? selectedIds : cursorId ? [cursorId] : []
      return { selectedIds: nextSelected, cursorId, anchorId }
    }
    case 'afterDelete': {
      const deleted = new Set(action.deletedIds)
      const survivors = action.orderedIdsBefore.filter((id) => !deleted.has(id))
      const cursorId = nearestSurvivor(action.orderedIdsBefore, action.deletedIds, state.cursorId)
      const anchorId = nearestSurvivor(action.orderedIdsBefore, action.deletedIds, state.anchorId)
      const selectedIds = orderSelectedIds(
        survivors,
        state.selectedIds.filter((id) => !deleted.has(id))
      )
      const nextSelected = selectedIds.length > 0 ? selectedIds : cursorId ? [cursorId] : []
      return {
        selectedIds: nextSelected,
        cursorId,
        anchorId: anchorId ?? cursorId
      }
    }
  }
}

/** Primary slide for inspector/preview: cursor, else sole selection, else first selected. */
export function primarySelectedId(state: OrderedSelectionState): string | null {
  if (state.cursorId && state.selectedIds.includes(state.cursorId)) return state.cursorId
  if (state.selectedIds.length === 1) return state.selectedIds[0] ?? null
  return state.cursorId ?? state.selectedIds[0] ?? null
}

/**
 * Reorder so selected ids keep relative document order and land at `insertBeforeIndex`
 * in the pre-drag list (count of items before the drop marker).
 */
export function reorderPreservingSelection(
  orderedIds: readonly string[],
  selectedIds: readonly string[],
  insertBeforeIndex: number
): string[] {
  const selected = new Set(selectedIds)
  const moving = orderedIds.filter((id) => selected.has(id))
  if (moving.length === 0) return [...orderedIds]
  const remaining = orderedIds.filter((id) => !selected.has(id))
  const removedBefore = orderedIds
    .slice(0, Math.max(0, insertBeforeIndex))
    .filter((id) => selected.has(id)).length
  const adjusted = Math.max(0, Math.min(remaining.length, insertBeforeIndex - removedBefore))
  return [...remaining.slice(0, adjusted), ...moving, ...remaining.slice(adjusted)]
}

/**
 * Map a sortable drop target to an insert-before index in the pre-drag list.
 * Moving downward places the block after the hovered item (so the last slot is reachable).
 */
export function dropInsertBeforeIndex(
  orderedIds: readonly string[],
  activeId: string,
  overId: string
): number | null {
  const activeIndex = orderedIds.indexOf(activeId)
  const overIndex = orderedIds.indexOf(overId)
  if (activeIndex < 0 || overIndex < 0) return null
  if (activeIndex === overIndex) return null
  return activeIndex < overIndex ? overIndex + 1 : overIndex
}
