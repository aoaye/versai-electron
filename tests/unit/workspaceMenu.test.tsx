/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import { WorkspaceMenu } from '../../src/renderer/src/components/workspace/WorkspaceMenu'

describe('WorkspaceMenu (VRS-196)', () => {
  it('renders a Workspace menu trigger in the title bar style', () => {
    render(
      <WorkspaceMenu
        presentIds={['service-flow', 'editor-viewer']}
        activePanelId="editor-viewer"
        onSelectPanel={jest.fn()}
        onApplyBuiltinWorkflowPreset={jest.fn()}
        onToggleOutputPreview={jest.fn()}
      />
    )
    const trigger = screen.getByTestId('workspace-menu')
    expect(trigger.textContent).toContain('Workspace')
  })
})
