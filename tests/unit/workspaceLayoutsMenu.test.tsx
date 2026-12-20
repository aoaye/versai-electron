/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WorkspaceLayoutsMenu } from '../../src/renderer/src/components/workspace/WorkspaceLayoutsMenu'
import { BUILTIN_WORKFLOW_PRESETS } from '../../src/shared/workspaceLayoutPresets'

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
    expect(trigger.className).toContain('h-6')
  })

  it('trims verbose preset descriptions into hover tooltips and uses shared floating surface chrome', async () => {
    const user = userEvent.setup()
    const onApplyBuiltin = jest.fn()
    render(
      <WorkspaceLayoutsMenu
        onApplyBuiltin={onApplyBuiltin}
        activePresetId="default-live"
        onToggleEditorFocus={() => undefined}
        onApplyUserPreset={() => undefined}
        onSaveCurrentPreset={() => undefined}
        onRenameUserPreset={() => undefined}
        onReplaceUserPreset={() => undefined}
        onDeleteUserPreset={() => undefined}
      />
    )

    await user.click(screen.getByTestId('workspace-layouts-menu'))

    const firstPreset = BUILTIN_WORKFLOW_PRESETS[0]
    const menuItem = screen.getByRole('menuitem', { name: firstPreset.title })
    expect(menuItem).toHaveAttribute('aria-current', 'true')
    expect(menuItem).toHaveTextContent('✓')
    expect(menuItem).toHaveAttribute('title', firstPreset.description)
    expect(screen.queryByText(firstPreset.description)).not.toBeInTheDocument()

    const menu = screen.getByRole('menu')
    expect(menu.className).toContain('border-border-subtle')
    expect(menu.className).toContain('bg-background-elevated')
    expect(menu.className).toContain('shadow-md')

    await user.click(menuItem)
    expect(onApplyBuiltin).toHaveBeenCalledWith(firstPreset.id)
  })
})
