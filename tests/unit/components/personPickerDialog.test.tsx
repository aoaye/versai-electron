import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PersonPickerDialog } from '../../../src/renderer/src/components/serviceReview/PersonPickerDialog'

const listPersons = jest.fn()
const onReview = jest.fn()
const onClose = jest.fn()
const people = [
  { id: 'one', displayName: 'Alex', role: 'guest', status: 'ACTIVE' },
  { id: 'two', displayName: 'Alex', role: 'host', status: 'ACTIVE' },
  { id: 'old', displayName: 'Former', role: 'guest', status: 'TOMBSTONED' },
  { id: 'gone', displayName: 'Deleted', role: 'host', status: 'DELETED' }
]

function picker(linkedPersonId: string | null = null, isOpen = true): React.ReactElement {
  return (
    <PersonPickerDialog
      mode="archive"
      isOpen={isOpen}
      speakerLabel="Speaker 2"
      linkedPersonId={linkedPersonId}
      onReview={onReview}
      onClose={onClose}
    />
  )
}

beforeEach(() => {
  listPersons.mockReset().mockResolvedValue({ success: true, data: people })
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { speakerIdentity: { listPersons } }
  })
  onReview.mockReset().mockResolvedValue(true)
  onClose.mockReset()
})

it('searches only active people, distinguishes duplicates and requires an explicit keyboard link', async () => {
  const user = userEvent.setup()
  render(picker('one'))
  expect(await screen.findByTestId('speaker-person-picker-select-one')).toBeDisabled()
  expect(screen.getByTestId('speaker-person-picker-linked')).toHaveTextContent('Alex · guest · one')
  expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
    /Speaker 2.*display name.*does not enroll/
  )
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  expect(screen.getByRole('textbox', { name: 'Search people' })).toHaveFocus()
  await user.keyboard('aLeX{Enter}')
  expect(onReview).not.toHaveBeenCalled()
  await user.tab()
  expect(screen.getByRole('button', { name: /Alex.*host.*two.*Link/ })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(onReview).toHaveBeenCalledWith({ kind: 'link', personId: 'two' })
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('isolates Escape from live controls and restores the opener', async () => {
  const user = userEvent.setup()
  const live = jest.fn()
  const button = document.createElement('button')
  document.body.append(button)
  button.focus()
  window.addEventListener('keydown', live)
  try {
    const { unmount } = render(picker())
    expect(await screen.findByRole('dialog')).toHaveAttribute('data-emergency-shortcuts-only')
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(live).not.toHaveBeenCalled()
    expect(onReview).not.toHaveBeenCalled()
    unmount()
    await waitFor(() => expect(button).toHaveFocus())
  } finally {
    button.remove()
    window.removeEventListener('keydown', live)
  }
})

it('preserves a failed creation and guards against duplicate writes and dismissal while saving', async () => {
  const user = userEvent.setup()
  let finish!: (ok: boolean) => void
  onReview.mockReturnValueOnce(
    new Promise<boolean>((resolve) => {
      finish = resolve
    })
  )
  render(picker())
  await screen.findByTestId('speaker-person-picker-select-one')
  await user.click(screen.getByRole('button', { name: 'Create person' }))
  expect(screen.getByLabelText('Display name')).toHaveFocus()
  await user.keyboard('  Grace  {Enter}{Enter}{Escape}')
  expect(screen.getByRole('button', { name: 'Create person and link' })).toBeDisabled()
  expect(onReview).toHaveBeenCalledTimes(1)
  expect(onReview).toHaveBeenCalledWith({ kind: 'create', displayName: 'Grace' })
  await act(async () => finish(false))
  expect(screen.getByRole('alert')).toHaveTextContent(/try again/)
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Display name')).toHaveValue('  Grace  ')
  await user.click(screen.getByRole('button', { name: 'Create person and link' }))
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('retries a failed directory read and lets the reviewer unlink an unavailable person', async () => {
  const user = userEvent.setup()
  listPersons.mockRejectedValueOnce(new Error('offline'))
  onReview.mockRejectedValueOnce(new Error('stale'))
  render(picker('old'))
  await user.click(await screen.findByRole('button', { name: 'Try again' }))
  await screen.findByTestId('speaker-person-picker-select-one')
  expect(screen.getByTestId('speaker-person-picker-linked')).toHaveTextContent(
    'unavailable person · old'
  )
  await user.click(screen.getByRole('button', { name: 'Unlink and keep service name' }))
  expect(onReview).toHaveBeenCalledWith({ kind: 'unlink' })
  expect(screen.getByRole('alert')).toHaveTextContent(/try again/)
  expect(onClose).not.toHaveBeenCalled()
})

it('ignores a late directory response and clears the query on reopen', async () => {
  const user = userEvent.setup()
  let finish!: (result: unknown) => void
  listPersons.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    })
  )
  const { rerender } = render(picker())
  await user.keyboard('unrelated')
  rerender(picker(null, false))
  rerender(picker())
  await screen.findByTestId('speaker-person-picker-select-one')
  await act(async () => finish({ success: true, data: [] }))
  expect(screen.getByLabelText('Search people')).toHaveValue('')
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
})

it('bounds large lists while searching the full directory', async () => {
  const user = userEvent.setup()
  listPersons.mockResolvedValueOnce({
    success: true,
    data: Array.from({ length: 51 }, (_, index) => ({ ...people[0], id: String(index) }))
  })
  render(picker())
  await user.click(await screen.findByRole('button', { name: 'Next' }))
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  await user.tab()
  expect(screen.getByTestId('speaker-person-picker-select-50')).toHaveFocus()
  await user.type(screen.getByLabelText('Search people'), '42')
  expect(screen.getByTestId('speaker-person-picker-select-42')).toBeVisible()
  expect(onReview).not.toHaveBeenCalled()
})

it('explains reserved service names without attempting a write', async () => {
  render(picker())
  await screen.findByTestId('speaker-person-picker-select-one')
  await userEvent.click(screen.getByTestId('speaker-person-picker-tab-create'))
  await userEvent.type(screen.getByTestId('speaker-person-picker-name'), 'speaker_1{Enter}')
  expect(screen.getByRole('alert')).toHaveTextContent(/reserved/)
  expect(onReview).not.toHaveBeenCalled()
})
