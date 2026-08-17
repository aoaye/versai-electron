import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WorkspaceFooter } from '../../src/renderer/src/components/workspace/WorkspaceFooter'
import type { OutputProfile } from '../../src/shared/types'

const outputs = {
  audience: {
    id: 'audience' as const,
    enabled: true,
    layout: 'full' as const,
    backgroundMode: 'theme' as const
  },
  stage: {
    id: 'stage' as const,
    enabled: false,
    layout: 'confidence' as const,
    backgroundMode: 'black' as const
  },
  stream: {
    id: 'stream' as const,
    enabled: true,
    layout: 'full' as const,
    backgroundMode: 'theme' as const
  }
} satisfies Record<'audience' | 'stage' | 'stream', OutputProfile>

describe('WorkspaceFooter', () => {
  it('shows output On/Off and fires the three toggles', async () => {
    const user = userEvent.setup()
    const onToggleClear = jest.fn()
    const onToggleLogo = jest.fn()
    const onToggleBlackout = jest.fn()
    render(
      <WorkspaceFooter
        outputs={outputs}
        shortcuts={undefined}
        isClear={false}
        isLogoOnly={false}
        isBlackout={false}
        onToggleClear={onToggleClear}
        onToggleLogo={onToggleLogo}
        onToggleBlackout={onToggleBlackout}
      />
    )
    expect(screen.getByText(/Audience: On/)).toBeInTheDocument()
    expect(screen.getByText(/Stage: Off/)).toBeInTheDocument()
    expect(screen.getByText(/Stream: On/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await user.click(screen.getByRole('button', { name: 'Logo' }))
    await user.click(screen.getByRole('button', { name: 'Blackout' }))
    expect(onToggleClear).toHaveBeenCalledTimes(1)
    expect(onToggleLogo).toHaveBeenCalledTimes(1)
    expect(onToggleBlackout).toHaveBeenCalledTimes(1)
  })
})
