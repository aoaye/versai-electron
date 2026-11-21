import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SplitButton } from '../../../src/renderer/src/components/ui'

describe('SplitButton (UI-22)', () => {
  it('triggers primary action independently of dropdown menu items', async () => {
    const user = userEvent.setup()
    const onPrimary = jest.fn()
    const onPreflight = jest.fn()

    render(
      <SplitButton
        label="Start Service"
        onClick={onPrimary}
        menuAriaLabel="Service options"
        items={[{ id: 'preflight', label: 'Production Preflight', onClick: onPreflight }]}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Start Service' }))
    expect(onPrimary).toHaveBeenCalledTimes(1)
    expect(onPreflight).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Service options' }))
    await user.click(screen.getByText('Production Preflight'))
    expect(onPreflight).toHaveBeenCalledTimes(1)
  })

  it('disables both primary and menu triggers when disabled', () => {
    render(
      <SplitButton
        label="Start Service"
        onClick={() => {}}
        disabled
        menuAriaLabel="Service options"
        items={[{ id: 'a', label: 'Option A', onClick: () => {} }]}
      />
    )

    expect(screen.getByRole('button', { name: 'Start Service' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Service options' })).toBeDisabled()
  })
})
