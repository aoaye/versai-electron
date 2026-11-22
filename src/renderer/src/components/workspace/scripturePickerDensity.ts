import { getPaneDensity, type PaneDensity } from './paneDensity'

/** Smallest label size on the lookup rails. Below this is the 8px/9px floor this ticket removes. */
export const SCRIPTURE_PICKER_LABEL_FLOOR = 'text-[10px]' as const

const EXTRA_WIDE_PX = 560
/** Below this, one chip column keeps both numeric rails and the books list usable. */
const SINGLE_CHIP_MAX_PX = 160

export interface ScripturePickerDensity {
  density: PaneDensity
  bookColumns: number
  chipColumns: number
  railWidthPx: number
  bookLabelClass: string
  chipLabelClass: string
  truncateBooks: boolean
}

function railWidthFor(containerWidth: number, chipColumns: number): number {
  const minChip = chipColumns === 1 ? 26 : 20
  const wanted = chipColumns * minChip + 6
  const booksFloor = Math.max(40, Math.floor(containerWidth * 0.4))
  const maxEach = Math.max(24, Math.floor((Math.max(0, containerWidth) - booksFloor) / 2))
  return Math.min(maxEach, Math.max(Math.min(24, maxEach), wanted))
}

export function getScripturePickerDensity(containerWidth: number): ScripturePickerDensity {
  const density = getPaneDensity(containerWidth)
  const width = Number.isFinite(containerWidth) ? Math.max(0, containerWidth) : 0
  const singleChip = width > 0 && width <= SINGLE_CHIP_MAX_PX

  if (density === 'icon-only') {
    const chipColumns = singleChip ? 1 : 2
    return {
      density,
      bookColumns: singleChip ? 1 : 2,
      chipColumns,
      railWidthPx: railWidthFor(width, chipColumns),
      bookLabelClass: SCRIPTURE_PICKER_LABEL_FLOOR,
      chipLabelClass: SCRIPTURE_PICKER_LABEL_FLOOR,
      truncateBooks: true
    }
  }

  if (density === 'compact') {
    return {
      density,
      bookColumns: 2,
      chipColumns: 2,
      railWidthPx: railWidthFor(width, 2),
      bookLabelClass: 'text-[11px]',
      chipLabelClass: 'text-[11px]',
      truncateBooks: true
    }
  }

  const extraWide = width >= EXTRA_WIDE_PX
  const chipColumns = extraWide ? 4 : 3
  return {
    density,
    bookColumns: extraWide ? 3 : 2,
    chipColumns,
    railWidthPx: railWidthFor(width, chipColumns),
    bookLabelClass: 'text-xs',
    chipLabelClass: 'text-xs',
    truncateBooks: false
  }
}

export function scripturePickerExtraWidePx(): number {
  return EXTRA_WIDE_PX
}

export function scripturePickerSingleChipMaxPx(): number {
  return SINGLE_CHIP_MAX_PX
}

export const BOOK_RAIL_MIN_PX = 56
export const BOOK_RAIL_MAX_PX = 220
export const BOOK_RAIL_DEFAULT_PX = 120
export const BOOK_TWO_COLUMN_MIN_PX = 96
export const BOOK_ABBREVIATE_MAX_PX = 104
export const BOOK_HANDLE_WIDTH_PX = 6
export const MIN_NUMERIC_RAIL_PX = 36

/**
 * Returns 2 columns at standard sidebar widths (>= 96px) and collapses to 1 column
 * only when the book rail is very narrow.
 */
export function getBookColumns(bookRailWidthPx: number): 1 | 2 {
  return Number.isFinite(bookRailWidthPx) && bookRailWidthPx >= BOOK_TWO_COLUMN_MIN_PX ? 2 : 1
}

/**
 * Clamps the draggable Bible books rail width so chapter and verse rails
 * always retain at least MIN_NUMERIC_RAIL_PX each.
 */
export function clampBookRailWidth(requestedWidthPx: number, containerWidthPx: number): number {
  const safeReq = Number.isFinite(requestedWidthPx) ? requestedWidthPx : BOOK_RAIL_DEFAULT_PX
  if (!Number.isFinite(containerWidthPx) || containerWidthPx <= 0) {
    return Math.round(Math.min(BOOK_RAIL_MAX_PX, Math.max(BOOK_RAIL_MIN_PX, safeReq)))
  }
  const maxAllowed = Math.max(
    BOOK_RAIL_MIN_PX,
    Math.min(BOOK_RAIL_MAX_PX, containerWidthPx - BOOK_HANDLE_WIDTH_PX - MIN_NUMERIC_RAIL_PX * 2)
  )
  return Math.round(Math.min(maxAllowed, Math.max(BOOK_RAIL_MIN_PX, safeReq)))
}

export function getBookLabelMode(
  bookRailWidthPx: number,
  columns: 1 | 2 = 1
): 'abbreviated' | 'full' {
  const perColumnWidth = columns > 1 ? Math.floor(bookRailWidthPx / columns) : bookRailWidthPx
  return perColumnWidth <= BOOK_ABBREVIATE_MAX_PX ? 'abbreviated' : 'full'
}

export function formatBookRailLabel(
  book: { bookName: string; bookAbbreviation?: string | null },
  mode: 'abbreviated' | 'full'
): string {
  if (mode === 'full') return book.bookName
  const abbr = book.bookAbbreviation?.trim()
  return abbr || book.bookName.slice(0, 3)
}

/**
 * Maps an individual numeric rail width (chapters or verses) to 1, 2, or 3 columns.
 */
export function getAdaptiveChipColumns(railWidthPx: number): 1 | 2 | 3 {
  if (!Number.isFinite(railWidthPx) || railWidthPx < 60) return 1
  if (railWidthPx < 104) return 2
  return 3
}
