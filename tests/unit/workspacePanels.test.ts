import {
  LAYOUT_REQUIRED_PANEL_IDS,
  WORKSPACE_PANEL_DEFINITIONS,
  WORKSPACE_PANEL_IDS,
  defaultWorkspacePanelPlacement,
  ensureSingletonPanelIds,
  getWorkspacePanelDefinition,
  isWorkspacePanelId
} from '../../src/shared/workspacePanels'

describe('workspace panel registry (VRS-191 / VRS-192)', () => {
  it('registers all singleton panels including live transcript, service review, archive, and diagnostics', () => {
    expect(WORKSPACE_PANEL_IDS).toHaveLength(10)
    expect(WORKSPACE_PANEL_DEFINITIONS.map((d) => d.id)).toEqual([...WORKSPACE_PANEL_IDS])
    expect(getWorkspacePanelDefinition('live-transcript').defaultCollapsed).toBe(true)
    expect(getWorkspacePanelDefinition('editor-viewer').closePolicy).toBe('required')
    expect(getWorkspacePanelDefinition('service-review').title).toBe('Service Review')
    expect(getWorkspacePanelDefinition('archive').title).toBe('Archive')
    expect(getWorkspacePanelDefinition('archive').closePolicy).toBe('hide')
    expect(getWorkspacePanelDefinition('archive').componentKey).toBe('workspace.archive')
    expect(getWorkspacePanelDefinition('archive').defaultRegion).toBe('center')
    expect(getWorkspacePanelDefinition('diagnostics').title).toBe('Diagnostics')
    expect(getWorkspacePanelDefinition('diagnostics').closePolicy).toBe('hide')
    expect(getWorkspacePanelDefinition('diagnostics').componentKey).toBe('workspace.diagnostics')
    expect(getWorkspacePanelDefinition('diagnostics').defaultRegion).toBe('center')
    expect(isWorkspacePanelId('diagnostics')).toBe(true)
    expect(LAYOUT_REQUIRED_PANEL_IDS).not.toContain('diagnostics')
  })

  it('defines docking policy and VRS-195 pop-out eligibility', () => {
    for (const def of WORKSPACE_PANEL_DEFINITIONS) {
      expect(def.floatable).toBe(true)
      expect(def.maximizable).toBe(true)
      expect(def.singleton).toBe(true)
      if (def.id === 'live-transcript' || def.id === 'scripture-suggestions') {
        expect(def.popOutEligible).toBe(false)
      } else {
        expect(def.popOutEligible).toBe(true)
      }
    }
    expect(getWorkspacePanelDefinition('output-preview').title).toBe('Output Preview')
  })

  it('default placement matches the current workspace regions', () => {
    const placement = defaultWorkspacePanelPlacement()
    expect(placement.left).toEqual(['service-flow', 'library-browser', 'live-transcript'])
    expect(placement.center).toEqual(['editor-viewer'])
    expect(placement.right).toEqual(['output-preview'])
    expect(placement.bottom).toEqual(['media-browser'])
    expect(
      ensureSingletonPanelIds([
        ...placement.left,
        ...placement.center,
        ...placement.right,
        ...placement.bottom
      ])
    ).toHaveLength(6)
  })

  it('rejects duplicate or missing singleton ids', () => {
    expect(() => ensureSingletonPanelIds(['service-flow', 'service-flow'])).toThrow(/Duplicate/)
    expect(() =>
      ensureSingletonPanelIds([
        'service-flow',
        'library-browser',
        'live-transcript',
        'editor-viewer',
        'output-preview'
      ])
    ).toThrow(/Missing/)
    expect(isWorkspacePanelId('not-a-panel')).toBe(false)
    expect(isWorkspacePanelId('service-review')).toBe(true)
  })
})
