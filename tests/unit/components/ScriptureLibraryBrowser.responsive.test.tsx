import { act, fireEvent, render, screen } from '@testing-library/react'
import { ScriptureLibraryBrowser } from '../../../src/renderer/src/components/workspace/ScriptureLibraryBrowser'
import { useBibleStore, useScriptureStore } from '../../../src/renderer/src/stores'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { BOOK_RAIL_MIN_PX } from '../../../src/renderer/src/components/workspace/scripturePickerDensity'

jest.mock('../../../src/renderer/src/hooks/useElementWidth', () => ({
  useElementWidth: jest.fn(() => 240)
}))

import { useElementWidth } from '../../../src/renderer/src/hooks/useElementWidth'

const mockedUseElementWidth = useElementWidth as jest.MockedFunction<typeof useElementWidth>

describe('ScriptureLibraryBrowser responsive layout (UI-04)', () => {
  beforeEach(() => {
    ;(window as unknown as { api: unknown }).api = {
      bible: {
        getFavorites: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getRecents: jest.fn().mockResolvedValue({ success: true, data: [] })
      }
    }
    mockedUseElementWidth.mockReturnValue(240)
    useBibleStore.setState({
      installedBibles: [
        { id: 'KJV', name: 'King James Version', language: 'en' },
        { id: 'NIV', name: 'New International Version', language: 'en' }
      ] as never,
      activeTranslationId: 'KJV',
      fetchInstalled: jest.fn().mockResolvedValue(undefined)
    })
    useScriptureStore.setState({
      books: [
        {
          bookNumber: 1,
          bookName: 'Genesis',
          bookAbbreviation: 'Gen',
          chaptersCount: 50
        }
      ] as never,
      activeBook: {
        bookNumber: 1,
        bookName: 'Genesis',
        bookAbbreviation: 'Gen',
        chaptersCount: 50
      } as never,
      activeChapter: 1,
      verses: [{ verse: 1, text: 'In the beginning...' }] as never,
      favorites: [],
      recents: [],
      fetchBooks: jest.fn().mockResolvedValue(undefined),
      selectChapter: jest.fn().mockResolvedValue(undefined)
    })
  })

  it('resizes the Bible books rail via keyboard and switches to abbreviated labels while keeping full aria-label', () => {
    render(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )

    const rails = screen.getByTestId('scripture-lookup-rails')
    const booksRail = screen.getByTestId('scripture-lookup-books')
    const handle = screen.getByTestId('scripture-books-resize-handle')
    expect(booksRail).toHaveStyle({ width: '120px' })
    expect(rails).toHaveAttribute('data-book-columns', '2')
    expect(screen.getByRole('button', { name: 'Genesis' })).toHaveTextContent('Gen')

    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true })
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true })
    expect(parseInt(booksRail.style.width, 10)).toBeLessThanOrEqual(104)

    const genesisBtn = screen.getByRole('button', { name: 'Genesis' })
    expect(genesisBtn).toHaveTextContent('Gen')
    expect(genesisBtn).toHaveAttribute('title', 'Genesis')

    fireEvent.keyDown(handle, { key: 'Home' })
    expect(booksRail).toHaveStyle({ width: `${BOOK_RAIL_MIN_PX}px` })
    expect(rails).toHaveAttribute('data-book-columns', '1')
  })

  it('collapses to 1 Bible book column when container is ultra-narrow (UI-18)', () => {
    mockedUseElementWidth.mockReturnValue(150)
    render(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )

    expect(screen.getByTestId('scripture-lookup-rails')).toHaveAttribute('data-book-columns', '1')
  })

  it('supports pointer drag resizing and adapts chip columns across 1, 2, and 3 columns', () => {
    mockedUseElementWidth.mockReturnValue(210)
    const { rerender } = render(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )
    expect(screen.getByTestId('scripture-lookup-rails')).toHaveAttribute('data-chip-columns', '1')

    const handle = screen.getByTestId('scripture-books-resize-handle')
    act(() => {
      fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, clientX: 120 }))
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 80 }))
      window.dispatchEvent(new MouseEvent('pointerup'))
    })
    expect(screen.getByTestId('scripture-lookup-books')).toHaveStyle({ width: '80px' })

    mockedUseElementWidth.mockReturnValue(290)
    rerender(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )
    expect(screen.getByTestId('scripture-lookup-rails')).toHaveAttribute('data-chip-columns', '2')

    mockedUseElementWidth.mockReturnValue(420)
    rerender(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )
    expect(screen.getByTestId('scripture-lookup-rails')).toHaveAttribute('data-chip-columns', '3')
  })

  it('renders TranslationPicker in a single compact row with inline secondary selector', () => {
    render(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )

    expect(screen.getByTestId('translation-picker')).toBeInTheDocument()
    expect(screen.getByTestId('secondary-translation-select')).toBeInTheDocument()
    expect(screen.queryByText('King James Version')).not.toBeInTheDocument()
  })
})
