import {
  applyVisibleLeftPanelReorder,
  DEFAULT_LEFT_PANEL_COLLAPSED,
  DEFAULT_LEFT_PANEL_ORDER,
  normalizeLeftPanelCollapsed,
  normalizeLeftPanelOrder,
  visibleLeftPanelOrder
} from '../../src/shared/leftPanelStack'

describe('normalizeLeftPanelOrder', () => {
  it('returns the default three-pane order for missing input', () => {
    expect(normalizeLeftPanelOrder(undefined)).toEqual(DEFAULT_LEFT_PANEL_ORDER)
  })

  it('appends live-transcript to a stored two-pane order', () => {
    expect(normalizeLeftPanelOrder(['library-browser', 'service-flow'])).toEqual([
      'library-browser',
      'service-flow',
      'live-transcript'
    ])
  })

  it('strips unknown ids and fills missing defaults', () => {
    expect(normalizeLeftPanelOrder(['service-flow', 'mystery', 'library-browser'])).toEqual([
      'service-flow',
      'library-browser',
      'live-transcript'
    ])
  })
})

describe('normalizeLeftPanelCollapsed', () => {
  it('defaults transcript collapsed and the others expanded', () => {
    expect(normalizeLeftPanelCollapsed(undefined)).toEqual(DEFAULT_LEFT_PANEL_COLLAPSED)
    expect(DEFAULT_LEFT_PANEL_COLLAPSED['live-transcript']).toBe(true)
    expect(DEFAULT_LEFT_PANEL_COLLAPSED['service-flow']).toBe(false)
  })

  it('preserves stored booleans and fills missing keys', () => {
    expect(normalizeLeftPanelCollapsed({ 'service-flow': true })).toEqual({
      'service-flow': true,
      'library-browser': false,
      'live-transcript': true
    })
  })
})

describe('visibleLeftPanelOrder', () => {
  it('omits the transcript pane when it is hidden', () => {
    expect(visibleLeftPanelOrder(DEFAULT_LEFT_PANEL_ORDER, false)).toEqual([
      'service-flow',
      'library-browser'
    ])
  })
})

describe('applyVisibleLeftPanelReorder', () => {
  it('keeps a hidden transcript in its previous slot', () => {
    expect(
      applyVisibleLeftPanelReorder(
        ['service-flow', 'live-transcript', 'library-browser'],
        ['library-browser', 'service-flow']
      )
    ).toEqual(['library-browser', 'live-transcript', 'service-flow'])
  })
})
