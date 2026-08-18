import {
  getPaneDensity,
  PANE_DENSITY_BREAKPOINTS,
  PANE_DENSITY_CLASS
} from '../../src/renderer/src/components/workspace/paneDensity'

describe('getPaneDensity', () => {
  it('uses icon-only at or below the icon threshold and for unknown widths', () => {
    expect(getPaneDensity(PANE_DENSITY_BREAKPOINTS.iconOnly)).toBe('icon-only')
    expect(getPaneDensity(0)).toBe('icon-only')
    expect(getPaneDensity(Number.NaN)).toBe('icon-only')
  })

  it('uses compact between the icon and comfortable thresholds', () => {
    expect(getPaneDensity(PANE_DENSITY_BREAKPOINTS.iconOnly + 1)).toBe('compact')
    expect(getPaneDensity(PANE_DENSITY_BREAKPOINTS.compact)).toBe('compact')
  })

  it('uses comfortable above the compact threshold', () => {
    expect(getPaneDensity(PANE_DENSITY_BREAKPOINTS.compact + 1)).toBe('comfortable')
  })

  it('keeps Tailwind container-query classes aligned with the declared breakpoints', () => {
    expect(PANE_DENSITY_CLASS.labelVisible).toContain(`${PANE_DENSITY_BREAKPOINTS.iconOnly + 1}px`)
    expect(PANE_DENSITY_CLASS.comfortableOnly).toContain(
      `${PANE_DENSITY_BREAKPOINTS.compact + 1}px`
    )
  })
})
