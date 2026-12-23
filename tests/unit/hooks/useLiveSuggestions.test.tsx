import { act, renderHook } from '@testing-library/react'
import { useLiveSuggestions } from '../../../src/renderer/src/hooks/useLiveSuggestions'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import {
  emptyStabilizedSnapshot,
  type StabilizedTranscriptSnapshot
} from '../../../src/shared/transcriptStabilization'

it.each(['disconnect', 'pause', 'unmount', 'error', 'idle', 'loading'])(
  'drops the pending chapter on %s and does not replay the stopped snapshot',
  async (reason) => {
    jest.useFakeTimers()
    const original = window.api
    let emit!: (snapshot: StabilizedTranscriptSnapshot) => void
    const search = jest.fn().mockResolvedValue({
      success: true,
      data: {
        candidates: [{ canonicalVerseId: 'PSA.23.1', sources: ['reference'], score: 0.08 }],
        partial: { semantic: false, semanticOutcome: 'reference_resolved' },
        chapterFallbackIds: ['PSA.23.1']
      }
    })
    const hydrateCanonicalRefs = jest.fn()
    window.api = {
      transcription: {
        getStabilized: async () => ({ success: false }),
        onStabilized: (listener: typeof emit) => {
          emit = listener
          return () => undefined
        }
      },
      retrieval: { search },
      bible: { hydrateCanonicalRefs }
    } as unknown as typeof window.api
    useAudioCaptureStore.setState({ isCapturing: true, transcriptionPhase: 'running' })
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      automationLevel: 'suggestions_only',
      primaryTranslationId: 'KJV'
    })
    const hook = renderHook(() => useLiveSuggestions())
    try {
      await act(async () =>
        emit({
          ...emptyStabilizedSnapshot(),
          display: { committedText: 'Psalm 23', provisionalTail: '' },
          retrieval: { committedText: 'Psalm 23' },
          revision: { previousCommitted: '', committedText: 'Psalm 23' }
        })
      )
      expect(search).toHaveBeenCalledTimes(1)
      await act(async () => {
        if (reason === 'disconnect') useAudioCaptureStore.setState({ isCapturing: false })
        if (reason === 'pause') useSettingsStore.setState({ audioCaptureEnabled: false })
        if (reason === 'error' || reason === 'idle' || reason === 'loading')
          useAudioCaptureStore.setState({ transcriptionPhase: reason })
        if (reason === 'unmount') hook.unmount()
      })
      await act(async () => {
        useAudioCaptureStore.setState({ isCapturing: true, transcriptionPhase: 'running' })
        useSettingsStore.setState({ audioCaptureEnabled: true })
      })
      await act(async () => jest.advanceTimersByTimeAsync(4000))
      expect(search).toHaveBeenCalledTimes(1)
      expect(hydrateCanonicalRefs).not.toHaveBeenCalled()
      expect(useLiveSuggestionStore.getState().cards).toEqual([])
    } finally {
      hook.unmount()
      window.api = original
      jest.useRealTimers()
    }
  }
)
