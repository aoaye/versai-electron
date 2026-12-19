import { act, renderHook, waitFor } from '@testing-library/react'
import { useScriptureBrowse } from '../../../src/renderer/src/hooks/useScriptureBrowse'
import { useScriptureStore } from '../../../src/renderer/src/stores/scriptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

const mockGetVersesByBook = jest.fn()

beforeAll(() => {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      bible: {
        getVersesByBook: mockGetVersesByBook
      }
    }
  })
})

describe('useScriptureBrowse', () => {
  beforeEach(() => {
    mockGetVersesByBook.mockReset()
    mockGetVersesByBook.mockResolvedValue({ success: true, data: [] })
    act(() => {
      useSettingsStore.setState({
        scriptureBrowseMode: 'chapter',
        scriptureViewerColumns: 2,
        primaryTranslationId: 'KJV'
      })
      useScriptureStore.setState({
        activeBook: { bookNumber: 19, bookName: 'Psalm', bookAbbreviation: 'Psa' },
        activeChapter: 23,
        bookVerses: [],
        bookVersesLoading: false
      })
    })
  })

  it('measures long verse rows without clipping and resets the cache on resize', () => {
    const { result, rerender } = renderHook((width: number) => useScriptureBrowse(width), {
      initialProps: 300
    })
    act(() => result.current.rowHeight.setRowHeight(3, 425))
    expect(result.current.rowHeight.getRowHeight(3)).toBe(425)
    rerender(640)
    expect(result.current.rowHeight.getRowHeight(3)).not.toBe(425)
  })

  it('does not query the whole book in chapter mode and keeps two columns', async () => {
    const { result } = renderHook(() => useScriptureBrowse())
    expect(result.current.isContinuous).toBe(false)
    expect(result.current.effectiveColumns).toBe(2)
    await act(async () => {
      await Promise.resolve()
    })
    expect(mockGetVersesByBook).not.toHaveBeenCalled()
  })

  it('loads the whole book and forces one column in continuous mode', async () => {
    mockGetVersesByBook.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'KJV-19-23-1',
          translationId: 'KJV',
          bookNumber: 19,
          bookName: 'Psalm',
          bookAbbreviation: 'Psa',
          chapter: 23,
          verse: 1,
          text: 'The Lord is my shepherd'
        }
      ]
    })
    act(() => {
      useSettingsStore.setState({ scriptureBrowseMode: 'continuous', scriptureViewerColumns: 2 })
    })
    const { result } = renderHook(() => useScriptureBrowse())
    expect(result.current.effectiveColumns).toBe(1)
    await waitFor(() => {
      expect(mockGetVersesByBook).toHaveBeenCalledWith('KJV', 19)
    })
    expect(result.current.isContinuous).toBe(true)
    expect(result.current.rows.some((row) => row.type === 'header')).toBe(true)
  })

  it('scrolls to the current chapter and ignores viewport sync until that lands', async () => {
    mockGetVersesByBook.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'KJV-19-1-1',
          translationId: 'KJV',
          bookNumber: 19,
          bookName: 'Psalm',
          bookAbbreviation: 'Psa',
          chapter: 1,
          verse: 1,
          text: 'Blessed is the man'
        },
        {
          id: 'KJV-19-23-1',
          translationId: 'KJV',
          bookNumber: 19,
          bookName: 'Psalm',
          bookAbbreviation: 'Psa',
          chapter: 23,
          verse: 1,
          text: 'The Lord is my shepherd'
        }
      ]
    })
    const scrollToRow = jest.fn()
    act(() => {
      useSettingsStore.setState({ scriptureBrowseMode: 'continuous', scriptureViewerColumns: 1 })
      useScriptureStore.setState({
        activeChapter: 23,
        pendingBrowseChapter: null
      })
    })
    const { result } = renderHook(() => useScriptureBrowse())
    act(() => {
      result.current.listRef.current = {
        scrollToRow,
        get element() {
          return null
        }
      }
    })
    await waitFor(() => {
      expect(result.current.rows.length).toBeGreaterThan(0)
    })
    expect(useScriptureStore.getState().pendingBrowseChapter).toBe(23)
    await waitFor(() => {
      expect(scrollToRow).toHaveBeenCalledWith({ index: 2, align: 'start', behavior: 'auto' })
    })

    act(() => {
      result.current.onRowsRendered({ startIndex: 0, stopIndex: 0 })
    })
    expect(useScriptureStore.getState().activeChapter).toBe(23)
    expect(useScriptureStore.getState().pendingBrowseChapter).toBe(23)

    act(() => {
      result.current.onRowsRendered({ startIndex: 2, stopIndex: 2 })
    })
    expect(useScriptureStore.getState().pendingBrowseChapter).toBeNull()
    expect(useScriptureStore.getState().activeChapter).toBe(23)

    act(() => {
      result.current.onRowsRendered({ startIndex: 0, stopIndex: 0 })
    })
    expect(useScriptureStore.getState().activeChapter).toBe(1)
  })
})
