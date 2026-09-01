/**
 * @jest-environment jsdom
 */
import { getWorkspacePanelDefinition, isWorkspacePanelId } from '../../src/shared/workspacePanels'
import { canHideWorkspacePanel } from '../../src/renderer/src/workspace/workspacePanelActions'

describe('Versai Dockview tab chrome policy (VRS-196)', () => {
  it('resolves registry titles for workspace panel ids', () => {
    expect(getWorkspacePanelDefinition('service-flow').title).toBe('Agenda')
    expect(getWorkspacePanelDefinition('library-browser').title).toBe('Library')
    expect(getWorkspacePanelDefinition('live-transcript').title).toBe('Live transcript')
  })

  it('allows hide control only for hideable panels', () => {
    expect(canHideWorkspacePanel('service-flow')).toBe(true)
    expect(canHideWorkspacePanel('editor-viewer')).toBe(false)
    expect(isWorkspacePanelId('unknown')).toBe(false)
  })
})
