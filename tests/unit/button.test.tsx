/**
 * Button component tests — disabled state, aria, and loading.
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button } from '@/components/ui/Button'

describe('Button', () => {
  it('renders with accessible name', () => {
    render(<Button>Go Live</Button>)
    expect(screen.getByRole('button', { name: 'Go Live' })).toBeInTheDocument()
  })

  it('is disabled and not clickable when disabled prop is set', async () => {
    const user = userEvent.setup()
    const onClick = jest.fn()
    render(
      <Button disabled onClick={onClick}>
        Disabled
      </Button>
    )
    const button = screen.getByRole('button', { name: 'Disabled' })
    expect(button).toBeDisabled()
    await user.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('sets aria-busy when isLoading', () => {
    render(<Button isLoading>Loading</Button>)
    const button = screen.getByRole('button', { name: 'Loading' })
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(button).toBeDisabled()
  })

  it('renders left and right icons when not loading', () => {
    render(
      <Button
        leftIcon={<span data-testid="left-icon">L</span>}
        rightIcon={<span data-testid="right-icon">R</span>}
      >
        With Icons
      </Button>
    )
    expect(screen.getByTestId('left-icon')).toBeInTheDocument()
    expect(screen.getByTestId('right-icon')).toBeInTheDocument()
  })

  it('maps danger variant to destructive styling class', () => {
    render(<Button variant="danger">Delete</Button>)
    const button = screen.getByRole('button', { name: 'Delete' })
    expect(button.className).toMatch(/destructive|bg-destructive/)
  })

  it('supports warning variant and icon size without heavy drop shadows', () => {
    render(
      <Button variant="warning" size="icon" aria-label="Warn">
        !
      </Button>
    )
    const button = screen.getByRole('button', { name: 'Warn' })
    expect(button.className).toContain('bg-banner-warning-bg')
    expect(button.className).toContain('h-9')
    expect(button.className).toContain('w-9')
  })
})
