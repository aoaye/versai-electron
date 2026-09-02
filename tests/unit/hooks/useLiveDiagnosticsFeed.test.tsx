/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { emptyStabilizedSnapshot } from '../../../src/shared/transcriptStabilization'
import { useLiveDiagnosticsFeed } from '../../../src/renderer/src/hooks/useLiveDiagnosticsFeed'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

describe('useLiveDiagnosticsFeed', () => {
  const getStats = jest.fn()
  const getVadSnapshot = jest.fn()
  const onHypothesis = jest.fn()

  beforeEach(() => {
    jest.useFakeTimers()
    getStats.mockReset()
    getVadSnapshot.mockReset()
    onHypothesis.mockReset()
    getStats.mockResolvedValue({
      success: true,
      data: { droppedFrames: 2, queueLength: 10, capacity: 100, consumerPaused: false }
    })
    getVadSnapshot.mockResolvedValue({
      success: true,
      data: {
        enabled: true,
        inSpeech: true,
        audioTimeMs: 1200,
        recentEvents: [{ type: 'speechStart', audioTimeMs: 1000, wallTimeMs: 1, backend: 'energy' }]
      }
    })
    onHypothesis.mockImplementation((cb: (h: { text: string }) => void) => {
      cb({ text: 'hello', kind: 'partial', audioTimeMs: 0, wallTimeMs: 0, backendId: 'x' })
      return () => undefined
    })
    window.api = {
      audio: { getStats, getVadSnapshot },
      transcription: { onHypothesis }
    } as unknown as typeof window.api
    useSettingsStore.setState({
      liveSuggestionDiagnosticsEnabled: false,
      audioCaptureEnabled: false
    })
    useAudioCaptureStore.setState({ levelRms: 0.12 })
    useLiveSuggestionStore.setState({
      diagnostics: {
        schemaVersion: 2,
        atMs: 0,
        lastTrigger: null,
        triggers: [],
        lastSearchMs: null,
        lastCandidateCount: 0,
        tracker: { cards: [], trackerByRef: {} },
        retrievalPartialSemantic: false,
        semanticOutcome: null,
        audio: null,
        vad: null,
        transcription: null,
        lastFusion: null,
        lastCandidates: []
      }
    })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('does not poll when diagnostics are disabled', async () => {
    renderHook(() => useLiveDiagnosticsFeed(emptyStabilizedSnapshot()))
    await act(async () => {
      jest.advanceTimersByTime(1000)
    })
    expect(getStats).not.toHaveBeenCalled()
    expect(onHypothesis).not.toHaveBeenCalled()
  })

  it('polls audio and VAD and subscribes to hypotheses when enabled', async () => {
    renderHook(() => useLiveDiagnosticsFeed(emptyStabilizedSnapshot()))
    await act(async () => {
      useSettingsStore.setState({
        liveSuggestionDiagnosticsEnabled: true,
        audioCaptureEnabled: true
      })
    })
    await waitFor(() => expect(getStats).toHaveBeenCalled())
    expect(getVadSnapshot).toHaveBeenCalled()
    expect(onHypothesis).toHaveBeenCalled()
    await waitFor(() =>
      expect(useLiveSuggestionStore.getState().diagnostics.audio?.droppedFrames).toBe(2)
    )
    expect(useLiveSuggestionStore.getState().diagnostics.vad?.inSpeech).toBe(true)
    expect(useLiveSuggestionStore.getState().diagnostics.transcription?.lastHypothesis?.text).toBe(
      'hello'
    )
  })
})
