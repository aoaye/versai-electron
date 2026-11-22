/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WorkspacePanelsMenu } from '../../src/renderer/src/components/workspace/WorkspacePanelsMenu'

describe('WorkspacePanelsMenu (UI-15)', () => {
  it('uses size xs trigger, shared floating surface chrome, and triggers reset callback', async () => {
    const user = userEvent.setup()
    const onResetLayout = jest.fn()
    render(
      <WorkspacePanelsMenu
        presentIds={['agenda', 'library']}
        onSelectPanel={() => undefined}
        onResetLayout={onResetLayout}
      />
    )

    const trigger = screen.getByTestId('workspace-panels-menu')
    expect(trigger.className).toContain('h-6')

    await user.click(trigger)
    const menu = screen.getByRole('menu')
    expect(menu.className).toContain('border-border-subtle')
    expect(menu.className).toContain('bg-background-elevated')
    expect(menu.className).toContain('shadow-md')

    await user.click(screen.getByRole('menuitem', { name: 'Reset Workspace Layout…' }))
    expect(onResetLayout).toHaveBeenCalledTimes(1)
  })
})
