import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InfoTooltip } from '../../../src/renderer/src/components/ui'

describe('InfoTooltip (UI-22)', () => {
  it('opens on focus/hover, sets aria-describedby, and closes on Escape', async () => {
    const user = userEvent.setup()
    render(<InfoTooltip label="VAD info" content="Voice activity detection sensitivity." />)

    const trigger = screen.getByRole('button', { name: 'VAD info' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    await user.tab()
    expect(trigger).toHaveFocus()
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip).toHaveTextContent('Voice activity detection sensitivity.')
    expect(trigger).toHaveAttribute('aria-describedby', tooltip.id)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
