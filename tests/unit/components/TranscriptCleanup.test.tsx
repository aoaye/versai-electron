/** @jest-environment jsdom */
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { SyncedTranscriptPane } from '../../../src/renderer/src/components/archive/SyncedTranscriptPane'
import { buildSpeakerDisplay } from '../../../src/renderer/src/components/serviceReview/speakerDisplay'
import type { TranscriptSegment } from '../../../src/shared/serviceTranscript'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CleanupControl } from '../../../src/renderer/src/components/archive/TranscriptCleanup'
const source = { serviceRunId: 'run', id: 's' }
const modelId = 'spokenly-cleanup-1'
function setup(installed: boolean): {
  installModel: jest.Mock
  cleanUp: jest.Mock
  cancelCleanup: jest.Mock
} {
  const installModel = jest.fn().mockResolvedValue({ success: true })
  const cleanUp = jest.fn()
  const cancelCleanup = jest.fn().mockResolvedValue({ success: true })
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      structuredGeneration: {
        listModels: async () => ({ data: { models: [{ modelId, installed }] } }),
        installModel
      },
      serviceTranscript: { cleanUp, cancelCleanup }
    }
  })
  return { installModel, cleanUp, cancelCleanup }
}
it('downloads only on consent, and cleanup requires a second action', async () => {
  const { installModel, cleanUp } = setup(false)
  const refresh = jest.fn()
  render(<CleanupControl source={source} refresh={refresh} />)
  const download = await screen.findByText(/Download cleanup model.*610 MiB/)
  expect(installModel).not.toHaveBeenCalled()
  fireEvent.click(download)
  const action = await screen.findByText('Clean up transcript')
  expect(installModel).toHaveBeenCalledWith(modelId)
  expect(cleanUp).not.toHaveBeenCalled()
  cleanUp.mockResolvedValueOnce({ success: true, data: { changed: 1, rejected: 1, chunks: 2 } })
  fireEvent.click(action)
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
  expect(cleanUp).toHaveBeenCalledWith('run', 's')
  expect(screen.getByText(/Kept the original wording/)).toBeVisible()
})
it('can repair a corrupt install and cancels work when leaving review', async () => {
  const { cleanUp, cancelCleanup } = setup(true)
  cleanUp.mockResolvedValueOnce({
    success: false,
    error: { message: 'Install or repair the transcript cleanup model first.' }
  })
  const view = render(<CleanupControl source={source} />)
  fireEvent.click(await screen.findByText('Clean up transcript'))
  fireEvent.click(await screen.findByText('Repair cleanup model'))
  cleanUp.mockReturnValueOnce(new Promise(() => {}))
  fireEvent.click(await screen.findByText('Clean up transcript'))
  expect(await screen.findByText('Cancel cleanup')).toBeVisible()
  view.unmount()
  expect(cancelCleanup).toHaveBeenCalledWith('s')
})

it('prevents a pending cleanup from becoming the source of a block edit or word fix', async () => {
  const { cleanUp } = setup(true)
  let finish!: (value: unknown) => void
  cleanUp.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    })
  )
  const save = jest.fn()
  const refresh = jest.fn()
  const pane = (cleanedText: string | null): React.ReactElement => (
    <ToastProvider>
      <SyncedTranscriptPane
        cleanupSource={source}
        refreshTranscript={refresh}
        segments={[
          { id: 'one', text: 'hello everyone', sessionId: 's', cleanedText } as TranscriptSegment
        ]}
        hasAudio={false}
        activeTimeSec={0}
        highlightedIds={[]}
        speakers={buildSpeakerDisplay(null)}
        transcribing={false}
        onTranscribeRecording={jest.fn()}
        onCancelTranscribe={jest.fn()}
        onSeekSegment={jest.fn()}
        onToggleHighlight={jest.fn()}
        onUpdateSegmentText={save}
        onReplaceWordInService={jest.fn()}
        onRememberHotword={jest.fn()}
        onMergeClusters={jest.fn()}
        onSplitSpeakerFromTurn={jest.fn()}
      />
    </ToastProvider>
  )
  const view = render(pane(null))
  fireEvent.click(await screen.findByText('Clean up transcript'))
  expect(screen.getByLabelText('Edit block')).toBeDisabled()
  const selection = jest
    .spyOn(window, 'getSelection')
    .mockReturnValue({ toString: () => 'everyone' } as Selection)
  fireEvent.doubleClick(screen.getByText('hello everyone'))
  selection.mockRestore()
  expect(screen.queryByText('Save fix')).toBeNull()
  finish({ success: true, data: { changed: 1, chunks: 1, rejected: 0 } })
  await waitFor(() => expect(refresh).toHaveBeenCalled())
  view.rerender(pane('Hello, everyone.'))
  expect(screen.getByText('Hello, everyone.')).toBeVisible()
  expect(screen.queryByLabelText('Edit block')).toBeNull()
  fireEvent.click(screen.getByText('Original'))
  fireEvent.click(screen.getByLabelText('Edit block'))
  expect(screen.getByDisplayValue('hello everyone')).toBeVisible()
  expect(screen.getByText('Cleaned')).toBeDisabled()
  expect(save).not.toHaveBeenCalled()
})
