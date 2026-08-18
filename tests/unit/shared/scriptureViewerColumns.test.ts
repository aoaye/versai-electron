import { normalizeScriptureViewerColumns } from '../../../src/shared/scriptureViewerColumns'

describe('normalizeScriptureViewerColumns', () => {
  it('defaults missing and invalid values to one column', () => {
    expect(normalizeScriptureViewerColumns(undefined)).toBe(1)
    expect(normalizeScriptureViewerColumns(null)).toBe(1)
    expect(normalizeScriptureViewerColumns(1)).toBe(1)
    expect(normalizeScriptureViewerColumns('2')).toBe(1)
  })

  it('keeps a stored two-column preference', () => {
    expect(normalizeScriptureViewerColumns(2)).toBe(2)
  })
})
