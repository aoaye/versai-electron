/**
 * @jest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DiagnosticsWorkspacePanel } from '../../../src/renderer/src/components/workspace/DiagnosticsWorkspacePanel'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('DiagnosticsWorkspacePanel (AI-17)', () => {
  const originalState = useSettingsStore.getState()

  beforeEach(() => {
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      liveSuggestionDiagnosticsEnabled: false,
      lyricTrackingDiagnosticsEnabled: false,
      timeCodeDiagnosticsEnabled: false,
      updateSettings: jest.fn().mockResolvedValue(undefined) as never
    })
  })

  afterEach(() => {
    cleanup()
    useSettingsStore.setState({
      audioCaptureEnabled: originalState.audioCaptureEnabled,
      liveSuggestionDiagnosticsEnabled: originalState.liveSuggestionDiagnosticsEnabled,
      lyricTrackingDiagnosticsEnabled: originalState.lyricTrackingDiagnosticsEnabled,
      timeCodeDiagnosticsEnabled: originalState.timeCodeDiagnosticsEnabled,
      updateSettings: originalState.updateSettings
    })
  })

  it('renders all three diagnostics sections collapsed by default and toggles each independently', () => {
    render(<DiagnosticsWorkspacePanel />)

    expect(screen.getByTestId('diagnostics-workspace-panel')).toBeInTheDocument()
    expect(screen.getByTestId('diagnostics-section-live')).toHaveClass('shrink-0')
    expect(screen.getByTestId('diagnostics-section-lyric')).toHaveClass('shrink-0')
    expect(screen.getByTestId('diagnostics-section-timecode')).toHaveClass('shrink-0')
    const liveToggle = screen.getByTestId('diagnostics-section-toggle-live')
    const lyricToggle = screen.getByTestId('diagnostics-section-toggle-lyric')
    const timecodeToggle = screen.getByTestId('diagnostics-section-toggle-timecode')

    expect(liveToggle).toHaveAttribute('aria-expanded', 'false')
    expect(lyricToggle).toHaveAttribute('aria-expanded', 'false')
    expect(timecodeToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('diagnostics-enable-live')).not.toBeInTheDocument()

    fireEvent.click(liveToggle)
    expect(liveToggle).toHaveAttribute('aria-expanded', 'true')
    expect(lyricToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('diagnostics-enable-live')).toBeInTheDocument()
    fireEvent.click(liveToggle)
    expect(liveToggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(lyricToggle)
    expect(lyricToggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(lyricToggle)
    expect(lyricToggle).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(timecodeToggle)
    expect(timecodeToggle).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(timecodeToggle)
    expect(timecodeToggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('offers one-click Enable actions when individual diagnostics toggles are off', () => {
    const updateSettings = useSettingsStore.getState().updateSettings as jest.Mock
    render(<DiagnosticsWorkspacePanel />)

    fireEvent.click(screen.getByTestId('diagnostics-section-toggle-live'))
    fireEvent.click(screen.getByTestId('diagnostics-enable-live'))
    expect(updateSettings).toHaveBeenCalledWith({ liveSuggestionDiagnosticsEnabled: true })

    fireEvent.click(screen.getByTestId('diagnostics-section-toggle-lyric'))
    fireEvent.click(screen.getByTestId('diagnostics-enable-lyric'))
    expect(updateSettings).toHaveBeenCalledWith({ lyricTrackingDiagnosticsEnabled: true })

    fireEvent.click(screen.getByTestId('diagnostics-section-toggle-timecode'))
    fireEvent.click(screen.getByTestId('diagnostics-enable-timecode'))
    expect(updateSettings).toHaveBeenCalledWith({ timeCodeDiagnosticsEnabled: true })
  })

  it('shows Standby status when live diagnostics are enabled without audio capture', () => {
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      liveSuggestionDiagnosticsEnabled: true
    })

    render(<DiagnosticsWorkspacePanel />)
    const liveToggle = screen.getByTestId('diagnostics-section-toggle-live')
    expect(liveToggle).toHaveTextContent('Standby')

    fireEvent.click(liveToggle)
    expect(screen.getByText(/Start live audio capture to stream telemetry/i)).toBeInTheDocument()
    expect(screen.queryByTestId('live-diagnostics-panel')).not.toBeInTheDocument()
  })

  it('mounts embedded diagnostics panels with subsections collapsed by default when enabled', () => {
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      liveSuggestionDiagnosticsEnabled: true,
      lyricTrackingDiagnosticsEnabled: true,
      timeCodeDiagnosticsEnabled: true
    })

    const { container } = render(<DiagnosticsWorkspacePanel />)

    fireEvent.click(screen.getByTestId('diagnostics-section-toggle-live'))
    expect(screen.getByTestId('live-diagnostics-panel')).toBeInTheDocument()
    const liveDetails = container.querySelectorAll('[data-testid="live-diagnostics-panel"] details')
    expect(liveDetails.length).toBeGreaterThan(0)
    liveDetails.forEach((el) => expect(el).not.toHaveAttribute('open'))

    fireEvent.click(screen.getByTestId('diagnostics-section-toggle-lyric'))
    expect(screen.getByTestId('lyric-tracking-diagnostics-panel')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('diagnostics-section-toggle-timecode'))
    expect(screen.getByTestId('time-code-diagnostics-panel')).toBeInTheDocument()
    const timecodeDetails = container.querySelectorAll(
      '[data-testid="time-code-diagnostics-panel"] details'
    )
    expect(timecodeDetails.length).toBeGreaterThan(0)
    timecodeDetails.forEach((el) => expect(el).not.toHaveAttribute('open'))
  })
})
