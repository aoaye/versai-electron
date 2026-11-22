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

  it('aligns outer pill, left/right end-caps, and full-height divider flush (UI-16)', () => {
    const { container } = render(
      <SplitButton
        label="End Service"
        variant="danger"
        size="xs"
        onClick={() => {}}
        menuAriaLabel="Service options"
        items={[{ id: 'a', label: 'Option A', onClick: () => {} }]}
      />
    )

    const outer = container.firstElementChild as HTMLElement
    const primaryBtn = screen.getByRole('button', { name: 'End Service' })
    const menuBtn = screen.getByRole('button', { name: 'Service options' })
    const divider = container.querySelector('[aria-hidden="true"]') as HTMLElement

    expect(outer.className).toContain('items-stretch')
    expect(outer.className).toContain('rounded-pill')
    expect(outer.className).toContain('h-6')
    expect(primaryBtn.className).toContain('rounded-l-pill')
    expect(primaryBtn.className).toContain('h-full')
    expect(menuBtn.className).toContain('rounded-r-pill')
    expect(menuBtn.className).toContain('h-full')
    expect(divider.className).toContain('self-stretch')
  })
})
