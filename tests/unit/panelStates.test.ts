import {
  DEFAULT_PANEL_STATES,
  mergePanelStates,
  normalizePanelStates,
  panelStatesEqual
} from '../../src/shared/panelStates'

describe('normalizePanelStates', () => {
  it('returns defaults for missing input', () => {
    expect(normalizePanelStates(undefined)).toEqual(DEFAULT_PANEL_STATES)
  })

  it('migrates the legacy boolean shape', () => {
    expect(
      normalizePanelStates({
        leftCollapsed: true,
        topCenterCollapsed: false,
        bottomCollapsed: true
      })
    ).toEqual({
      left: { collapsed: true, sizePct: 26 },
      right: { collapsed: false, sizePct: 24 },
      bottom: { collapsed: true, sizePct: 30 }
    })
  })

  it('clamps invalid percentages on the nested shape', () => {
    expect(
      normalizePanelStates({
        left: { collapsed: true, sizePct: 200 },
        right: { collapsed: false, sizePct: Number.NaN },
        bottom: { collapsed: false, sizePct: 2 }
      })
    ).toEqual({
      left: { collapsed: true, sizePct: 60 },
      right: { collapsed: false, sizePct: 24 },
      bottom: { collapsed: false, sizePct: 10 }
    })
  })
})

describe('mergePanelStates', () => {
  it('deep-merges a partial pane patch without dropping sibling sizes', () => {
    const current = normalizePanelStates({
      left: { collapsed: false, sizePct: 32 },
      right: { collapsed: true, sizePct: 20 },
      bottom: { collapsed: false, sizePct: 40 }
    })

    expect(mergePanelStates(current, { left: { collapsed: true } })).toEqual({
      left: { collapsed: true, sizePct: 32 },
      right: { collapsed: true, sizePct: 20 },
      bottom: { collapsed: false, sizePct: 40 }
    })
  })

  it('treats equal normalized states as equal', () => {
    const a = mergePanelStates(DEFAULT_PANEL_STATES, { right: { sizePct: 24 } })
    expect(panelStatesEqual(a, DEFAULT_PANEL_STATES)).toBe(true)
  })
})
