/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import { WorkspaceLayoutsMenu } from '../../src/renderer/src/components/workspace/WorkspaceLayoutsMenu'

describe('WorkspaceLayoutsMenu (VRS-194)', () => {
  it('renders a labelled layouts trigger', () => {
    render(
      <WorkspaceLayoutsMenu
        onApplyBuiltin={() => undefined}
        onToggleEditorFocus={() => undefined}
        onApplyUserPreset={() => undefined}
        onSaveCurrentPreset={() => undefined}
        onRenameUserPreset={() => undefined}
        onReplaceUserPreset={() => undefined}
        onDeleteUserPreset={() => undefined}
      />
    )
    const trigger = screen.getByTestId('workspace-layouts-menu')
    expect(trigger.getAttribute('aria-label')).toBe('Workspace layouts')
    expect(trigger.textContent).toContain('Layouts')
  })
})
