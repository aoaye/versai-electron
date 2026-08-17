import {
  HEADER_ICON_ONLY_BELOW_PX,
  HEADER_OVERFLOW_BELOW_PX,
  HEADER_SEARCH_COLLAPSE_BELOW_PX,
  HEADER_TIMER_COLLAPSE_BELOW_PX,
  headerDensityFromWidth
} from '../../src/renderer/src/components/workspace/headerDensity'

describe('headerDensityFromWidth', () => {
  it('keeps the full header at and above the icon-only threshold', () => {
    expect(headerDensityFromWidth(HEADER_ICON_ONLY_BELOW_PX)).toEqual({
      iconOnly: false,
      timerCollapsed: false,
      searchCollapsed: false,
      overflowMenu: false
    })
    expect(headerDensityFromWidth(1920).iconOnly).toBe(false)
  })

  it('applies stages in order as width decreases', () => {
    expect(headerDensityFromWidth(HEADER_ICON_ONLY_BELOW_PX - 1)).toMatchObject({
      iconOnly: true,
      timerCollapsed: false,
      searchCollapsed: false,
      overflowMenu: false
    })
    expect(headerDensityFromWidth(HEADER_TIMER_COLLAPSE_BELOW_PX - 1)).toMatchObject({
      iconOnly: true,
      timerCollapsed: true,
      searchCollapsed: false,
      overflowMenu: false
    })
    expect(headerDensityFromWidth(HEADER_SEARCH_COLLAPSE_BELOW_PX - 1)).toMatchObject({
      iconOnly: true,
      timerCollapsed: true,
      searchCollapsed: true,
      overflowMenu: false
    })
    expect(headerDensityFromWidth(HEADER_OVERFLOW_BELOW_PX - 1)).toEqual({
      iconOnly: true,
      timerCollapsed: true,
      searchCollapsed: true,
      overflowMenu: true
    })
  })

  it('treats zero, negative, and non-finite width as the compact first-paint default', () => {
    const compact = {
      iconOnly: true,
      timerCollapsed: true,
      searchCollapsed: true,
      overflowMenu: true
    }
    expect(headerDensityFromWidth(0)).toEqual(compact)
    expect(headerDensityFromWidth(-1)).toEqual(compact)
    expect(headerDensityFromWidth(Number.NaN)).toEqual(compact)
  })
})
