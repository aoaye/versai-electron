import { useCallback, useMemo, useState } from 'react'
import {
  createOrderedSelection,
  pointerSelectionIntent,
  primarySelectedId,
  reduceOrderedSelection,
  type OrderedSelectionState,
  type PointerModifiers
} from '../../../shared/orderedSelection'

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
}

/** Map a DOM mouse/keyboard event to platform-agnostic selection modifiers. */
export function pointerModifiersFromEvent(event: {
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}): PointerModifiers {
  return {
    mod: isMacPlatform() ? event.metaKey : event.ctrlKey,
    shift: event.shiftKey
  }
}

export interface UseOrderedSelectionResult {
  state: OrderedSelectionState
  selectedIds: string[]
  cursorId: string | null
  anchorId: string | null
  primaryId: string | null
  selectedCount: number
  isSelected: (id: string) => boolean
  replace: (id: string) => void
  toggle: (id: string, orderedIds: readonly string[]) => void
  range: (id: string, orderedIds: readonly string[]) => void
  additiveRange: (id: string, orderedIds: readonly string[]) => void
  moveCursor: (id: string, orderedIds: readonly string[], extend?: boolean) => void
  selectAll: (orderedIds: readonly string[]) => void
  clear: () => void
  reconcile: (orderedIds: readonly string[]) => void
  afterDelete: (orderedIdsBefore: readonly string[], deletedIds: readonly string[]) => void
  /** Apply pointer grammar from modifiers (replace / toggle / range / additiveRange). */
  applyPointer: (id: string, orderedIds: readonly string[], modifiers: PointerModifiers) => void
  applyPointerEvent: (
    id: string,
    orderedIds: readonly string[],
    event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }
  ) => void
}

export function useOrderedSelection(initialId: string | null = null): UseOrderedSelectionResult {
  const [state, setState] = useState(() => createOrderedSelection(initialId))

  const dispatch = useCallback((action: Parameters<typeof reduceOrderedSelection>[1]) => {
    setState((current) => reduceOrderedSelection(current, action))
  }, [])

  const replace = useCallback((id: string) => dispatch({ type: 'replace', id }), [dispatch])
  const toggle = useCallback(
    (id: string, orderedIds: readonly string[]) => dispatch({ type: 'toggle', id, orderedIds }),
    [dispatch]
  )
  const range = useCallback(
    (id: string, orderedIds: readonly string[]) => dispatch({ type: 'range', id, orderedIds }),
    [dispatch]
  )
  const additiveRange = useCallback(
    (id: string, orderedIds: readonly string[]) =>
      dispatch({ type: 'additiveRange', id, orderedIds }),
    [dispatch]
  )
  const moveCursor = useCallback(
    (id: string, orderedIds: readonly string[], extend = false) =>
      dispatch({ type: 'moveCursor', id, extend, orderedIds }),
    [dispatch]
  )
  const selectAll = useCallback(
    (orderedIds: readonly string[]) => dispatch({ type: 'selectAll', orderedIds }),
    [dispatch]
  )
  const clear = useCallback(() => dispatch({ type: 'clear' }), [dispatch])
  const reconcile = useCallback(
    (orderedIds: readonly string[]) => dispatch({ type: 'reconcile', orderedIds }),
    [dispatch]
  )
  const afterDelete = useCallback(
    (orderedIdsBefore: readonly string[], deletedIds: readonly string[]) =>
      dispatch({ type: 'afterDelete', orderedIdsBefore, deletedIds }),
    [dispatch]
  )

  const applyPointer = useCallback(
    (id: string, orderedIds: readonly string[], modifiers: PointerModifiers) => {
      const intent = pointerSelectionIntent(modifiers)
      switch (intent) {
        case 'toggle':
          dispatch({ type: 'toggle', id, orderedIds })
          break
        case 'range':
          dispatch({ type: 'range', id, orderedIds })
          break
        case 'additiveRange':
          dispatch({ type: 'additiveRange', id, orderedIds })
          break
        default:
          dispatch({ type: 'replace', id })
      }
    },
    [dispatch]
  )

  const applyPointerEvent = useCallback(
    (
      id: string,
      orderedIds: readonly string[],
      event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }
    ) => {
      applyPointer(id, orderedIds, pointerModifiersFromEvent(event))
    },
    [applyPointer]
  )

  const isSelected = useCallback(
    (id: string) => state.selectedIds.includes(id),
    [state.selectedIds]
  )

  return useMemo(
    () => ({
      state,
      selectedIds: state.selectedIds,
      cursorId: state.cursorId,
      anchorId: state.anchorId,
      primaryId: primarySelectedId(state),
      selectedCount: state.selectedIds.length,
      isSelected,
      replace,
      toggle,
      range,
      additiveRange,
      moveCursor,
      selectAll,
      clear,
      reconcile,
      afterDelete,
      applyPointer,
      applyPointerEvent
    }),
    [
      state,
      isSelected,
      replace,
      toggle,
      range,
      additiveRange,
      moveCursor,
      selectAll,
      clear,
      reconcile,
      afterDelete,
      applyPointer,
      applyPointerEvent
    ]
  )
}
