import { useState, type ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, Input, Popover } from '../../../src/renderer/src/components/ui'

function TestPopoverHarness(): ReactElement {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <div>
      <button type="button" data-testid="outside-element">
        Outside
      </button>
      <Popover
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        aria-label="Test popover"
        trigger={
          <Button type="button" size="xs" onClick={() => setIsOpen((prev) => !prev)}>
            Open
          </Button>
        }
      >
        <div data-testid="popover-body">
          <Input inputSize="xs" aria-label="Compact input" placeholder="Type here" />
        </div>
      </Popover>
    </div>
  )
}

describe('Popover primitive (UI-01)', () => {
  it('opens on trigger click and closes on Escape or outside click without closing on inside click', async () => {
    const user = userEvent.setup()
    render(<TestPopoverHarness />)

    expect(screen.queryByRole('dialog', { name: 'Test popover' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open' }))
    const dialog = screen.getByRole('dialog', { name: 'Test popover' })
    expect(dialog).toBeInTheDocument()

    const compactInput = screen.getByLabelText('Compact input')
    await user.click(compactInput)
    expect(screen.getByRole('dialog', { name: 'Test popover' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Test popover' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByRole('dialog', { name: 'Test popover' })).toBeInTheDocument()

    await user.click(screen.getByTestId('outside-element'))
    expect(screen.queryByRole('dialog', { name: 'Test popover' })).not.toBeInTheDocument()
  })
})
