import React, { act } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { KeyboardScopeProvider } from '../../../src/renderer/src/keyboard/KeyboardScopeProvider'
import { useVerseSelection } from '../../../src/renderer/src/hooks/useVerseSelection'
import { useGlobalKeyboardShortcuts } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useScriptureStore } from '../../../src/renderer/src/stores/scriptureStore'
import type { GlobalKeyboardShortcutDeps } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import type { ProjectSlide } from '../../../src/shared/types'

const slides: ProjectSlide[] = [
  { id: 'slide-1', text: 'One' },
  { id: 'slide-2', text: 'Two' }
]

function DualVerseGridHarness(): React.ReactElement {
  const picker = useVerseSelection()
  const viewer = useVerseSelection({ columnCount: 1 })
  const deps: GlobalKeyboardShortcutDeps = {
    undo: jest.fn(),
    redo: jest.fn(),
    nextSlide: () => usePresentationStore.getState().nextSlide(),
    prevSlide: () => usePresentationStore.getState().prevSlide(),
    isBlackout: false,
    isLogoOnly: false,
    isClear: false,
    setBlackout: jest.fn(),
    setLogoOnly: jest.fn(),
    setClear: jest.fn(),
    setOutputMode: jest.fn(),
    shortcuts: undefined,
    isSearchFocused: false,
    searchQuery: '',
    searchInputRef: { current: null },
    setIsSearchFocused: jest.fn(),
    setSearchQuery: jest.fn(),
    setHasUnsavedChanges: jest.fn(),
    toast: jest.fn(),
    handleSavePlan: jest.fn(),
    presentPreview: jest.fn(),
    nextPreviewSlide: () => usePresentationStore.getState().nextPreviewSlide(),
    prevPreviewSlide: () => usePresentationStore.getState().prevPreviewSlide(),
    slides,
    setActiveSlideId: (id) => usePresentationStore.getState().setActiveSlideId(id)
  }
  useGlobalKeyboardShortcuts(deps)
  return (
    <>
      <div {...picker.verseGridScope} data-testid="picker-grid">
        picker
      </div>
      <div {...viewer.verseGridScope} data-testid="viewer-grid">
        viewer
      </div>
    </>
  )
}

function VerseGridHarness({
  onEnterPreview,
  columnCount,
  browseSequence,
  onFocusMoved
}: {
  onEnterPreview?: () => void
  columnCount?: 1 | 2
  browseSequence?: Array<{ chapter: number; verse: number }>
  onFocusMoved?: (chapter: number, verse: number) => void
}): React.ReactElement {
  const selection = useVerseSelection({
    onEnterPreview,
    columnCount,
    browseSequence,
    onFocusMoved
  })
  const deps: GlobalKeyboardShortcutDeps = {
    undo: jest.fn(),
    redo: jest.fn(),
    nextSlide: () => usePresentationStore.getState().nextSlide(),
    prevSlide: () => usePresentationStore.getState().prevSlide(),
    isBlackout: false,
    isLogoOnly: false,
    isClear: false,
    setBlackout: jest.fn(),
    setLogoOnly: jest.fn(),
    setClear: jest.fn(),
    setOutputMode: jest.fn(),
    shortcuts: undefined,
    isSearchFocused: false,
    searchQuery: '',
    searchInputRef: { current: null },
    setIsSearchFocused: jest.fn(),
    setSearchQuery: jest.fn(),
    setHasUnsavedChanges: jest.fn(),
    toast: jest.fn(),
    handleSavePlan: jest.fn(),
    presentPreview: jest.fn(),
    nextPreviewSlide: () => usePresentationStore.getState().nextPreviewSlide(),
    prevPreviewSlide: () => usePresentationStore.getState().prevPreviewSlide(),
    slides,
    setActiveSlideId: (id) => usePresentationStore.getState().setActiveSlideId(id)
  }
  useGlobalKeyboardShortcuts(deps)
  return (
    <div {...selection.verseGridScope} data-testid="verse-grid">
      grid
    </div>
  )
}

