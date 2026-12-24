/** @jest-environment jsdom */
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
