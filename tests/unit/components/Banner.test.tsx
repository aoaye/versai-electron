import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Banner, Button } from '../../../src/renderer/src/components/ui'

describe('Banner (UI-22)', () => {
  it('renders semantic variants, title, action, and dismiss button', async () => {
    const user = userEvent.setup()
    const onDismiss = jest.fn()
    render(
      <Banner
        variant="warning"
        title="Previous service interrupted"
        action={
          <Button size="xs" variant="warning">
            End Service
          </Button>
        }
        onDismiss={onDismiss}
      >
        Resolve before starting a new run.
      </Banner>
    )

    const status = screen.getByRole('status')
    expect(status.className).toContain('bg-banner-warning-bg')
    expect(status.className).toContain('text-banner-warning-fg')
    expect(screen.getByText('Previous service interrupted')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End Service' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
