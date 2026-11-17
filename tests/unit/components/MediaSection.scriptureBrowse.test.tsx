import { act } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { MediaSection } from '../../../src/renderer/src/components/settings/sections/MediaSection'
import { useScriptureStore } from '../../../src/renderer/src/stores/scriptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

beforeAll(() => {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      settings: {
        update: jest.fn().mockResolvedValue({ success: true })
      },
      dialog: {
        showOpenDialog: jest.fn()
      }
    }
  })
})

describe('MediaSection scripture browse controls', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('disables the viewer column control while whole-book scrolling is on', () => {
    act(() => {
      useSettingsStore.setState({
        scriptureBrowseMode: 'continuous',
        scriptureViewerColumns: 2
      })
    })
    render(
      <ToastProvider>
        <MediaSection matchingIds={null} />
      </ToastProvider>
    )
    expect(screen.getByTestId('scripture-viewer-columns-1')).toBeDisabled()
    expect(screen.getByTestId('scripture-viewer-columns-2')).toBeDisabled()
  })

  it('enables the viewer column control in chapter mode', () => {
    act(() => {
      useSettingsStore.setState({
        scriptureBrowseMode: 'chapter',
        scriptureViewerColumns: 1
      })
    })
    render(
      <ToastProvider>
        <MediaSection matchingIds={null} />
      </ToastProvider>
    )
    expect(screen.getByTestId('scripture-viewer-columns-1')).toBeEnabled()
    expect(screen.getByTestId('scripture-viewer-columns-2')).toBeEnabled()
  })

  it('clears cached book verses when switching back to one-chapter mode', async () => {
    act(() => {
      useSettingsStore.setState({ scriptureBrowseMode: 'continuous' })
      useScriptureStore.setState({
        bookVerses: [
          {
            id: 'KJV-11-11-28',
            translationId: 'KJV',
            bookNumber: 11,
            bookName: '1 Kings',
            bookAbbreviation: '1Ki',
            chapter: 11,
            verse: 28,
            text: '11:28'
          }
        ],
        bookVersesLoading: false,
        pendingBrowseChapter: 11
      })
    })
    render(
      <ToastProvider>
        <MediaSection matchingIds={null} />
      </ToastProvider>
    )
    await act(async () => {
      fireEvent.click(screen.getByTestId('scripture-browse-mode-chapter'))
    })
    expect(useScriptureStore.getState().bookVerses).toEqual([])
    expect(useScriptureStore.getState().pendingBrowseChapter).toBeNull()
  })

  it('keeps JSON format schema collapsed by default and toggles on click', async () => {
    render(
      <ToastProvider>
        <MediaSection matchingIds={null} />
      </ToastProvider>
    )
    expect(screen.queryByText('JSON Format Schema:')).not.toBeInTheDocument()
    const toggle = screen.getByTestId('toggle-json-format')
    expect(toggle).toHaveTextContent('View JSON format')
    await act(async () => {
      fireEvent.click(toggle)
    })
    expect(screen.getByText('JSON Format Schema:')).toBeInTheDocument()
    expect(toggle).toHaveTextContent('Hide JSON format')
  })
})
