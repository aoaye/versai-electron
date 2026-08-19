/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { LevelMeter } from '../../../src/renderer/src/components/settings/LevelMeter'

describe('LevelMeter', () => {
  it('exposes a meter whose value follows speech level', () => {
    render(<LevelMeter value={0.42} />)
    const meter = screen.getByRole('meter', { name: 'Input level' })
    expect(meter).toHaveAttribute('aria-valuenow', '42')
    expect(screen.getByText(/Speak to confirm/)).toBeInTheDocument()
  })

  it('idles at zero when capture is disabled', () => {
    render(<LevelMeter value={0.9} enabled={false} capturing={false} />)
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', 'Capture off')
  })

  it('does not say capture is off while the microphone is starting', () => {
    render(<LevelMeter value={0.9} enabled capturing={false} />)
    expect(screen.getByText(/Waiting for the microphone/)).toBeInTheDocument()
    expect(screen.queryByText(/capture is off/i)).toBeNull()
  })

  it('does not say waiting when enable is on but start failed', () => {
    render(<LevelMeter value={0.9} enabled capturing={false} failed />)
    expect(screen.getByText(/Microphone is not capturing/)).toBeInTheDocument()
    expect(screen.queryByText(/Waiting for the microphone/)).toBeNull()
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', 'Failed')
  })
})

describe('LevelMeter interaction', () => {
  it('is not a focus trap', () => {
    render(<LevelMeter value={0.1} />)
    fireEvent.click(screen.getByTestId('audio-level-meter'))
    expect(screen.getByRole('meter')).toBeInTheDocument()
  })
})
