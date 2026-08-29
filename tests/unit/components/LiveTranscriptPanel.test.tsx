/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { LiveTranscriptPanel } from '../../../src/renderer/src/components/workspace/LiveTranscriptPanel'
import { useLiveTranscription } from '../../../src/renderer/src/hooks/useLiveTranscription'
import { useAudioCaptureStore } from '../../../src/renderer/src/stores/audioCaptureStore'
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
    useAudioCaptureStore.setState({ transcriptionError: null })
  })

  it('renders committed and provisional text with distinct kind and aria labels', async () => {
    render(<LiveTranscriptPanel />)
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

  it('hides the body when collapsed and keeps the header', async () => {
    render(<LiveTranscriptPanel collapsed />)
    expect(screen.getByTestId('live-transcript-panel')).toBeInTheDocument()
    expect(screen.queryByTestId('live-transcript-body')).not.toBeInTheDocument()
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

  it('hides via settings and does not call transcription.stop while capture stays on', async () => {
    const updateSettings = jest
      .fn()
      .mockImplementation(async (patch: { liveTranscriptVisible?: boolean }) => {
        useSettingsStore.setState(patch)
      })
    useSettingsStore.setState({
      audioCaptureEnabled: true,
      liveTranscriptVisible: true,
      updateSettings
    })

    function Harness(): ReactElement {
      useLiveTranscription()
      const visible = useSettingsStore((state) => state.liveTranscriptVisible)
      return visible ? <LiveTranscriptPanel /> : <div data-testid="live-transcript-hidden" />
    }

    render(<Harness />)
    await waitFor(() => expect(start).toHaveBeenCalled())
    expect(stop).not.toHaveBeenCalled()

    fireEvent.click(await screen.findByTestId('live-transcript-hide'))
    await screen.findByTestId('live-transcript-hidden')
    expect(updateSettings).toHaveBeenCalledWith({ liveTranscriptVisible: false })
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

  it('shows idle copy for an empty snapshot', async () => {
    ;(window.api.transcription.getStabilized as jest.Mock).mockResolvedValue({
      success: true,
      data: emptyStabilizedSnapshot()
    })
    render(<LiveTranscriptPanel />)
    expect(await screen.findByText('Waiting for speech…')).toBeInTheDocument()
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
})
