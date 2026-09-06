/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { WorkspaceMenu } from '../../src/renderer/src/components/workspace/WorkspaceMenu'
import { WorkspacePanelsMenu } from '../../src/renderer/src/components/workspace/WorkspacePanelsMenu'
import type { WorkspaceGroupLocation } from '../../src/renderer/src/workspace/workspacePanelActions'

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

/*
 * Dockview's maximize() no-ops for any group not docked in the grid, so both
 * menus must disable Maximize when the active panel is floating or popped out.
 * These render the menus rather than calling the policy helper directly, because
 * the defect they cover was a menu that never supplied the location at all
 * (VRS-327).
 */
describe('menu maximize gating by group location (VRS-327)', () => {
  /** Radix opens on pointerdown, which jsdom cannot synthesise; Enter works. */
  function openMenu(testId: string): void {
    fireEvent.keyDown(screen.getByTestId(testId), { key: 'Enter' })
  }

  /** Radix omits aria-disabled entirely when the item is enabled. */
  async function isItemDisabled(label: string): Promise<boolean> {
    const item = await screen.findByText(label)
    const menuItem = item.closest('[role="menuitem"]')
    expect(menuItem).not.toBeNull()
    return menuItem?.getAttribute('aria-disabled') === 'true'
  }

  function renderWorkspaceMenu(location: WorkspaceGroupLocation | null): void {
    render(
      <WorkspaceMenu
        presentIds={['service-flow', 'editor-viewer']}
        activePanelId="service-flow"
        activePanelLocation={location}
        onSelectPanel={jest.fn()}
        onMaximizeActive={jest.fn()}
        onFloatActive={jest.fn()}
      />
    )
    openMenu('workspace-menu')
  }

  function renderPanelsMenu(location: WorkspaceGroupLocation | null): void {
    render(
      <WorkspacePanelsMenu
        presentIds={['service-flow', 'editor-viewer']}
        activePanelId="service-flow"
        activePanelLocation={location}
        onSelectPanel={jest.fn()}
        onMaximizeActive={jest.fn()}
        onFloatActive={jest.fn()}
      />
    )
    openMenu('workspace-panels-menu')
  }

  it('enables Maximize in the Workspace menu for a panel docked in the grid', async () => {
    renderWorkspaceMenu('grid')
    expect(await isItemDisabled('Maximize Agenda')).toBe(false)
  })

  it('disables Maximize in the Workspace menu for a floating panel', async () => {
    renderWorkspaceMenu('floating')
    expect(await isItemDisabled('Maximize Agenda')).toBe(true)
    // Float stays available; only maximize is location-gated.
    expect(await isItemDisabled('Float Agenda')).toBe(false)
  })

  it('disables Maximize in the Workspace menu for a popped-out panel', async () => {
    renderWorkspaceMenu('popout')
    expect(await isItemDisabled('Maximize Agenda')).toBe(true)
  })

  it('disables Maximize in the Panels menu for a floating panel', async () => {
    renderPanelsMenu('floating')
    expect(await isItemDisabled('Maximize Agenda')).toBe(true)
  })

  it('enables Maximize in the Panels menu for a panel docked in the grid', async () => {
    renderPanelsMenu('grid')
    expect(await isItemDisabled('Maximize Agenda')).toBe(false)
  })
})
