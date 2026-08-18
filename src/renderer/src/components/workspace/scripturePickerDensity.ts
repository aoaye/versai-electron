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
