import { useCallback, useMemo } from 'react'
import { formatReference, isVerseSelected } from '../../../shared/scriptureReference'
import {
  useKeyboardScope,
  type KeyboardScopeHandlers,
  type KeyboardScopeRootProps
} from '../keyboard'
import { useScriptureStore } from '../stores/scriptureStore'

export function useVerseSelection(options?: { onEnterPreview?: () => void }): {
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
    (delta: number, shift: boolean, ctrl: boolean): boolean => {
      if (!activeBook || !activeChapter || versesCount < 1) return false
      const origin = selectionFocus?.verse ?? (delta > 0 ? 0 : versesCount + 1)
      const next = Math.min(versesCount, Math.max(1, origin + delta))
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
      moveSelectionFocus,
      segments.length,
      selectionFocus,
      versesCount
    ]
  )

  const handlers = useMemo<KeyboardScopeHandlers>(() => {
    const arrow = (delta: number, shift: boolean, ctrl: boolean) => (): boolean =>
      moveFocus(delta, shift, ctrl)
    return {
      ArrowLeft: arrow(-1, false, false),
      ArrowRight: arrow(1, false, false),
      ArrowUp: arrow(-1, false, false),
      ArrowDown: arrow(1, false, false),
      'Shift+ArrowLeft': arrow(-1, true, false),
      'Shift+ArrowRight': arrow(1, true, false),
      'Shift+ArrowUp': arrow(-1, true, false),
      'Shift+ArrowDown': arrow(1, true, false),
      'Ctrl+ArrowLeft': arrow(-1, false, true),
      'Ctrl+ArrowRight': arrow(1, false, true),
      'Ctrl+ArrowUp': arrow(-1, false, true),
      'Ctrl+ArrowDown': arrow(1, false, true),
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
