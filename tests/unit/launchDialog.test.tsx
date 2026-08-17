import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LaunchDialog } from '../../src/renderer/src/components/workspace/dialogs/LaunchDialog'

describe('LaunchDialog', () => {
  it('toggles dashboard-on-startup without touching settings store', async () => {
    const user = userEvent.setup()
    const onShowDashboardChange = jest.fn()
    render(
      <LaunchDialog
        isOpen
        onClose={jest.fn()}
        showDashboardOnStartup={false}
        onShowDashboardChange={onShowDashboardChange}
        recentProjects={[]}
        onNewPlan={jest.fn()}
        onOpenPlan={jest.fn()}
        onOpenRecent={jest.fn()}
      />
    )
    expect(screen.getByRole('heading', { name: 'Welcome to VersAI' })).toBeInTheDocument()
    expect(screen.getByText('No recent services')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Show this dashboard on startup/i }))
    expect(onShowDashboardChange).toHaveBeenCalledWith(true)
  })

  it('opens a recent project via callback', async () => {
    const user = userEvent.setup()
    const onOpenRecent = jest.fn()
    const project = {
      id: 'p1',
      name: 'Sunday',
      path: '/plans/sunday.json',
      lastModified: 0
    }
    render(
      <LaunchDialog
        isOpen
        onClose={jest.fn()}
        showDashboardOnStartup
        onShowDashboardChange={jest.fn()}
        recentProjects={[project]}
        onNewPlan={jest.fn()}
        onOpenPlan={jest.fn()}
        onOpenRecent={onOpenRecent}
      />
    )
    await user.click(screen.getByText('Sunday'))
    expect(onOpenRecent).toHaveBeenCalledWith(project)
  })
})
