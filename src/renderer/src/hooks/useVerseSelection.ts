import { useCallback, useMemo } from 'react'
import { formatReference, isVerseSelected } from '../../../shared/scriptureReference'
import type { ScriptureViewerColumns } from '../../../shared/scriptureViewerColumns'
import { nextVerseFromArrow, type VerseArrowKey } from '../utils/scriptureViewerLayout'
import {
  useKeyboardScope,
  type KeyboardScopeHandlers,
  type KeyboardScopeRootProps
} from '../keyboard'
import { useScriptureStore } from '../stores/scriptureStore'

export function useVerseSelection(options?: {
  onEnterPreview?: () => void
  /** Viewer column setting. Omit for picker sequence mode (chips-per-row is presentational). */
  columnCount?: ScriptureViewerColumns
}): {
  formattedReference: string
  isSelected: (verse: number) => boolean
  isFocused: (verse: number) => boolean
  onVerseClick: (
    verse: number,
    event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }
  ) => void
  selectAllInChapter: () => void
  clearSelection: () => void
  verseGridScope: KeyboardScopeRootProps
} {
  const onEnterPreview = options?.onEnterPreview
  const columnCount = options?.columnCount
  const activeBook = useScriptureStore((s) => s.activeBook)
  const activeChapter = useScriptureStore((s) => s.activeChapter)
  const versesCount = useScriptureStore((s) => s.versesCount)
  const segments = useScriptureStore((s) => s.selection.segments)
  const selectionFocus = useScriptureStore((s) => s.selectionFocus)
  const applyVersePointer = useScriptureStore((s) => s.applyVersePointer)
  const moveSelectionFocus = useScriptureStore((s) => s.moveSelectionFocus)
  const selectAllInChapter = useScriptureStore((s) => s.selectAllInChapter)
  const clearSelection = useScriptureStore((s) => s.clearSelection)

  const formattedReference = activeBook ? formatReference(segments) : ''

  const isSelected = useCallback(
    (verse: number) => {
      if (!activeBook || !activeChapter) return false
      return isVerseSelected(segments, activeBook.bookNumber, activeChapter, verse)
    },
    [activeBook, activeChapter, segments]
  )

  const isFocused = useCallback(
    (verse: number) => {
      if (!activeBook || !activeChapter || !selectionFocus) return false
      return (
        selectionFocus.bookNumber === activeBook.bookNumber &&
        selectionFocus.chapter === activeChapter &&
        selectionFocus.verse === verse
      )
    },
    [activeBook, activeChapter, selectionFocus]
  )

  const onVerseClick = useCallback(
    (verse: number, event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
      if (!activeBook || !activeChapter) return
      applyVersePointer(activeBook.bookNumber, activeBook.bookName, activeChapter, verse, {
        shift: event.shiftKey,
        ctrl: event.ctrlKey || event.metaKey
      })
    },
    [activeBook, activeChapter, applyVersePointer]
  )

  const moveFocus = useCallback(
    (key: VerseArrowKey, shift: boolean, ctrl: boolean): boolean => {
      if (!activeBook || !activeChapter || versesCount < 1) return true
      const layout = columnCount ?? 'sequence'
      if (
        layout !== 'sequence' &&
        (key === 'ArrowLeft' || key === 'ArrowRight') &&
        !selectionFocus
      ) {
        return true
      }
      const isForward = key === 'ArrowDown' || key === 'ArrowRight'
      const origin = selectionFocus?.verse ?? (isForward ? 0 : versesCount + 1)
      const next = nextVerseFromArrow({ origin, verseCount: versesCount, key, layout })
      // Consumed no-op: do not leak Left/Right to live slide navigation.
      if (next == null) return true
      // Ctrl+Arrow always moves the cursor only. Plain Arrow starts a selection
      // when the grid is empty; once verses are selected it only moves focus so
      // a composed reference is not destroyed (ticket: move the focus cursor).
      if ((ctrl && !shift) || (!shift && segments.length > 0)) {
        moveSelectionFocus(next)
        return true
      }
      applyVersePointer(activeBook.bookNumber, activeBook.bookName, activeChapter, next, {
        shift,
        ctrl: false
      })
      return true
    },
    [
      activeBook,
      activeChapter,
      applyVersePointer,
      columnCount,
      moveSelectionFocus,
      segments.length,
      selectionFocus,
      versesCount
    ]
  )

  const handlers = useMemo<KeyboardScopeHandlers>(() => {
    const arrow = (key: VerseArrowKey, shift: boolean, ctrl: boolean) => (): boolean =>
      moveFocus(key, shift, ctrl)
    return {
      ArrowLeft: arrow('ArrowLeft', false, false),
      ArrowRight: arrow('ArrowRight', false, false),
      ArrowUp: arrow('ArrowUp', false, false),
      ArrowDown: arrow('ArrowDown', false, false),
      'Shift+ArrowLeft': arrow('ArrowLeft', true, false),
      'Shift+ArrowRight': arrow('ArrowRight', true, false),
      'Shift+ArrowUp': arrow('ArrowUp', true, false),
      'Shift+ArrowDown': arrow('ArrowDown', true, false),
      'Ctrl+ArrowLeft': arrow('ArrowLeft', false, true),
      'Ctrl+ArrowRight': arrow('ArrowRight', false, true),
      'Ctrl+ArrowUp': arrow('ArrowUp', false, true),
      'Ctrl+ArrowDown': arrow('ArrowDown', false, true),
      'Ctrl+Space': () => {
        if (!activeBook || !activeChapter || !selectionFocus) return false
        applyVersePointer(
          activeBook.bookNumber,
          activeBook.bookName,
          activeChapter,
          selectionFocus.verse,
          { shift: false, ctrl: true }
        )
        return true
      },
      Escape: () => {
        clearSelection()
        return true
      },
      Enter: () => {
        if (!onEnterPreview) return false
        onEnterPreview()
        return true
      }
    }
  }, [
    activeBook,
    activeChapter,
    applyVersePointer,
    clearSelection,
    moveFocus,
    onEnterPreview,
    selectionFocus
  ])

  const verseGridScope = useKeyboardScope('verse-grid', handlers)

  return {
    formattedReference,
    isSelected,
    isFocused,
    onVerseClick,
    selectAllInChapter,
    clearSelection,
    verseGridScope
  }
}
