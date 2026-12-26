import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WorkspaceFooter } from '../../src/renderer/src/components/workspace/WorkspaceFooter'
import type { OutputProfile } from '../../src/shared/types'

const outputs = {
  audience: {
    id: 'audience' as const,
    enabled: true,
    backgroundMode: 'theme' as const
  },
  stage: {
    id: 'stage' as const,
    enabled: false,
    backgroundMode: 'black' as const
  },
  stream: {
    id: 'stream' as const,
    enabled: true,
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

  it('renders Freeze/Frozen toggle when onToggleFreeze is provided (CLN-22)', async () => {
    const user = userEvent.setup()
    const onToggleFreeze = jest.fn()
    const { rerender } = render(
      <WorkspaceFooter
        outputs={outputs}
        shortcuts={undefined}
        isClear={false}
        isLogoOnly={false}
        isBlackout={false}
        isFrozen={false}
        onToggleClear={jest.fn()}
        onToggleLogo={jest.fn()}
        onToggleBlackout={jest.fn()}
        onToggleFreeze={onToggleFreeze}
      />
    )
    const freezeBtn = screen.getByRole('button', { name: 'Freeze' })
    expect(freezeBtn).toHaveAttribute('aria-pressed', 'false')
    await user.click(freezeBtn)
    expect(onToggleFreeze).toHaveBeenCalledTimes(1)

    rerender(
      <WorkspaceFooter
        outputs={outputs}
        shortcuts={undefined}
        isClear={false}
        isLogoOnly={false}
        isBlackout={false}
        isFrozen={true}
        onToggleClear={jest.fn()}
        onToggleLogo={jest.fn()}
        onToggleBlackout={jest.fn()}
        onToggleFreeze={onToggleFreeze}
      />
    )
    expect(screen.getByRole('button', { name: 'Frozen' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders Clear as a plain one-shot button and disables it when canClear is false (VRS-467)', () => {
    const { rerender } = render(
      <WorkspaceFooter
        outputs={outputs}
        shortcuts={undefined}
        isClear={true}
        canClear={true}
        isLogoOnly={false}
        isBlackout={false}
        onToggleClear={jest.fn()}
        onToggleLogo={jest.fn()}
        onToggleBlackout={jest.fn()}
      />
    )
    const clearBtn = screen.getByRole('button', { name: 'Clear' })
    expect(clearBtn).not.toHaveAttribute('aria-pressed')
    expect(clearBtn).toBeEnabled()

    rerender(
      <WorkspaceFooter
        outputs={outputs}
        shortcuts={undefined}
        isClear={false}
        canClear={false}
        isLogoOnly={false}
        isBlackout={false}
        onToggleClear={jest.fn()}
        onToggleLogo={jest.fn()}
        onToggleBlackout={jest.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()
  })
})
