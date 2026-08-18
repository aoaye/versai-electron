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

function VerseGridHarness({ onEnterPreview }: { onEnterPreview?: () => void }): React.ReactElement {
  const selection = useVerseSelection({ onEnterPreview })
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
})
