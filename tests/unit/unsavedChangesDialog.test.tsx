import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UnsavedChangesDialog } from '../../src/renderer/src/components/workspace/dialogs/UnsavedChangesDialog'

describe('UnsavedChangesDialog', () => {
  it('renders a custom title and routes Cancel, Discard, and Save', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()
    const onDiscard = jest.fn()
    const onSave = jest.fn()
    render(
      <UnsavedChangesDialog
        isOpen
        title="Leave editor?"
        onClose={onClose}
        onDiscard={onDiscard}
        onSave={onSave}
      />
    )
    expect(screen.getByRole('heading', { name: 'Leave editor?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Discard Changes' }))
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onDiscard).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledTimes(1)
  })
})
