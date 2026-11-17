import { render, screen } from '@testing-library/react'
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
