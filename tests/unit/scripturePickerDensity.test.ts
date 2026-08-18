import { PANE_DENSITY_BREAKPOINTS } from '../../src/renderer/src/components/workspace/paneDensity'
import {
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
