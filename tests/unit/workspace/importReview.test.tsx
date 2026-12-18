import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSongImport } from '../../../src/renderer/src/hooks/useSongImport'
import { SongImportReviewDialog } from '../../../src/renderer/src/components/workspace/dialogs/SongImportReviewDialog'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { useSongStore } from '../../../src/renderer/src/stores/songStore'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'
import { importDocumentToAgenda } from '../../../src/renderer/src/agenda/importDocumentToAgenda'

const save = jest.fn()
const preview = jest.fn()
const selectFiles = jest.fn()
const readFile = jest.fn()
const unsubscribe = jest.fn()
const toasts = { toast: jest.fn(() => 'progress'), updateToast: jest.fn() }
const refresh = jest.fn()

function Importer() {
  const { startImport, reviewProps } = useSongImport(preview)
  return (
    <>
      <button onClick={startImport}>Choose</button>
      <SongImportReviewDialog {...reviewProps} />
    </>
  )
}
beforeEach(() => {
  jest.clearAllMocks()
  useSongStore.setState({ fetchSongs: refresh })
  useMediaStore.setState({
    activeCategory: 'images',
    currentFolderId: 'garden',
    fetchCategoryContents: refresh
  })
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      fs: { selectFiles, readFile },
      songs: {
        saveContentVersion: save,
        getById: jest.fn().mockResolvedValue({ data: { title: 'Morning' } }),
        rebuildFts: jest.fn().mockResolvedValue({ success: true })
      },
      media: {
        onImportProgress: () => unsubscribe,
        importFromPaths: jest.fn().mockResolvedValue({ success: true, data: [{}] })
      },
      slides: {
        parseForAgenda: jest.fn().mockResolvedValue({
          success: true,
          data: { slides: [{ text: 'text' }], title: 'Plan', visualSource: 'text-only' }
        })
      }
    }
  })
  selectFiles.mockResolvedValue({ success: true, data: ['Songs.json', 'broken.json'] })
  readFile.mockImplementation(async (file: string) => ({
    success: true,
    data:
      file === 'broken.json'
        ? '{oops'
        : JSON.stringify([
            { title: 'Morning', lyrics: 'First light' },
            { title: 'Night', lyrics: 'Good night' }
          ])
  }))
  save.mockResolvedValue({ success: true })
})
function choose() {
  render(
    <ToastProvider>
      <Importer />
    </ToastProvider>
  )
  fireEvent.click(screen.getByText('Choose'))
}
it('reviews songbooks before writing and keeps malformed JSON out of the library', async () => {
  choose()
  await screen.findByText(/broken.json/)
  expect(screen.getByText('Morning')).toBeTruthy()
  expect(screen.getByText('Night')).toBeTruthy()
  fireEvent.click(screen.getByText('Cancel'))
  expect(save).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()
})
it('reports failed songs without retrying already saved songs', async () => {
  save
    .mockResolvedValueOnce({ success: true })
    .mockResolvedValueOnce({ success: false, error: { message: 'No space' } })
  choose()
  fireEvent.click(await screen.findByText('Import 2 songs'))
  await screen.findByText(/Night — No space/)
  expect(save).toHaveBeenCalledTimes(2)
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(preview).not.toHaveBeenCalled()
})
it('saves and previews a simple text song without a confirmation step', async () => {
  selectFiles.mockResolvedValue({ success: true, data: ['morning.txt'] })
  readFile.mockResolvedValue({ success: true, data: 'Title: Morning\n\nFirst light' })
  choose()
  await waitFor(() => expect(preview).toHaveBeenCalledWith({ title: 'Morning' }))
  expect(save).toHaveBeenCalledTimes(1)
})
it('counts skipped drops by returned files and releases the progress listener', async () => {
  await useMediaStore.getState().importFromPaths(['ok.png', 'bad.txt'], toasts)
  expect(window.api.media.importFromPaths).toHaveBeenCalledWith(
    ['ok.png', 'bad.txt'],
    'image',
    'garden'
  )
  expect(toasts.updateToast).toHaveBeenCalledWith(
    'progress',
    expect.objectContaining({ message: expect.stringContaining('Skipped 1'), type: 'warning' })
  )
  expect(unsubscribe).toHaveBeenCalledTimes(1)
})
it('allows text-only presentation fallback to be declined before Agenda changes', async () => {
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false)
  try {
    expect(await importDocumentToAgenda('Plan.pptx', toasts)).toEqual({ ok: false })
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('without their original visuals'))
  } finally {
    confirm.mockRestore()
  }
})
