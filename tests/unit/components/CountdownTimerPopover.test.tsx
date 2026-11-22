import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  CountdownTimerPopover,
  type CountdownTimerPopoverProps
} from '../../../src/renderer/src/components/workspace/CountdownTimerPopover'

function buildProps(
  overrides: Partial<CountdownTimerPopoverProps> = {}
): CountdownTimerPopoverProps {
  return {
    isTimerActive: false,
    countdownTimeLeft: 0,
    timerPresets: [300, 600, 900],
    onStartTimer: jest.fn(),
    onStopTimer: jest.fn(),
    onResumeTimer: jest.fn(),
    onAddTimerSeconds: jest.fn(),
    onSubtractTimerSeconds: jest.fn(),
    onResetTimer: jest.fn(),
    onClearTimer: jest.fn(),
    onRemoveTimerPreset: jest.fn(),
    onAddTimerPreset: jest.fn(),
    onNotify: jest.fn(),
    ...overrides
  }
}

describe('CountdownTimerPopover (UI-16)', () => {
  it('formats countdown time and preset labels in the UI accurately', async () => {
    const user = userEvent.setup()
    render(
      <CountdownTimerPopover
        {...buildProps({
          isTimerActive: true,
          countdownTimeLeft: 125,
          timerPresets: [300, 90, 45]
        })}
      />
    )

    const trigger = screen.getByRole('button', { name: 'Worship Service Countdown Timer' })
    expect(trigger).toHaveTextContent('2:05')

    await user.click(trigger)
    expect(screen.getByTestId('countdown-digital-readout')).toHaveTextContent('2:05')
    expect(screen.getByRole('button', { name: 'Start 5m Timer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start 1m 30s Timer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start 45s Timer' })).toBeInTheDocument()
  })

  it('opens and closes via trigger, outside click, and Escape', async () => {
    const user = userEvent.setup()
    render(<CountdownTimerPopover {...buildProps()} />)

    const trigger = screen.getByRole('button', { name: 'Worship Service Countdown Timer' })
    expect(trigger.className).toContain('rounded-pill')
    expect(screen.queryByRole('dialog', { name: 'Countdown Timer' })).not.toBeInTheDocument()

    await user.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Countdown Timer' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Countdown Timer' })).not.toBeInTheDocument()

    await user.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Countdown Timer' })).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog', { name: 'Countdown Timer' })).not.toBeInTheDocument()
  })

  it('starts presets, protects built-in 5m/10m presets, and allows removing custom presets', async () => {
    const user = userEvent.setup()
    const props = buildProps({ timerPresets: [300, 600, 900] })
    render(<CountdownTimerPopover {...props} />)

    await user.click(screen.getByRole('button', { name: 'Worship Service Countdown Timer' }))

    // Only the custom 15m (900s) preset should have a remove button
    const removeButtons = screen.getAllByRole('button', { name: 'Remove preset' })
    expect(removeButtons).toHaveLength(1)

    await user.click(removeButtons[0])
    expect(props.onRemoveTimerPreset).toHaveBeenCalledWith(900)
    expect(props.onStartTimer).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Start 5m Timer' }))
    expect(props.onStartTimer).toHaveBeenCalledWith(300)
    expect(screen.queryByRole('dialog', { name: 'Countdown Timer' })).not.toBeInTheDocument()
  })

  it('validates custom duration on Start and Save', async () => {
    const user = userEvent.setup()
    const props = buildProps()
    render(<CountdownTimerPopover {...props} />)

    await user.click(screen.getByRole('button', { name: 'Worship Service Countdown Timer' }))

    const minInput = screen.getByLabelText('Custom timer minutes')
    const secInput = screen.getByLabelText('Custom timer seconds')

    await user.clear(minInput)
    await user.type(minInput, '0')
    await user.clear(secInput)
    await user.type(secInput, '0')

    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(props.onNotify).toHaveBeenCalledWith('Please enter a duration greater than 0', 'danger')
    expect(props.onStartTimer).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(props.onNotify).toHaveBeenCalledWith('Please enter a duration greater than 0', 'danger')
    expect(props.onAddTimerPreset).not.toHaveBeenCalled()

    await user.clear(minInput)
    await user.type(minInput, '3')
    await user.clear(secInput)
    await user.type(secInput, '15')

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(props.onAddTimerPreset).toHaveBeenCalledWith(195)
    expect(props.onNotify).toHaveBeenCalledWith('Preset saved!', 'success')

    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(props.onStartTimer).toHaveBeenCalledWith(195)
  })

  it('wires all active transport actions and displays overtime safely', async () => {
    const user = userEvent.setup()
    const props = buildProps({
      isTimerActive: true,
      countdownTimeLeft: -15,
      countdownDurationSec: 300
    })
    render(<CountdownTimerPopover {...props} />)

    const trigger = screen.getByRole('button', { name: 'Worship Service Countdown Timer' })
    expect(trigger).toHaveTextContent('+0:15')

    await user.click(trigger)
    expect(screen.getByTestId('countdown-status-badge')).toHaveTextContent('Overtime')
    expect(screen.getByTestId('countdown-digital-readout')).toHaveTextContent('+0:15')
    expect(screen.getByRole('progressbar', { name: 'Countdown progress' })).toHaveAttribute(
      'aria-valuenow',
      '100'
    )

    await user.click(screen.getByRole('button', { name: '+30s' }))
    expect(props.onAddTimerSeconds).toHaveBeenCalledWith(30)

    await user.click(screen.getByRole('button', { name: '−30s' }))
    expect(props.onSubtractTimerSeconds).toHaveBeenCalledWith(30)

    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(props.onStopTimer).toHaveBeenCalledTimes(1)

    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(props.onResumeTimer).toHaveBeenCalledTimes(1)

    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(props.onResetTimer).toHaveBeenCalledTimes(1)

    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(props.onClearTimer).toHaveBeenCalledTimes(1)
  })

  it('renders Paused badge with warning token and accurate mid-countdown progress bar', async () => {
    const user = userEvent.setup()
    render(
      <CountdownTimerPopover
        {...buildProps({
          isTimerActive: true,
          countdownTimeLeft: 150,
          countdownDurationSec: 300,
          countdownState: 'paused'
        })}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Worship Service Countdown Timer' }))

    const badge = screen.getByTestId('countdown-status-badge')
    expect(badge).toHaveTextContent('Paused')
    expect(badge.className).toContain('text-banner-warning-fg')
    expect(screen.getByRole('progressbar', { name: 'Countdown progress' })).toHaveAttribute(
      'aria-valuenow',
      '50'
    )
  })

  it('hides trigger label text when collapsed while keeping accessible label', () => {
    render(
      <CountdownTimerPopover
        {...buildProps({ collapsed: true, isTimerActive: true, countdownTimeLeft: 120 })}
      />
    )
    const trigger = screen.getByRole('button', { name: 'Worship Service Countdown Timer' })
    expect(trigger).not.toHaveTextContent('2:00')
  })
})
