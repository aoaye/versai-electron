import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider, useToast } from '../../../src/renderer/src/components/ui/Toast'

function TriggerToast(): JSX.Element {
  const { toast } = useToast()
  return (
    <button type="button" onClick={() => toast('Saved', 'success')}>
      Show toast
    </button>
  )
}

describe('ToastViewport positioning', () => {
  it('positions toast viewport above WorkspaceFooter across sm+ breakpoints', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <ToastProvider>
        <TriggerToast />
      </ToastProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Show toast' }))
    expect(screen.getByText('Saved')).toBeInTheDocument()

    const viewport = container.querySelector('ol')
    expect(viewport).not.toBeNull()
    expect(viewport?.className).toContain('bottom-14')
    expect(viewport?.className).toContain('sm:bottom-14')
    expect(viewport?.className).toContain('pointer-events-none')
    expect(viewport?.className).not.toContain('sm:bottom-0')
  })
})

function ToggleFeedback(): JSX.Element {
  const { toast } = useToast()
  return (
    <>
      {['Draft saved', 'Output Frozen', 'Output Unfrozen'].map((message, index) => (
        <button
          key={message}
          onClick={() =>
            toast(message, 'info', {
              duration: 3000,
              replacementKey: index > 0 ? 'output-freeze' : undefined
            })
          }
        >
          {'Trigger ' + message}
        </button>
      ))}
    </>
  )
}

it('replaces only the prior state notification and restarts its dismissal time', () => {
  jest.useFakeTimers()
  try {
    render(
      <ToastProvider>
        <ToggleFeedback />
      </ToastProvider>
    )
    const show = (msg: string): void => {
      fireEvent.click(screen.getByText('Trigger ' + msg))
    }
    show('Draft saved')
    show('Output Frozen')
    act(() => {
      jest.advanceTimersByTime(2000)
    })
    show('Output Unfrozen')
    expect(screen.queryByText('Output Frozen')).not.toBeInTheDocument()
    expect(screen.getByText('Draft saved')).toBeInTheDocument()
    act(() => {
      jest.advanceTimersByTime(1001)
    })
    expect(screen.getByText('Output Unfrozen')).toBeInTheDocument()
    expect(screen.queryByText('Draft saved')).not.toBeInTheDocument()
    act(() => {
      jest.advanceTimersByTime(2000)
    })
    expect(screen.queryByText('Output Unfrozen')).not.toBeInTheDocument()
  } finally {
    jest.useRealTimers()
  }
})