describe('verse-grid keyboard scope', () => {
  beforeEach(() => {
    act(() => {
      useOutputStore.setState({
        outputMode: 'live',
        liveOutputText: 'One',
        isBlackout: false,
        isLogoOnly: false,
        isClear: false
      })
      usePresentationStore.setState({
        transientPreviewSlides: slides,
        activeSlideId: 'slide-1',
        liveSlides: slides,
        liveSlideId: 'slide-1',
        autoAdvanceTimeoutId: null
      })
      useScriptureStore.setState({
        activeBook: { bookNumber: 43, bookName: 'John', bookAbbreviation: 'Jhn' },
        activeChapter: 3,
        versesCount: 36,
        selection: { translationId: 'KJV', segments: [] },
        selectionAnchor: null,
        selectionFocus: { bookNumber: 43, chapter: 3, verse: 16 }
      })
    })
  })

  it('leaves liveSlideId unchanged when arrows fire inside the verse grid', () => {
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness />
      </KeyboardScopeProvider>
    )

    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    fireEvent.keyDown(window, { key: 'ArrowLeft', bubbles: true })

    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-1')
  })

  it('Escape clears the composed selection', () => {
    act(() => {
      useScriptureStore.getState().applyVersePointer(43, 'John', 3, 16, {
        shift: false,
        ctrl: false
      })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'Escape', bubbles: true })
    expect(useScriptureStore.getState().selection.segments).toEqual([])
  })

  it('Enter previews the composed selection', () => {
    const onEnterPreview = jest.fn()
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness onEnterPreview={onEnterPreview} />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'Enter', bubbles: true })
    expect(onEnterPreview).toHaveBeenCalledTimes(1)
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')
  })

  it('plain Arrow from an empty grid selects the focused verse', () => {
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 17, end: 17 }
    ])
    expect(useScriptureStore.getState().selectionFocus?.verse).toBe(17)
  })

  it('Ctrl+Arrow moves focus without changing the selection', () => {
    act(() => {
      useScriptureStore.getState().applyVersePointer(43, 'John', 3, 16, {
        shift: false,
        ctrl: false
      })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', ctrlKey: true, bubbles: true })
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }
    ])
    expect(useScriptureStore.getState().selectionFocus?.verse).toBe(17)
  })

  it('plain arrows move focus without wiping a composed selection', () => {
    act(() => {
      useScriptureStore.getState().applyVersePointer(43, 'John', 3, 16, {
        shift: false,
        ctrl: false
      })
      useScriptureStore.getState().applyVersePointer(43, 'John', 3, 18, {
        shift: true,
        ctrl: false
      })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 18 }
    ])
    expect(useScriptureStore.getState().selectionFocus?.verse).toBe(19)
  })

  it('does not move on ArrowRight in a one-column viewer', () => {
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness columnCount={1} />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(useScriptureStore.getState().selectionFocus?.verse).toBe(16)
    expect(useScriptureStore.getState().selection.segments).toEqual([])
  })

  it('jumps one column across on ArrowRight in a two-column viewer', () => {
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness columnCount={2} />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(useScriptureStore.getState().selectionFocus?.verse).toBe(34)
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 34, end: 34 }
    ])
  })

  it('visits every verse once with ArrowDown in two-column mode', () => {
    act(() => {
      useScriptureStore.setState({
        versesCount: 5,
        selectionFocus: { bookNumber: 43, chapter: 3, verse: 1 }
      })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness columnCount={2} />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    const visited = [1]
    for (let i = 0; i < 4; i++) {
      fireEvent.keyDown(window, { key: 'ArrowDown', bubbles: true })
      visited.push(useScriptureStore.getState().selectionFocus?.verse ?? -1)
    }
    expect(visited).toEqual([1, 2, 3, 4, 5])
  })

  it('consumes arrows on an empty verse grid without advancing live slides', () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: null,
        activeChapter: null,
        versesCount: 0,
        selectionFocus: null
      })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    fireEvent.keyDown(window, { key: 'ArrowDown', bubbles: true })
    expect(usePresentationStore.getState().liveSlideId).toBe('slide-1')
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-1')
  })

  it('does not invent a mid-chapter origin for two-column Left/Right without focus', () => {
    act(() => {
      useScriptureStore.setState({ selectionFocus: null })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness columnCount={2} />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(useScriptureStore.getState().selectionFocus).toBeNull()
    expect(useScriptureStore.getState().selection.segments).toEqual([])
  })

  it('keeps picker sequence arrows when a one-column viewer is also mounted', () => {
    render(
      <KeyboardScopeProvider>
        <DualVerseGridHarness />
      </KeyboardScopeProvider>
    )
    const picker = screen.getByTestId('picker-grid')
    picker.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(useScriptureStore.getState().selectionFocus?.verse).toBe(17)
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 17, end: 17 }
    ])

    act(() => {
      useScriptureStore.setState({
        selection: { translationId: 'KJV', segments: [] },
        selectionAnchor: null,
        selectionFocus: { bookNumber: 43, chapter: 3, verse: 16 }
      })
    })
    const viewer = screen.getByTestId('viewer-grid')
    viewer.focus()
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    expect(useScriptureStore.getState().selectionFocus?.verse).toBe(16)
    expect(useScriptureStore.getState().selection.segments).toEqual([])
  })

  it('ArrowDown across a chapter boundary scrolls the next verse into view', () => {
    const onFocusMoved = jest.fn()
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 30,
        bookVerses: [
          {
            id: 'KJV-11-11-30',
            translationId: 'KJV',
            bookNumber: 11,
            bookName: '1 Kings',
            bookAbbreviation: '1Ki',
            chapter: 11,
            verse: 30,
            text: '11:30'
          },
          {
            id: 'KJV-11-12-1',
            translationId: 'KJV',
            bookNumber: 11,
            bookName: '1 Kings',
            bookAbbreviation: '1Ki',
            chapter: 12,
            verse: 1,
            text: '12:1'
          }
        ],
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 30, end: 30 }]
        },
        selectionAnchor: { bookNumber: 11, chapter: 11, verse: 30 },
        selectionFocus: { bookNumber: 11, chapter: 11, verse: 30 }
      })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness
          columnCount={1}
          browseSequence={[
            { chapter: 11, verse: 28 },
            { chapter: 11, verse: 29 },
            { chapter: 11, verse: 30 },
            { chapter: 12, verse: 1 },
            { chapter: 12, verse: 2 }
          ]}
          onFocusMoved={onFocusMoved}
        />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowDown', bubbles: true })
    expect(useScriptureStore.getState().selectionFocus).toEqual({
      bookNumber: 11,
      chapter: 12,
      verse: 1
    })
    expect(onFocusMoved).toHaveBeenCalledWith(12, 1)
  })

  it('ArrowDown without focus starts at the active chapter, not the book start', () => {
    const onFocusMoved = jest.fn()
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 19, bookName: 'Psalm', bookAbbreviation: 'Psa' },
        activeChapter: 23,
        versesCount: 6,
        selection: { translationId: 'KJV', segments: [] },
        selectionAnchor: null,
        selectionFocus: null
      })
    })
    render(
      <KeyboardScopeProvider>
        <VerseGridHarness
          columnCount={1}
          browseSequence={[
            { chapter: 1, verse: 1 },
            { chapter: 23, verse: 1 },
            { chapter: 23, verse: 2 }
          ]}
          onFocusMoved={onFocusMoved}
        />
      </KeyboardScopeProvider>
    )
    const grid = screen.getByTestId('verse-grid')
    grid.focus()
    fireEvent.keyDown(window, { key: 'ArrowDown', bubbles: true })
    expect(useScriptureStore.getState().selectionFocus).toEqual({
      bookNumber: 19,
      chapter: 23,
      verse: 1
    })
    expect(onFocusMoved).toHaveBeenCalledWith(23, 1)
  })
})
