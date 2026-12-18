import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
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

describe('shared notification queue', () => {
  let api: ReturnType<typeof useToast>
  beforeEach(() => {
    jest.useFakeTimers()
    api = renderHook(useToast, { wrapper: ToastProvider }).result.current
  })
  afterEach(() => jest.useRealTimers())

  it('refreshes a visible message in place, then allows a fresh notification after expiry', () => {
    let first = ''
    act(() => {
      first = api.toast('Saved', 'success')
    })
    const original = screen.getByText('Saved')
    act(() => {
      jest.advanceTimersByTime(2500)
    })
    act(() => {
      expect(api.toast('Saved', 'success')).toBe(first)
    })
    expect(screen.getByText('Saved')).toBe(original)
    act(() => {
      jest.advanceTimersByTime(2999)
    })
    expect(original).toBeInTheDocument()
    act(() => {
      jest.advanceTimersByTime(1)
    })
    expect(original).not.toBeInTheDocument()
    act(() => {
      expect(api.toast('Saved', 'success')).not.toBe(first)
    })
  })

  it('counts same-batch errors separately from warnings and resets on dismissal', () => {
    act(() => {
      api.toast('Offline', 'warning')
      for (let i = 0; i < 3; i++) api.toast('Offline', 'danger')
    })
    expect(screen.getAllByText('Offline')).toHaveLength(2)
    expect(screen.getByText('×3')).toBeInTheDocument()
    const close = screen.getAllByLabelText('Dismiss notification')[1]
    expect(close).toHaveClass('pointer-events-auto')
    expect(close.closest('li')).toHaveClass('pointer-events-none')
    fireEvent.click(close)
    act(() => {
      api.toast('Offline', 'danger')
    })
    expect(screen.queryByText('×3')).not.toBeInTheDocument()
    expect(screen.getAllByText('Offline')).toHaveLength(2)
  })

  it('preserves independent progress IDs and gives queued messages their full duration', () => {
    let first = ''
    act(() => {
      first = api.toast('Importing', 'info', 0)
      expect(api.toast('Importing', 'info', 0)).not.toBe(first)
      api.toast('Other', 'info', 0)
      api.toast('Waiting', 'info', 1000)
      api.updateToast(first, { message: 'Halfway', progress: 50 })
    })
    expect(screen.getByText('Halfway')).toBeInTheDocument()
    expect(screen.getByText('Importing')).toBeInTheDocument()
    expect(screen.queryByText('Waiting')).not.toBeInTheDocument()
    act(() => {
      api.updateToast(first, { message: 'Finished', duration: 2000 })
    })
    act(() => {
      jest.advanceTimersByTime(2000)
    })
    expect(screen.getByText('Waiting')).toBeInTheDocument()
    act(() => {
      jest.advanceTimersByTime(1000)
    })
    expect(screen.queryByText('Waiting')).not.toBeInTheDocument()
  })
})
