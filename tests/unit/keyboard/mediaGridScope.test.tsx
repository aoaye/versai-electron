import { MEDIA_GRID_SCOPE_HANDLERS } from '../../../src/renderer/src/keyboard/scope'
import React, { act } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { KeyboardScopeProvider } from '../../../src/renderer/src/keyboard/KeyboardScopeProvider'
import { useKeyboardScope } from '../../../src/renderer/src/keyboard/useKeyboardScope'
import { useGlobalKeyboardShortcuts } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import type { GlobalKeyboardShortcutDeps } from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import type { ProjectSlide } from '../../../src/shared/types'

const slides: ProjectSlide[] = [
  { id: 'slide-1', text: 'One' },
  { id: 'slide-2', text: 'Two' },
  { id: 'slide-3', text: 'Three' }
]

function MediaGridHarness(): React.ReactElement {
  const scope = useKeyboardScope('media-grid', MEDIA_GRID_SCOPE_HANDLERS)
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
    <div {...scope} data-testid="media-grid">
      grid
    </div>
  )
}

describe('media-grid keyboard scope', () => {
  beforeEach(() => {
    act(() => {
      useOutputStore.setState({
        outputMode: 'live',
        liveOutputText: 'Two',
        isBlackout: false,
        isLogoOnly: false,
        isClear: false
      })
      usePresentationStore.setState({
        transientPreviewSlides: slides,
        activeSlideId: 'slide-2',
        liveSlides: slides,
        liveSlideId: 'slide-2',
        autoAdvanceTimeoutId: null
      })
    })
  })

  it('leaves liveSlideId and activeSlideId unchanged when arrows fire inside the grid', () => {
    render(
      <KeyboardScopeProvider>
        <MediaGridHarness />
        <div data-kbd-scope="media-grid">
          <button>Import File</button>
        </div>
      </KeyboardScopeProvider>
    )

    for (const control of [
      screen.getByTestId('media-grid'),
      screen.getByRole('button', { name: 'Import File' })
    ]) {
      act(() => control.focus())
      for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
        fireEvent.keyDown(control, { key, bubbles: true })
        expect(usePresentationStore.getState().liveSlideId).toBe('slide-2')
        expect(usePresentationStore.getState().activeSlideId).toBe('slide-2')
      }
    }
  })
})
