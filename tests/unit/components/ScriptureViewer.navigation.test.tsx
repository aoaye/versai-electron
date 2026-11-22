import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { KeyboardScopeProvider } from '../../../src/renderer/src/keyboard/KeyboardScopeProvider'
import {
  useGlobalKeyboardShortcuts,
  type GlobalKeyboardShortcutDeps
} from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { ScriptureViewer } from '../../../src/renderer/src/components/workspace/ScriptureViewer'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useScriptureStore } from '../../../src/renderer/src/stores/scriptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import type { ScriptureVerseInfo } from '../../../src/shared/types'

function makeVerse(n: number): ScriptureVerseInfo {
  return {
    id: `KJV-43-3-${n}`,
    translationId: 'KJV',
    bookNumber: 43,
    bookName: 'John',
    bookAbbreviation: 'Jhn',
    chapter: 3,
    verse: n,
    text: `Verse ${n} text`
  }
}

const chapterVerses = [makeVerse(1), makeVerse(2), makeVerse(3)]

function ShortcutBridge(): React.ReactElement | null {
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
    presentPreview: () => usePresentationStore.getState().goLive(),
    nextPreviewSlide: () => usePresentationStore.getState().nextPreviewSlide(),
    prevPreviewSlide: () => usePresentationStore.getState().prevPreviewSlide(),
    slides: usePresentationStore.getState().transientPreviewSlides,
    setActiveSlideId: (id) => usePresentationStore.getState().setActiveSlideId(id)
  }
  useGlobalKeyboardShortcuts(deps)
  return null
}

beforeAll(() => {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      bible: {
        getVersesByBook: jest.fn().mockResolvedValue({ success: true, data: chapterVerses }),
        getVersesByChapter: jest.fn().mockResolvedValue({ success: true, data: chapterVerses }),
        getVersesByRange: jest.fn().mockResolvedValue({ success: true, data: chapterVerses }),
        alignSecondaryForPrimaryVerses: jest
          .fn()
          .mockImplementation(async (primaryVerses: ScriptureVerseInfo[]) => ({
            success: true,
            data: primaryVerses.map(() => ({ status: 'aligned' as const }))
          }))
      }
    }
  })
})

describe('ScriptureViewer unified navigation (CLN-18)', () => {
  beforeEach(() => {
    act(() => {
      usePresentationStore.setState({
        transientPreviewSlides: [],
        activeSlideId: '',
        liveSlides: [],
        liveSlideId: '',
        previewLockedToLive: true,
        autoAdvanceTimeoutId: null
      })
      useSettingsStore.setState({
        scriptureBrowseMode: 'chapter',
        scriptureViewerColumns: 1,
        scriptureVerseLayout: 'per-verse',
        primaryTranslationId: 'KJV'
      })
      useScriptureStore.setState({
        activeBook: { bookNumber: 43, bookName: 'John', bookAbbreviation: 'Jhn' },
        activeChapter: 3,
        versesCount: 3,
        bookVerses: chapterVerses,
        bookVersesLoading: false,
        loading: false,
        chapterVerses,
        selectionVerses: chapterVerses,
        loadedVerses: [],
        selection: { translationId: 'KJV', segments: [] },
        selectionAnchor: null,
        selectionFocus: null
      })
    })
  })

  it('single-click previews without going live; double-click goes live; arrows step live and lock preview', async () => {
    render(
      <ToastProvider>
        <KeyboardScopeProvider>
          <ShortcutBridge />
          <ScriptureViewer />
        </KeyboardScopeProvider>
      </ToastProvider>
    )

    const v1 = await screen.findByText('Verse 1 text')
    // Single-click: loads into Preview, Live remains empty
    fireEvent.click(v1)
    await waitFor(() => {
      expect(usePresentationStore.getState().activeSlideId).toContain('43-3-1')
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('')

    // Double-click: takes verse 1 Live immediately and locks Preview
    fireEvent.doubleClick(v1)
    await waitFor(() => {
      expect(usePresentationStore.getState().liveSlideId).toContain('43-3-1')
    })
    expect(usePresentationStore.getState().previewLockedToLive).toBe(true)

    // ArrowDown: steps Live to verse 2 and keeps Preview synced
    fireEvent.keyDown(window, { key: 'ArrowDown', bubbles: true })
    await waitFor(() => {
      expect(usePresentationStore.getState().liveSlideId).toContain('43-3-2')
    })
    expect(usePresentationStore.getState().activeSlideId).toContain('43-3-2')
    expect(usePresentationStore.getState().previewLockedToLive).toBe(true)

    // Manual single-click on verse 3 decouples Preview while Live stays on verse 2
    const v3 = screen.getByText('Verse 3 text')
    fireEvent.click(v3)
    await waitFor(() => {
      expect(usePresentationStore.getState().activeSlideId).toContain('43-3-3')
    })
    expect(usePresentationStore.getState().liveSlideId).toContain('43-3-2')
    expect(usePresentationStore.getState().previewLockedToLive).toBe(false)

    // ArrowUp steps Live from verse 2 -> verse 1 (Live origin, not decoupled Preview 3) and re-locks Preview
    fireEvent.keyDown(window, { key: 'ArrowUp', bubbles: true })
    await waitFor(() => {
      expect(usePresentationStore.getState().liveSlideId).toContain('43-3-1')
    })
    expect(usePresentationStore.getState().activeSlideId).toContain('43-3-1')
    expect(usePresentationStore.getState().previewLockedToLive).toBe(true)

    // ArrowRight steps Live forward to verse 2 and ArrowLeft steps back to verse 1
    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true })
    await waitFor(() => {
      expect(usePresentationStore.getState().liveSlideId).toContain('43-3-2')
    })
    fireEvent.keyDown(window, { key: 'ArrowLeft', bubbles: true })
    await waitFor(() => {
      expect(usePresentationStore.getState().liveSlideId).toContain('43-3-1')
    })
  })

  it('single-click takes verse live in direct-live mode unless frozen (CLN-23)', async () => {
    act(() => {
      useSettingsStore.setState({ presentationMode: 'direct-live' })
      useOutputStore.setState({ isFrozen: false })
    })

    render(
      <ToastProvider>
        <KeyboardScopeProvider>
          <ShortcutBridge />
          <ScriptureViewer />
        </KeyboardScopeProvider>
      </ToastProvider>
    )

    const v1 = (await screen.findAllByText('Verse 1 text')).find(
      (el) => !el.closest('[data-versai-text-measurer]')
    )!
    fireEvent.click(v1)
    await waitFor(() => {
      expect(usePresentationStore.getState().liveSlideId).toContain('43-3-1')
    })

    act(() => {
      useOutputStore.setState({ isFrozen: true })
    })

    const v2 = screen
      .getAllByText('Verse 2 text')
      .find((el) => !el.closest('[data-versai-text-measurer]'))!
    fireEvent.click(v2)
    await waitFor(() => {
      expect(usePresentationStore.getState().activeSlideId).toContain('43-3-2')
    })
    expect(usePresentationStore.getState().liveSlideId).toContain('43-3-1')
  })
})
