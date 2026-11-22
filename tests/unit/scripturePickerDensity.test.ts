import { PANE_DENSITY_BREAKPOINTS } from '../../src/renderer/src/components/workspace/paneDensity'
import {
  BOOK_RAIL_MAX_PX,
  BOOK_RAIL_MIN_PX,
  BOOK_TWO_COLUMN_MIN_PX,
  clampBookRailWidth,
  formatBookRailLabel,
  getAdaptiveChipColumns,
  getBookColumns,
  getBookLabelMode,
  getScripturePickerDensity,
  SCRIPTURE_PICKER_LABEL_FLOOR,
  scripturePickerExtraWidePx
} from '../../src/renderer/src/components/workspace/scripturePickerDensity'

describe('getScripturePickerDensity', () => {
  it('uses two chip columns and the label floor at icon-only widths', () => {
    const density = getScripturePickerDensity(PANE_DENSITY_BREAKPOINTS.iconOnly)
    expect(density.density).toBe('icon-only')
    expect(density.chipColumns).toBe(2)
    expect(density.bookColumns).toBe(2)
    expect(density.truncateBooks).toBe(true)
    expect(density.bookLabelClass).toBe(SCRIPTURE_PICKER_LABEL_FLOOR)
    expect(density.chipLabelClass).toBe(SCRIPTURE_PICKER_LABEL_FLOOR)
  })

  it('keeps two chip columns in compact and does not yet drop truncation', () => {
    const density = getScripturePickerDensity(PANE_DENSITY_BREAKPOINTS.compact)
    expect(density.density).toBe('compact')
    expect(density.chipColumns).toBe(2)
    expect(density.bookColumns).toBe(2)
    expect(density.truncateBooks).toBe(true)
  })

  it('widens chips before adding a third book column, and stops truncating books', () => {
    const comfortable = getScripturePickerDensity(PANE_DENSITY_BREAKPOINTS.compact + 1)
    expect(comfortable.density).toBe('comfortable')
    expect(comfortable.chipColumns).toBe(3)
    expect(comfortable.bookColumns).toBe(2)
    expect(comfortable.truncateBooks).toBe(false)
    expect(comfortable.bookLabelClass).toBe('text-xs')

    const extraWide = getScripturePickerDensity(scripturePickerExtraWidePx())
    expect(extraWide.chipColumns).toBeGreaterThan(comfortable.chipColumns)
    expect(extraWide.bookColumns).toBe(3)
    expect(extraWide.truncateBooks).toBe(false)
  })

  it('grows rail width with the container instead of a fixed 72px', () => {
    const narrow = getScripturePickerDensity(200)
    const wide = getScripturePickerDensity(scripturePickerExtraWidePx())
    expect(narrow.railWidthPx).not.toBe(72)
    expect(wide.railWidthPx).toBeGreaterThan(narrow.railWidthPx)
  })

  it('leaves room for books at the VRS-090 10% pane floor', () => {
    const minPane = 102
    const density = getScripturePickerDensity(minPane)
    expect(density.chipColumns).toBe(1)
    expect(density.bookColumns).toBe(1)
    expect(density.railWidthPx * 2).toBeLessThanOrEqual(minPane - 40)
    expect(density.railWidthPx * 2 + 40).toBeLessThanOrEqual(minPane)
  })
})

describe('UI-04 book rail and adaptive chip column helpers', () => {
  it('clamps book rail width within bounds and preserves space for numeric rails', () => {
    expect(clampBookRailWidth(10, 0)).toBe(BOOK_RAIL_MIN_PX)
    expect(clampBookRailWidth(500, 0)).toBe(BOOK_RAIL_MAX_PX)
    expect(clampBookRailWidth(180, 220)).toBe(220 - 6 - 36 * 2)
    expect(clampBookRailWidth(180, 600)).toBe(180)
  })

  it('switches book labels between abbreviated and full and falls back cleanly', () => {
    expect(getBookLabelMode(96)).toBe('abbreviated')
    expect(getBookLabelMode(120)).toBe('full')
    expect(getBookLabelMode(120, 2)).toBe('abbreviated')
    expect(getBookLabelMode(210, 2)).toBe('full')
    expect(
      formatBookRailLabel({ bookName: 'Genesis', bookAbbreviation: 'Gen' }, 'abbreviated')
    ).toBe('Gen')
    expect(formatBookRailLabel({ bookName: 'Genesis', bookAbbreviation: '' }, 'abbreviated')).toBe(
      'Gen'
    )
    expect(formatBookRailLabel({ bookName: 'Genesis', bookAbbreviation: 'Gen' }, 'full')).toBe(
      'Genesis'
    )
  })

  it('defaults to 2 book columns at standard rail widths and collapses to 1 when very narrow', () => {
    expect(getBookColumns(BOOK_TWO_COLUMN_MIN_PX - 1)).toBe(1)
    expect(getBookColumns(56)).toBe(1)
    expect(getBookColumns(BOOK_TWO_COLUMN_MIN_PX)).toBe(2)
    expect(getBookColumns(120)).toBe(2)
  })

  it('adapts numeric chip columns across 1, 2, and 3 columns', () => {
    expect(getAdaptiveChipColumns(48)).toBe(1)
    expect(getAdaptiveChipColumns(84)).toBe(2)
    expect(getAdaptiveChipColumns(130)).toBe(3)
  })
})
