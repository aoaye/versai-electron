/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { useTranscriptionContext } from '../../../src/renderer/src/hooks/useTranscriptionContext'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { emptyStabilizedSnapshot } from '../../../src/shared/transcriptStabilization'

describe('useTranscriptionContext', () => {
  const updateContext = jest.fn()
  let stabilizedListener:
    | ((snapshot: ReturnType<typeof emptyStabilizedSnapshot>) => void)
    | undefined

  beforeEach(() => {
    updateContext.mockReset()
    updateContext.mockResolvedValue({ success: true, data: {} })
    stabilizedListener = undefined
    window.api = {
      transcription: {
        updateContext,
        onStabilized: (
          callback: (snapshot: ReturnType<typeof emptyStabilizedSnapshot>) => void
        ) => {
          stabilizedListener = callback
          return () => undefined
        }
      }
    } as unknown as typeof window.api
    useSettingsStore.setState({ audioCaptureEnabled: true })
    useServiceFlowStore.setState({
      items: [
        { id: 'a', title: 'Opening', type: 'other' },
        {
          id: 'b',
          title: 'John 3',
          type: 'scripture',
          scriptureSelection: {
            translationId: 'KJV',
            segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }]
          }
        }
      ],
      activeId: 'b',
      liveId: ''
    })
  })

  it('pushes scripture mode, plan titles, and later recent tokens', async () => {
    renderHook(() => useTranscriptionContext())
    await waitFor(() => expect(updateContext).toHaveBeenCalled())
    expect(updateContext).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'scripture',
        session: ['Opening', 'John 3'],
        current: expect.arrayContaining(['John 3', 'John'])
      })
    )
    act(() => {
      stabilizedListener?.({
        ...emptyStabilizedSnapshot(),
        display: { committedText: 'blessed are the meek', provisionalTail: '' },
        revision: { previousCommitted: '', committedText: 'blessed are the meek' }
      })
    })
    await waitFor(() =>
      expect(updateContext).toHaveBeenCalledWith(
        expect.objectContaining({ recent: ['blessed', 'are', 'the', 'meek'] })
      )
    )
  })

  it('keeps live item mode when a different item is only previewed', async () => {
    useServiceFlowStore.setState({ activeId: 'a', liveId: 'b' })
    renderHook(() => useTranscriptionContext())
    await waitFor(() =>
      expect(updateContext).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'scripture',
          current: expect.arrayContaining(['John 3', 'John'])
        })
      )
    )
  })

  it('does not push recent tokens when the committed prefix has not changed', async () => {
    renderHook(() => useTranscriptionContext())
    await waitFor(() => expect(updateContext).toHaveBeenCalled())
    updateContext.mockClear()
    act(() => {
      stabilizedListener?.({
        ...emptyStabilizedSnapshot(),
        display: { committedText: 'hello', provisionalTail: 'there' },
        revision: null
      })
    })
    expect(updateContext).not.toHaveBeenCalled()
  })
})
