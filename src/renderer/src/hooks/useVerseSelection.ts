import { useCallback, useMemo } from 'react'
import { formatReference, isVerseSelected } from '../../../shared/scriptureReference'
import type { ScriptureViewerColumns } from '../../../shared/scriptureViewerColumns'
import { nextVerseFromArrow, type VerseArrowKey } from '../utils/scriptureViewerLayout'
import { browseSequenceOriginIndex } from '../utils/scriptureBrowseRows'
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
  /** Whole-book reading order for continuous browse. Omit for chapter-scoped grids. */
  browseSequence?: ReadonlyArray<{ chapter: number; verse: number }>
  onFocusMoved?: (chapter: number, verse: number) => void
  /** Optional handler for unmodified arrow keys; returning true consumes the key without moving picker focus. */
  onPlainArrow?: (key: VerseArrowKey) => boolean
}): {
  formattedReference: string
  isSelected: (verse: number, chapter?: number) => boolean
  isFocused: (verse: number, chapter?: number) => boolean
  onVerseClick: (
    verse: number,
    event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
    chapter?: number
  ) => void
  selectAllInChapter: () => void
  clearSelection: () => void
  verseGridScope: KeyboardScopeRootProps
} {
  const onEnterPreview = options?.onEnterPreview
  const columnCount = options?.columnCount
  const browseSequence = options?.browseSequence
  const onFocusMoved = options?.onFocusMoved
  const onPlainArrow = options?.onPlainArrow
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
    (verse: number, chapter?: number) => {
      const targetChapter = chapter ?? activeChapter
      if (!activeBook || !targetChapter) return false
      return isVerseSelected(segments, activeBook.bookNumber, targetChapter, verse)
    },
    [activeBook, activeChapter, segments]
  )

  const isFocused = useCallback(
    (verse: number, chapter?: number) => {
      const targetChapter = chapter ?? activeChapter
      if (!activeBook || !targetChapter || !selectionFocus) return false
      return (
        selectionFocus.bookNumber === activeBook.bookNumber &&
        selectionFocus.chapter === targetChapter &&
        selectionFocus.verse === verse
      )
    },
    [activeBook, activeChapter, selectionFocus]
  )

  const onVerseClick = useCallback(
    (
      verse: number,
      event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
      chapter?: number
    ) => {
      const targetChapter = chapter ?? activeChapter
      if (!activeBook || !targetChapter) return
      applyVersePointer(activeBook.bookNumber, activeBook.bookName, targetChapter, verse, {
        shift: event.shiftKey,
        ctrl: event.ctrlKey || event.metaKey
      })
    },
    [activeBook, activeChapter, applyVersePointer]
  )

  const moveFocus = useCallback(
    (key: VerseArrowKey, shift: boolean, ctrl: boolean): boolean => {
      if (!activeBook || !activeChapter) return true
      if (browseSequence && browseSequence.length > 0) {
        const delta = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
        if (delta === 0) return true
        const originIndex = browseSequenceOriginIndex(
          browseSequence,
          selectionFocus,
          activeChapter,
          delta > 0
        )
        const next = browseSequence[originIndex + delta]
        if (!next) return true
        if ((ctrl && !shift) || (!shift && segments.length > 0)) {
          moveSelectionFocus(next.chapter, next.verse)
        } else {
          applyVersePointer(activeBook.bookNumber, activeBook.bookName, next.chapter, next.verse, {
            shift,
            ctrl: false
          })
        }
        onFocusMoved?.(next.chapter, next.verse)
        return true
      }
      if (versesCount < 1) return true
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
        moveSelectionFocus(activeChapter, next)
        onFocusMoved?.(activeChapter, next)
        return true
      }
      applyVersePointer(activeBook.bookNumber, activeBook.bookName, activeChapter, next, {
        shift,
        ctrl: false
      })
      onFocusMoved?.(activeChapter, next)
      return true
    },
    [
      activeBook,
      activeChapter,
      applyVersePointer,
      browseSequence,
      columnCount,
      moveSelectionFocus,
      onFocusMoved,
      segments.length,
      selectionFocus,
      versesCount
    ]
  )

  const handlers = useMemo<KeyboardScopeHandlers>(() => {
    const arrow = (key: VerseArrowKey, shift: boolean, ctrl: boolean) => (): boolean => {
      if (!shift && !ctrl && onPlainArrow && onPlainArrow(key)) return true
      return moveFocus(key, shift, ctrl)
    }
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
          selectionFocus.chapter,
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
    onPlainArrow,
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
