/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { LiveTranscriptPanel } from '../../../src/renderer/src/components/workspace/LiveTranscriptPanel'
import { useLiveTranscription } from '../../../src/renderer/src/hooks/useLiveTranscription'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
import { useLiveSuggestionStore } from '../../../src/renderer/src/stores/liveSuggestionStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import {
  emptyStabilizedSnapshot,
  type StabilizedTranscriptSnapshot
} from '../../../src/shared/transcriptStabilization'

function snapshot(committedText: string, provisionalTail: string): StabilizedTranscriptSnapshot {
  return {
    display: { committedText, provisionalTail },
    retrieval: { committedText },
    revision: null,
    policyId: 'local-agreement-2'
  }
}

describe('LiveTranscriptPanel', () => {
  const stop = jest.fn()
  const start = jest.fn()
  let stabilizedListener: ((next: StabilizedTranscriptSnapshot) => void) | undefined
  const unsubscribe = jest.fn()

  beforeEach(() => {
    stop.mockReset()
    start.mockReset()
    unsubscribe.mockReset()
    stabilizedListener = undefined
    stop.mockResolvedValue({ success: true, data: { running: false } })
    start.mockResolvedValue({ success: true, data: { running: true } })
    window.api = {
      transcription: {
        start,
        stop,
        getStatus: jest.fn(),
        onHypothesis: jest.fn(() => () => undefined),
        getStabilized: jest.fn().mockResolvedValue({
          success: true,
          data: snapshot('Blessed are the poor in spirit.', 'for theirs is')
        }),
        onStabilized: jest.fn((callback: (next: StabilizedTranscriptSnapshot) => void) => {
          stabilizedListener = callback
          return unsubscribe
        })
      }
    } as unknown as typeof window.api
    useSettingsStore.setState({
      audioCaptureEnabled: false,
      liveTranscriptVisible: true,
      updateSettings: jest.fn().mockResolvedValue(undefined)
    })
    useAudioCaptureStore.setState({
      transcriptionError: null,
      transcriptionPhase: 'idle',
      isCapturing: false,
      error: null
    })
    useLiveSuggestionStore.setState({ cards: [], recentCards: [] })
  })

  it('renders committed and provisional text with distinct kind and aria labels', async () => {
    render(<LiveTranscriptPanel />)
    expect(window.api.transcription.onStabilized).toHaveBeenCalledTimes(1)
    const committed = await screen.findByTestId('live-transcript-committed')
    const provisional = await screen.findByTestId('live-transcript-provisional')
    expect(committed).toHaveAttribute('data-kind', 'committed')
    expect(committed).toHaveAttribute('aria-label', 'Committed transcript')
    expect(provisional).toHaveAttribute('data-kind', 'provisional')
    expect(provisional).toHaveAttribute('aria-label', 'Provisional transcript')
    expect(provisional).toHaveClass('italic')
    expect(committed).not.toHaveClass('italic')
    expect(committed).toHaveTextContent('Blessed are the poor in spirit.')
    expect(provisional).toHaveTextContent('for theirs is')
  })

  it('requests a slim dock only while suggestions are separate', async () => {
    const host = document.createElement('div')
    host.id = 'transcript-actions'
    const sizes: boolean[] = []
    host.addEventListener('transcript-height', (event) =>
      sizes.push((event as CustomEvent<boolean>).detail)
    )
    document.body.append(host)
    try {
      const { rerender, unmount } = render(<LiveTranscriptPanel />)
      await screen.findByTestId('live-transcript-committed')
      rerender(<LiveTranscriptPanel separateSuggestions />)
      expect(sizes).toEqual([true])
      rerender(<LiveTranscriptPanel />)
      expect(sizes).toEqual([true, false])
      unmount()
    } finally {
      host.remove()
    }
  })

  it('hides the body when collapsed', async () => {
    render(<LiveTranscriptPanel collapsed />)
    expect(screen.getByTestId('live-transcript-panel')).toBeInTheDocument()
    expect(screen.queryByTestId('live-transcript-body')).not.toBeInTheDocument()
  })

  it('does not offer a hide control; collapse is the operator surface', async () => {
    render(<LiveTranscriptPanel />)
    expect(screen.queryByTestId('live-transcript-hide')).not.toBeInTheDocument()
  })

  it('does not host inline live diagnostics even when diagnostics are enabled (AI-17)', async () => {
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      liveSuggestionDiagnosticsEnabled: true,
      liveTranscriptVisible: true
    })
    render(<LiveTranscriptPanel />)
    await screen.findByTestId('live-transcript-committed')
    expect(screen.queryByTestId('live-diagnostics-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('live-transcript-hide')).not.toBeInTheDocument()
  })

  it('wraps long lines instead of overflowing horizontally', async () => {
    ;(window.api.transcription.getStabilized as jest.Mock).mockResolvedValue({
      success: true,
      data: snapshot('word '.repeat(80), 'tail')
    })
    render(<LiveTranscriptPanel />)
    const body = await screen.findByTestId('live-transcript-body')
    expect(body.className).toMatch(/overflow-x-hidden/)
    expect(body.className).toMatch(/break-words/)
  })

  it('unsubscribes on unmount without stopping transcription', async () => {
    const { unmount } = render(<LiveTranscriptPanel />)
    await screen.findByTestId('live-transcript-committed')
    unmount()
    expect(unsubscribe).toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
  })

  it('does not stop transcription when settings hide the panel while capture stays on', async () => {
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      liveTranscriptVisible: true
    })

    function Harness(): ReactElement {
      useLiveTranscription()
      const visible = useSettingsStore((state) => state.liveTranscriptVisible)
      return visible ? <LiveTranscriptPanel /> : <div data-testid="live-transcript-hidden" />
    }

    render(<Harness />)
    await waitFor(() => expect(start).toHaveBeenCalled())
    expect(stop).not.toHaveBeenCalled()

    act(() => {
      useSettingsStore.setState({ liveTranscriptVisible: false })
    })
    await screen.findByTestId('live-transcript-hidden')
    expect(stop).not.toHaveBeenCalled()
  })

  it('does not let a late getStabilized overwrite a live event', async () => {
    let resolveGet:
      | ((value: { success: true; data: StabilizedTranscriptSnapshot }) => void)
      | undefined
    ;(window.api.transcription.getStabilized as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveGet = resolve
      })
    )
    render(<LiveTranscriptPanel />)
    await waitFor(() => expect(stabilizedListener).toBeDefined())
    act(() => {
      stabilizedListener?.(snapshot('Live first.', 'tail'))
    })
    expect(screen.getByTestId('live-transcript-committed')).toHaveTextContent('Live first.')
    await act(async () => {
      resolveGet?.({ success: true, data: snapshot('Stale seed.', '') })
    })
    expect(screen.getByTestId('live-transcript-committed')).toHaveTextContent('Live first.')
  })

  it('applies later stabilized events', async () => {
    render(<LiveTranscriptPanel />)
    await screen.findByTestId('live-transcript-committed')
    act(() => {
      stabilizedListener?.(snapshot('Committed now.', 'maybe'))
    })
    expect(screen.getByTestId('live-transcript-committed')).toHaveTextContent('Committed now.')
    expect(screen.getByTestId('live-transcript-provisional')).toHaveTextContent('maybe')
  })

  it('controls the shared input and distinguishes disabled, connecting and capturing', async () => {
    ;(window.api.transcription.getStabilized as jest.Mock).mockResolvedValue({
      success: true,
      data: emptyStabilizedSnapshot()
    })
    render(<LiveTranscriptPanel />)
    fireEvent.click(await screen.findByRole('button', { name: 'Start transcription' }))
    expect(useSettingsStore.getState().updateSettings).toHaveBeenCalledWith({
      audioCaptureEnabled: true
    })
    act(() => useSettingsStore.setState({ audioCaptureEnabled: true }))
    expect(await screen.findByText('Connecting to the microphone…')).toBeInTheDocument()
    act(() => useAudioCaptureStore.setState({ isCapturing: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop transcription' }))
    expect(useSettingsStore.getState().updateSettings).toHaveBeenCalledWith({
      audioCaptureEnabled: false
    })
    expect(await screen.findByText('Waiting for speech…')).toBeInTheDocument()
  })

  it('keeps committed words visible and hides the provisional tail during a failure', async () => {
    render(<LiveTranscriptPanel />)
    await screen.findByTestId('live-transcript-committed')
    act(() => useAudioCaptureStore.setState({ transcriptionError: 'Recognition stopped' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Recognition stopped')
    expect(screen.getByTestId('live-transcript-committed')).toHaveTextContent('Blessed')
    expect(screen.queryByTestId('live-transcript-provisional')).not.toBeInTheDocument()
  })

  it('shows the transcription runtime error instead of idle copy', async () => {
    ;(window.api.transcription.getStabilized as jest.Mock).mockResolvedValue({
      success: true,
      data: emptyStabilizedSnapshot()
    })
    useAudioCaptureStore.setState({
      transcriptionError: 'Could not dynamically require onnxruntime_binding.node'
    })
    render(<LiveTranscriptPanel />)
    expect(await screen.findByTestId('live-transcript-error')).toHaveTextContent(
      'onnxruntime_binding.node'
    )
    expect(screen.queryByText('Waiting for speech…')).toBeNull()
  })

  it('caps committed transcript to two lines and renders clickable suggestion cards inline', async () => {
    const tenSentences = Array.from({ length: 10 }, (_, i) => `Sentence number ${i + 1}.`).join(' ')
    ;(window.api.transcription.getStabilized as jest.Mock).mockResolvedValue({
      success: true,
      data: snapshot(tenSentences, '')
    })
    useLiveSuggestionStore.setState({
      cards: [
        {
          canonicalVerseId: 'GEN.3.2',
          referenceLabel: 'Genesis 3:2',
          snippet: 'The woman said to the serpent...',
          score: 0.92,
          dwellRemainingMs: 0,
          hydrated: {
            canonicalVerseId: 'GEN.3.2',
            bookId: 'GEN',
            bookName: 'Genesis',
            bookNumber: 1,
            chapter: 3,
            verseStart: 2,
            verseEnd: 2,
            text: 'The woman said to the serpent...',
            translationId: 'web'
          } as never
        }
      ],
      recentCards: []
    })

    const onAcceptSuggestion = jest.fn()
    render(<LiveTranscriptPanel onAcceptSuggestion={onAcceptSuggestion} />)

    const committed = await screen.findByTestId('live-transcript-committed')
    const paragraphs = committed.querySelectorAll('p')
    expect(paragraphs).toHaveLength(2)

    const card = screen.getByTestId('suggestion-card-GEN.3.2')
    expect(card).toBeInTheDocument()
    card.click()
    expect(onAcceptSuggestion).toHaveBeenCalledTimes(1)
  })

  it('shows honest loading copy while speech model initializes and transitions to Waiting for speech once running (VRS-360)', async () => {
    ;(window.api.transcription.getStabilized as jest.Mock).mockResolvedValue({
      success: true,
      data: emptyStabilizedSnapshot()
    })
    useSettingsStore.setState({ audioCaptureEnabled: true })
    useAudioCaptureStore.setState({ isCapturing: true, transcriptionPhase: 'loading' })

    render(<LiveTranscriptPanel />)

    expect(await screen.findByTestId('live-transcript-loading')).toHaveTextContent(
      'Getting ready (loading speech model)…'
    )
    expect(screen.getByRole('status')).toHaveTextContent('Loading model…')
    expect(screen.queryByText('Waiting for speech…')).toBeNull()

    act(() => useAudioCaptureStore.setState({ transcriptionPhase: 'running' }))
    expect(await screen.findByText('Waiting for speech…')).toBeInTheDocument()
    expect(screen.queryByTestId('live-transcript-loading')).toBeNull()
  })
})
