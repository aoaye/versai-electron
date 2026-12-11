import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TextEntryDialog } from '../../../src/renderer/src/components/ui/TextEntryDialog'

it('accepts an empty chord edit only when the operator submits it', async () => {
  const user = userEvent.setup()
  const submit = jest.fn()
  const close = jest.fn()
  const request = {
    title: 'Edit chord',
    label: 'Concert chord symbol',
    initialValue: 'C',
    allowEmpty: true,
    onSubmit: submit
  }
  render(<TextEntryDialog request={request} onClose={close} />)
  const field = screen.getByRole('textbox', { name: request.label })
  expect(field).toHaveFocus()
  await user.clear(field)
  await user.keyboard('{Escape}')
  expect(close).toHaveBeenCalledTimes(1)
  expect(submit).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(submit).toHaveBeenCalledWith('')
})

it('rejects whitespace-only names and supports keyboard submission', async () => {
  const user = userEvent.setup()
  const submit = jest.fn()
  render(
    <TextEntryDialog
      request={{ title: 'Rename style', label: 'Style name', onSubmit: submit }}
      onClose={() => {}}
    />
  )
  await user.type(screen.getByRole('textbox'), '  {Enter}')
  expect(submit).not.toHaveBeenCalled()
  await user.keyboard('Refrain {Enter}')
  expect(submit).toHaveBeenCalledWith('Refrain')
})
