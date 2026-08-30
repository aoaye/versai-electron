import { act, render, waitFor } from '@testing-library/react'
import { KeyboardScopeProvider } from '../../../src/renderer/src/keyboard/KeyboardScopeProvider'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { ScriptureViewer } from '../../../src/renderer/src/components/workspace/ScriptureViewer'
import { useScriptureStore } from '../../../src/renderer/src/stores/scriptureStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type { ScriptureVerseInfo } from '../../../src/shared/types'

function verse(chapter: number, n: number): ScriptureVerseInfo {
  return {
    id: `KJV-11-${chapter}-${n}`,
    translationId: 'KJV',
    bookNumber: 11,
    bookName: '1 Kings',
    bookAbbreviation: '1Ki',
    chapter,
    verse: n,
    text: `${chapter}:${n}`
  }
}

const bookVerses = [verse(11, 28), verse(12, 1), verse(12, 2), verse(12, 3)]

beforeAll(() => {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      bible: {
        getVersesByBook: jest.fn().mockResolvedValue({ success: true, data: bookVerses }),
        getVersesByRange: jest.fn().mockResolvedValue({ success: true, data: [verse(11, 28)] }),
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

describe('ScriptureViewer continuous browse', () => {
  beforeEach(() => {
    act(() => {
      useSettingsStore.setState({
        scriptureBrowseMode: 'continuous',
        scriptureViewerColumns: 2,
        primaryTranslationId: 'KJV'
      })
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 1,
        bookVerses,
        bookVersesLoading: false,
        loading: false,
        chapterVerses: [bookVerses[0]],
        selectionVerses: bookVerses,
        loadedVerses: [bookVerses[0]],
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
        },
        selectionAnchor: { bookNumber: 11, chapter: 11, verse: 28 },
        selectionFocus: { bookNumber: 11, chapter: 11, verse: 28 }
      })
    })
  })

  it('does not rebuild preview when only the browse chapter indicator changes', async () => {
    const onPreviewScripture = jest.fn()
    render(
      <ToastProvider>
        <KeyboardScopeProvider>
          <ScriptureViewer onPreviewScripture={onPreviewScripture} />
        </KeyboardScopeProvider>
      </ToastProvider>
    )
    // Wait for display-fit + pagination to settle (interim sync slides may fire first).
    await waitFor(() => {
      expect(onPreviewScripture).toHaveBeenCalled()
      const slides = onPreviewScripture.mock.calls.at(-1)?.[1] as
        | Array<{ pageCount?: number }>
        | undefined
      expect(slides?.[0]?.pageCount).toBeDefined()
    })
    onPreviewScripture.mockClear()
    act(() => {
      useScriptureStore.getState().setBrowseChapter(12)
    })
    expect(useScriptureStore.getState().activeChapter).toBe(12)
    expect(onPreviewScripture).not.toHaveBeenCalled()
  })

  it('keeps the continuous list visible while a chapter load is in flight', () => {
    act(() => {
      useScriptureStore.setState({ loading: true, chapterVerses: [] })
    })
    const { queryByText, getByTestId } = render(
      <ToastProvider>
        <KeyboardScopeProvider>
          <ScriptureViewer />
        </KeyboardScopeProvider>
      </ToastProvider>
    )
    expect(queryByText('Loading Scripture passages...')).toBeNull()
    expect(getByTestId('scripture-browse-sticky')).toBeTruthy()
  })
})
