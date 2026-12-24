import { ScriptureViewer } from '../../../src/renderer/src/components/workspace/ScriptureViewer'
/**
 * @jest-environment jsdom
 */
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ScriptureLibraryBrowser } from '../../../src/renderer/src/components/workspace/ScriptureLibraryBrowser'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import {
  useServiceFlowStore,
  useBibleStore,
  useScriptureStore,
  useSettingsStore
} from '../../../src/renderer/src/stores'

jest.mock('../../../src/renderer/src/hooks/useElementWidth', () => ({
  useElementWidth: () => 300
}))

describe('ScriptureLibraryBrowser Semantic Search collapse & contrast (UI-26)', () => {
  beforeEach(() => {
    ;(window as unknown as { api: unknown }).api = {
      bible: {
        getBooks: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getFavorites: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getRecents: jest.fn().mockResolvedValue({ success: true, data: [] })
      },
      settings: {
        update: jest.fn().mockResolvedValue({ success: true })
      }
    }
    useBibleStore.setState({
      installedBibles: [
        { id: 'kjv', name: 'King James Version', abbreviation: 'KJV', language: 'en' } as never
      ],
      installedBiblesHydrated: true
    })
    useSettingsStore.setState({
      primaryTranslationId: 'kjv',
      secondaryTranslationId: null,
      searchCorpusMode: 'automatic',
      searchTranslationIds: []
    })
    useScriptureStore.setState({
      books: [],
      chapters: [],
      verses: [],
      favorites: [],
      recents: [],
      searchResults: [],
      retrievalResults: [],
      retrievalSensitivity: 'normal',
      retrievalSemanticAvailable: false,
      retrievalPartialSemantic: false,
      retrievalSearchError: null,
      retrievalPreparing: false,
      retrievalPrepareStatus: null,
      searchQuery: '',
      loading: false,
      fetchBooks: jest.fn().mockResolvedValue(undefined),
      refreshRetrievalAvailability: jest.fn().mockResolvedValue(undefined)
    } as never)
  })

  it('explains the lexical, semantic and display translations in current-only mode', async () => {
    useSettingsStore.setState({ searchCorpusMode: 'current' })
    useScriptureStore.setState({
      retrievalSemanticAvailable: true,
      retrievalSemanticCorpusId: 'WEB'
    })
    render(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Search/i }))
    await user.click(screen.getByRole('button', { name: 'Semantic' }))
    await user.click(screen.getByTestId('semantic-search-options-toggle'))
    expect(screen.getByTestId('scripture-search-corpus-hint')).toHaveTextContent(
      /Search wording in kjv\. Match meaning using WEB\. Show passages in/i
    )
  })

  it('collapses Search sensitivity and Search in options by default and expands on click', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )

    await user.click(screen.getByRole('button', { name: /Search/i }))
    await user.click(screen.getByRole('button', { name: 'Semantic' }))

    const optionsToggle = screen.getByTestId('semantic-search-options-toggle')
    expect(optionsToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('radiogroup', { name: 'Search sensitivity' })).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Search in' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('semantic-search-options-summary')).not.toBeInTheDocument()

    // Status warning uses Banner + high-contrast Prepare semantic search button
    const statusBanner = screen.getByTestId('semantic-search-status-banner')
    expect(statusBanner).toBeInTheDocument()
    expect(screen.getByTestId('prepare-semantic-search')).toBeInTheDocument()

    // Expand Search options
    await user.click(optionsToggle)
    expect(optionsToggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('scripture-search-corpus-hint')).toHaveTextContent(
      'Meaning search is unavailable.'
    )
    expect(screen.getByRole('radiogroup', { name: 'Search sensitivity' })).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Search in' })).toBeInTheDocument()

    // Select non-default sensitivity & collapse -> summary badge appears
    await user.click(screen.getByRole('radio', { name: 'High' }))
    await user.click(optionsToggle)
    expect(optionsToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByTestId('semantic-search-options-summary')).toHaveTextContent('High')
  })

  it.each(['unchanged', 'plan', 'primary', 'secondary'])(
    'prepares a search Add privately and checks for changes (%s)',
    async (change) => {
      const switchPlan = change === 'plan'
      const row = {
        bookNumber: 43,
        bookName: 'John',
        bookAbbreviation: 'Jn',
        chapter: 3,
        text: 'Pending passage ' + change,
        verse: 16,
        id: 'v16',
        translationId: 'kjv'
      }
      let finish!: () => void
      const getVersesByRange = jest.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ success: true, data: [row] })
          })
      )
      Object.assign(window.api.bible, {
        getVersesCount: jest.fn().mockResolvedValue({ success: true, data: 36 }),
        getChaptersCount: jest.fn().mockResolvedValue({ success: true, data: 21 }),
        getVersesByRange
      })
      const user = userEvent.setup()
      const add = jest.fn()
      const preview = jest.fn()
      const ui = (projectId: string): React.JSX.Element => (
        <ToastProvider>
          <ScriptureViewer projectId={projectId} onPreviewScripture={preview} />
          <ScriptureLibraryBrowser onAddScriptureToFlow={add} />
        </ToastProvider>
      )
      const { rerender } = render(ui('old'))
      await user.click(screen.getByRole('button', { name: /Search/i }))
      act(() => {
        useScriptureStore.setState({
          retrievalResults: [
            {
              ...row,
              canonicalVerseId: 'JHN.3.16',
              spanEndVerseId: 'JHN.3.16',
              verseStart: 16,
              verseEnd: 16,
              sources: ['reference'],
              score: 1
            }
          ]
        })
      })
      fireEvent.contextMenu(screen.getByText(row.text))
      await user.click(screen.getByRole('button', { name: 'Add to Agenda' }))
      expect(getVersesByRange).toHaveBeenCalledTimes(1)
      if (switchPlan) {
        useServiceFlowStore.getState().loadDraft({
          items: [{ id: 'first', title: 'Opening', type: 'song' }],
          activeId: 'first',
          slidesByItemId: {}
        })
        rerender(ui('new'))
      }
      const recents = localStorage.getItem('recents-scriptures-new')
      if (change === 'primary' || change === 'secondary') {
        act(() =>
          useSettingsStore.setState(
            change === 'primary'
              ? { primaryTranslationId: 'web' }
              : { secondaryTranslationId: 'web' }
          )
        )
      }
      preview.mockClear()
      const previous = useScriptureStore.getState().selection
      await act(async () => {
        finish()
      })
      expect(preview).not.toHaveBeenCalled()
      expect(useScriptureStore.getState().selection).toBe(previous)
      if (switchPlan) {
        expect(useServiceFlowStore.getState().activeId).toBe('first')
        expect(localStorage.getItem('recents-scriptures-new')).toBe(recents)
        expect(add).not.toHaveBeenCalled()
        expect(await screen.findByText(/Pending additions were canceled/)).toBeTruthy()
        return
      }
      if (change !== 'unchanged') {
        expect(add).not.toHaveBeenCalled()
        expect(await screen.findByText(/Bible translation changed/)).toBeTruthy()
        return
      }
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      expect(add.mock.calls[0][2].segments).toMatchObject([
        { bookNumber: 43, chapter: 3, start: 16, end: 16 }
      ])
    }
  )

  it('drops a pending cross-chapter search when an Agenda selection opens', async () => {
    let finish!: () => void
    const getVersesCount = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ success: true, data: 36 })
          })
      )
      .mockResolvedValue({ success: true, data: 6 })
    Object.assign(window.api.bible, {
      getVersesCount,
      getChaptersCount: jest.fn().mockResolvedValue({ success: true, data: 150 }),
      resolveSelectionVerses: jest.fn().mockResolvedValue({ success: true, data: { primary: [] } }),
      getVersesByRange: jest.fn().mockResolvedValue({ success: true, data: [] })
    })
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ScriptureLibraryBrowser />
      </ToastProvider>
    )
    await user.click(screen.getByRole('button', { name: /Search/i }))
    act(() => {
      useScriptureStore.setState({
        retrievalResults: [
          {
            canonicalVerseId: 'JHN.3.36',
            spanEndVerseId: 'JHN.4.1',
            bookNumber: 43,
            bookName: 'John',
            bookAbbreviation: 'Jn',
            chapter: 3,
            verseStart: 36,
            endChapter: 4,
            verseEnd: 1,
            sources: ['reference'],
            text: 'Cross chapter result',
            score: 1
          }
        ]
      })
    })
    await user.click(screen.getByText('Cross chapter result'))
    expect(getVersesCount).toHaveBeenCalledWith('kjv', 43, 3)
    const selection = {
      translationId: 'kjv',
      segments: [{ bookName: 'Psalms', bookNumber: 19, chapter: 23, start: 1, end: 1 }]
    }
    await act(async () => {
      await useScriptureStore.getState().applyScriptureSelection(selection, [])
      finish()
    })
    expect(useScriptureStore.getState().selection.segments).toEqual(selection.segments)
    expect(useScriptureStore.getState().activeChapter).toBe(23)
  })
})
