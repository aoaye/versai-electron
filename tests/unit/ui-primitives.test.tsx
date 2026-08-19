/**
 * UI primitive tests — Input, Dialog, Checkbox, Switch, SegmentedControl.
 */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Checkbox } from '@/components/ui/shadcn/checkbox'
import { Switch } from '@/components/ui/shadcn/switch'
import { SegmentedControl } from '@/components/ui/SegmentedControl'

describe('Input', () => {
  it('associates label with input via htmlFor', () => {
    render(<Input label="Email" id="email-input" />)
    const input = screen.getByLabelText('Email')
    expect(input).toHaveAttribute('id', 'email-input')
  })

  it('exposes error via aria-invalid and role=alert', () => {
    render(<Input label="Name" error="Required" id="name-input" />)
    const input = screen.getByLabelText('Name')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Required')
  })

  it('links helper text via aria-describedby', () => {
    render(<Input label="Bio" helperText="Max 200 chars" id="bio-input" />)
    const input = screen.getByLabelText('Bio')
    const describedBy = input.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy!)).toHaveTextContent('Max 200 chars')
  })
})

describe('Modal (Dialog)', () => {
  it('closes on Escape key', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()
    render(
      <Modal isOpen title="Test Dialog" onClose={onClose}>
        Body content
      </Modal>
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('traps focus within the dialog', async () => {
    const user = userEvent.setup()
    render(
      <Modal isOpen title="Focus Trap" onClose={() => undefined} footer={null}>
        <button type="button">Inner action</button>
      </Modal>
    )
    const closeButton = screen.getByRole('button', { name: 'Close' })
    closeButton.focus()
    expect(document.activeElement).toBe(closeButton)
    await user.tab()
    expect(document.activeElement).not.toBe(document.body)
  })
})

describe('Checkbox', () => {
  it('toggles via keyboard Space', async () => {
    const user = userEvent.setup()
    const onCheckedChange = jest.fn()
    render(<Checkbox aria-label="Accept terms" onCheckedChange={onCheckedChange} />)
    const checkbox = screen.getByRole('checkbox', { name: 'Accept terms' })
    checkbox.focus()
    await user.keyboard(' ')
    expect(onCheckedChange).toHaveBeenCalledWith(true)
  })
})

describe('Switch', () => {
  it('exposes switch role and checked state via aria', async () => {
    const user = userEvent.setup()
    render(<Switch aria-label="Enable feature" defaultChecked />)
    const switchEl = screen.getByRole('switch', { name: 'Enable feature' })
    expect(switchEl).toHaveAttribute('aria-checked', 'true')
    await user.click(switchEl)
    expect(switchEl).toHaveAttribute('aria-checked', 'false')
  })
})

describe('SegmentedControl', () => {
  it('changes selection via keyboard navigation and Space', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()
    render(
      <SegmentedControl
        items={[
          { id: 'a', label: 'Option A' },
          { id: 'b', label: 'Option B' }
        ]}
        value="a"
        onChange={onChange}
      />
    )
    const group = screen.getByRole('radiogroup', { name: 'Segmented control' })
    group.focus()
    await user.keyboard('{ArrowRight}{ }')
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('b')
    })
  })

  it('accepts a custom aria-label when multiple groups share a view', () => {
    render(
      <SegmentedControl
        aria-label="Transition"
        items={[
          { id: 'cut', label: 'Cut' },
          { id: 'fade', label: 'Fade' }
        ]}
        value="cut"
        onChange={() => {}}
      />
    )
    expect(screen.getByRole('radiogroup', { name: 'Transition' })).toBeTruthy()
  })

  it('honours per-item disabled and data-testid', () => {
    render(
      <SegmentedControl
        aria-label="Columns"
        items={[
          { id: '1', label: 'One', 'data-testid': 'col-1' },
          { id: '2', label: 'Two', disabled: true, 'data-testid': 'col-2' }
        ]}
        value="1"
        onChange={() => undefined}
      />
    )
    expect(screen.getByTestId('col-1')).toBeEnabled()
    expect(screen.getByTestId('col-2')).toBeDisabled()
  })
})
