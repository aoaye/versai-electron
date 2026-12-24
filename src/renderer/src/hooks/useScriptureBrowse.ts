import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useDynamicRowHeight, type DynamicRowHeight } from 'react-window'
import type { ListImperativeAPI } from '../components/ui/VirtualList'
import { usePrimaryTranslationId } from './useTranslationSelection'
import { useScriptureStore, useSettingsStore } from '../stores'
import type { ScriptureViewerColumns } from '../../../shared/scriptureViewerColumns'
import {
  browseRowIndexForChapter,
  browseRowIndexForVerse,
  buildScriptureBrowseRows,
  chapterAtBrowseRow,
  type ScriptureBrowseRow
} from '../utils/scriptureBrowseRows'

/**
 * Single runtime consumer of `scriptureBrowseMode`.
 * Settings UI may bind the preference; no other behaviour should branch on it.
 */
export function useScriptureBrowse(listWidthPx = 0): {
  isContinuous: boolean
  effectiveColumns: ScriptureViewerColumns
  rows: ScriptureBrowseRow[]
  browseSequence: Array<{ chapter: number; verse: number }> | undefined
  listRef: RefObject<ListImperativeAPI | null>
  stickyChapter: number | null
  bookVersesLoading: boolean
  onRowsRendered: (visibleRows: { startIndex: number; stopIndex: number }) => void
  rowHeight: DynamicRowHeight
  scrollToVerse: (chapter: number, verse: number) => void
} {
  const scriptureBrowseMode = useSettingsStore((s) => s.scriptureBrowseMode)
  const scriptureViewerColumns = useSettingsStore((s) => s.scriptureViewerColumns)
  const isContinuous = scriptureBrowseMode === 'continuous'
  const effectiveColumns: ScriptureViewerColumns = isContinuous ? 1 : scriptureViewerColumns

  const primaryTranslationId = usePrimaryTranslationId()
  const activeBook = useScriptureStore((s) => s.activeBook)
  const bookVerses = useScriptureStore((s) => s.bookVerses)
  const bookVersesLoading = useScriptureStore((s) => s.bookVersesLoading)
  const external = useScriptureStore((s) =>
    s.externalPreviewSegments === s.selection.segments &&
    s.externalPreviewSegments?.[0]?.bookNumber === s.activeBook?.bookNumber
      ? s.externalPreviewSegments
      : null
  )
  const pendingBrowseChapter = useScriptureStore((s) => s.pendingBrowseChapter)
  const loadBookVerses = useScriptureStore((s) => s.loadBookVerses)
  const clearBookVerses = useScriptureStore((s) => s.clearBookVerses)
  const setBrowseChapter = useScriptureStore((s) => s.setBrowseChapter)
  const consumePendingBrowseChapter = useScriptureStore((s) => s.consumePendingBrowseChapter)

  const listRef = useRef<ListImperativeAPI | null>(null)
  const [stickyChapter, setStickyChapter] = useState<number | null>(null)

  const bookNumber = activeBook?.bookNumber ?? null

  useEffect(() => {
    if (!isContinuous || !primaryTranslationId || bookNumber == null) {
      clearBookVerses()
      return
    }
    void loadBookVerses(primaryTranslationId, bookNumber)
  }, [isContinuous, primaryTranslationId, bookNumber, loadBookVerses, clearBookVerses])

  const rows = useMemo(
    () => (isContinuous ? buildScriptureBrowseRows(bookVerses) : []),
    [bookVerses, isContinuous]
  )

  const browseSequence = useMemo(
    () =>
      isContinuous
        ? bookVerses.map((verse) => ({ chapter: verse.chapter, verse: verse.verse }))
        : undefined,
    [bookVerses, isContinuous]
  )

  useEffect(() => {
    if (!isContinuous || pendingBrowseChapter == null) return
    const target = external?.[0]
    const verseIndex =
      target && target.chapter === pendingBrowseChapter
        ? browseRowIndexForVerse(rows, target.chapter, target.start ?? 1)
        : -1
    const index =
      verseIndex >= 0 ? verseIndex : browseRowIndexForChapter(rows, pendingBrowseChapter)
    if (index < 0) return
    listRef.current?.scrollToRow({ index, align: 'start', behavior: 'auto' })
  }, [isContinuous, pendingBrowseChapter, rows, external])

  // The virtual list first estimates row heights and then measures wrapped text.
  // Correct the estimated position only during the initial reveal.
  useEffect(() => {
    const target = external?.[0]
    let list: HTMLElement | null = null
    if (!isContinuous || !target || !rows.length) return
    const index = browseRowIndexForVerse(rows, target.chapter, target.start ?? 1)
    if (index < 0) return
    let frame = 0
    let attempts = 0
    let stable = 0
    const reveal = (): void => {
      // react-window attaches its element after remounting with cached rows.
      if (!list) {
        list = listRef.current?.element ?? null
        if (!list) {
          if (++attempts < 12) frame = requestAnimationFrame(reveal)
          return
        }
        list.addEventListener('wheel', cancel, { passive: true })
        list.addEventListener('touchmove', cancel, { passive: true })
      }
      const row = list.querySelector<HTMLElement>(
        '[data-passage="' + target.chapter + '-' + (target.start ?? 1) + '"]'
      )
      if (row) {
        const bounds = list.getBoundingClientRect()
        const rect = row.getBoundingClientRect()
        const delta =
          rect.top < bounds.top || rect.height > bounds.height
            ? rect.top - bounds.top
            : Math.max(0, rect.bottom - bounds.bottom)
        if (Math.abs(delta) > 1) {
          list.scrollTop += delta
          stable = 0
        } else stable++
      } else listRef.current?.scrollToRow({ index, align: 'start', behavior: 'auto' })
      if (++attempts < 12 && stable < 3) frame = requestAnimationFrame(reveal)
    }
    const cancel = (): void => cancelAnimationFrame(frame)
    frame = requestAnimationFrame(reveal)
    return () => {
      cancel()
      list?.removeEventListener('wheel', cancel)
      list?.removeEventListener('touchmove', cancel)
    }
  }, [isContinuous, external, rows])

  useEffect(() => {
    if (!isContinuous) return
    const el = listRef.current?.element
    if (!el) return
    const abandonPending = (): void => {
      if (useScriptureStore.getState().pendingBrowseChapter != null) {
        consumePendingBrowseChapter()
      }
    }
    el.addEventListener('wheel', abandonPending, { passive: true })
    el.addEventListener('touchmove', abandonPending, { passive: true })
    return () => {
      el.removeEventListener('wheel', abandonPending)
      el.removeEventListener('touchmove', abandonPending)
    }
  }, [consumePendingBrowseChapter, isContinuous, rows.length])

  const onRowsRendered = useCallback(
    (visibleRows: { startIndex: number }) => {
      const chapter = chapterAtBrowseRow(rows, visibleRows.startIndex)
      if (chapter == null) return
      const pending = useScriptureStore.getState().pendingBrowseChapter
      if (pending != null) {
        if (pending !== chapter) {
          const first = rows[visibleRows.startIndex]
          setStickyChapter(first?.type === 'verse' ? chapter : null)
          return
        }
        consumePendingBrowseChapter()
      }
      setBrowseChapter(chapter)
      const first = rows[visibleRows.startIndex]
      setStickyChapter(first?.type === 'verse' ? chapter : null)
    },
    [consumePendingBrowseChapter, rows, setBrowseChapter]
  )

  // Actual line wrapping depends on font, language, verse number and available width.
  const rowHeight = useDynamicRowHeight({
    defaultRowHeight: 64,
    key: [primaryTranslationId, bookNumber, listWidthPx].join('/')
  })

  const scrollToVerse = useCallback(
    (chapter: number, verse: number) => {
      const index = browseRowIndexForVerse(rows, chapter, verse)
      if (index < 0) return
      listRef.current?.scrollToRow({ index, align: 'smart', behavior: 'auto' })
    },
    [rows]
  )

  return {
    isContinuous,
    effectiveColumns,
    rows,
    browseSequence,
    listRef,
    stickyChapter,
    bookVersesLoading,
    onRowsRendered,
    rowHeight,
    scrollToVerse
  }
}
