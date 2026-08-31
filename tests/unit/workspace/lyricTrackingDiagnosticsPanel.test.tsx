import { act, render, screen } from '@testing-library/react'
import { LyricTrackingDiagnosticsPanel } from '../../../src/renderer/src/components/workspace/LyricTrackingDiagnosticsPanel'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('LyricTrackingDiagnosticsPanel (VRS-169)', () => {
  beforeEach(() => {
    act(() => {
      useSettingsStore.setState({ lyricTrackingDiagnosticsEnabled: false })
    })
    ;(window as unknown as { api: unknown }).api = {
      lyricTracking: {
        getDiagnostics: jest.fn(async () => ({
          success: true,
          data: {
            schemaVersion: 1,
            policyVersion: 1,
            health: 'OFF',
            queue: {
              factual: 0,
              committed: 0,
              provisionalPending: false,
              dropped: 0,
              provisionalOverwrites: 0
            },
            latencyP50Ms: null,
            latencyP95Ms: null,
            traces: [],
            redacted: true
          }
        }))
      }
    }
  })

  it('is absent unless the diagnostics gate is enabled', () => {
    const { rerender } = render(<LyricTrackingDiagnosticsPanel />)
    expect(screen.queryByTestId('lyric-tracking-diagnostics-panel')).toBeNull()

    act(() => {
      useSettingsStore.setState({ lyricTrackingDiagnosticsEnabled: true })
    })
    rerender(<LyricTrackingDiagnosticsPanel />)
    expect(screen.getByTestId('lyric-tracking-diagnostics-panel')).toBeInTheDocument()
  })
})
