import * as aligned from '../../src/renderer/src/hooks/useAlignedScriptureSlides'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SongLibraryBrowser } from '../../src/renderer/src/components/workspace/SongLibraryBrowser'
import {
  useScriptureStore,
  useServiceFlowStore,
  useSongStore,
  useSettingsStore
} from '../../src/renderer/src/stores'
import { ToastProvider } from '../../src/renderer/src/components/ui/Toast'

jest.mock('../../src/renderer/src/components/workspace/ScriptureLibraryBrowser', () => ({
  ScriptureLibraryBrowser: () => <div data-testid="mock-scripture-browser" />
}))

jest.mock('../../src/renderer/src/components/ui/VirtualList', () => ({
  VirtualList: ({
    rowCount,
    rowProps,
    rowComponent: RowComponent
  }: {
    rowCount: number
    rowProps: Record<string, unknown>
    rowComponent: React.ComponentType<Record<string, unknown>>
  }) => (
    <div data-testid="mock-virtual-list">
      {Array.from({ length: rowCount }, (_, index) => (
        <RowComponent key={index} index={index} style={{}} {...rowProps} />
      ))}
    </div>
  )
}))

describe('SongLibraryBrowser compact chrome (UI-05)', () => {
  const baseProps = {
    onSongAction: jest.fn(),
    activeTab: 'songs' as const,
    onTabChange: jest.fn(),
    onSelectSong: jest.fn(),
    onDoubleClickSong: jest.fn(),
    onAddSelectedToFlow: jest.fn(),
    onAddSongToFlow: jest.fn(),
    onDeleteSong: jest.fn(),
    onEditSong: jest.fn(),
    onExportSong: jest.fn()
  }

  const sampleSongs = [
    {
      id: 'song-1',
      title: 'Amazing Grace',
      artist: 'John Newton',
      lyrics: 'Amazing grace',
      isFavorite: true,
      tags: [{ id: 'tag-1', name: 'Hymn', color: '#3b82f6' }],
      useCount: 5,
      lastUsedAt: 100
    },
    {
      id: 'song-2',
      title: 'Way Maker',
      artist: 'Sinach',
      lyrics: 'You are here',
      isFavorite: false,
      tags: [],
      useCount: 2,
      lastUsedAt: 50
    }
  ]

  beforeEach(() => {
    ;(window as unknown as { api: unknown }).api = {
      settings: {
        update: jest.fn().mockResolvedValue({ success: true })
      },
      songs: {
        getAll: jest.fn().mockResolvedValue({ success: true, data: sampleSongs }),
        getTags: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getRecent: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getMostUsed: jest.fn().mockResolvedValue({ success: true, data: [] }),
        search: jest.fn().mockResolvedValue({ success: true, data: sampleSongs })
      }
    }
    useSettingsStore.setState({
      quickAccessCollapsed: { songs: true, slides: true, media: true }
    })
    useSongStore.setState({
      songs: sampleSongs as never,
      tags: [{ id: 'tag-1', name: 'Hymn', color: '#3b82f6' }] as never,
      recentSongs: [],
      mostUsedSongs: [],
      loading: false,
      searchLoading: false,
      searchQuery: '',
      selectedTagId: null,
      favoritesOnly: false,
      sortBy: 'title',
      searchResultIds: null
    })
  })

  it.each(['plan', 'translation', 'unchanged', 'stale', 'disabled'])(
    'checks the plan and translations during Scripture toolbar Add (%s)',
    async (change) => {
      const settings = useSettingsStore.getState()
      useSettingsStore.setState({
        primaryTranslationId: 'WEB',
        secondaryTranslationId: change === 'disabled' ? null : 'KJV'
      })
      const add = jest.fn()
      let finish!: () => void
      const build = jest
        .spyOn(aligned, 'buildScriptureSlidesFromCurrentSettings')
        .mockImplementation(
          () =>
            new Promise((resolve) => {
              finish = () => resolve([{ id: 'slide', text: 'Verse' }])
            })
        )
      const book = { bookNumber: 43, bookName: 'John', bookAbbreviation: 'Jn' }
      const previous = useScriptureStore.getState()
      try {
        useScriptureStore.setState({
          activeBook: book,
          activeChapter: 3,
          selection: {
            secondaryTranslationId: change === 'unchanged' ? undefined : 'ASV',
            translationId: 'WEB',
            segments: [{ ...book, chapter: 3, start: 16, end: 16 }]
          },
          loadedVerses: [
            { ...book, id: 'v', chapter: 3, verse: 16, text: 'Verse', translationId: 'WEB' }
          ]
        })
        render(
          <ToastProvider>
            <SongLibraryBrowser {...baseProps} activeTab="scriptures" onAddScriptureToFlow={add} />
          </ToastProvider>
        )
        await userEvent.setup().click(screen.getByRole('button', { name: 'Add to Agenda' }))
        await act(async () => {
          if (change === 'plan')
            useServiceFlowStore
              .getState()
              .loadDraft({ items: [], slidesByItemId: {}, activeId: '' })
          if (change === 'translation') useSettingsStore.setState({ secondaryTranslationId: 'ASV' })
          finish()
        })
        if (['unchanged', 'stale', 'disabled'].includes(change)) {
          expect(add.mock.calls[0][2]).toMatchObject({
            translationId: 'WEB',
            secondaryTranslationId: change === 'disabled' ? null : 'KJV'
          })
        } else {
          expect(add).not.toHaveBeenCalled()
          expect(
            await screen.findByText(
              change === 'plan' ? /Pending additions were canceled/ : /Bible translation changed/
            )
          ).toBeTruthy()
        }
      } finally {
        build.mockRestore()
        act(() => {
          useScriptureStore.setState(previous)
          useSettingsStore.setState(settings)
        })
      }
    }
  )

  it('renders a single compact toolbar and maximizes space for song rows', () => {
    render(
      <ToastProvider>
        <SongLibraryBrowser {...baseProps} />
      </ToastProvider>
    )

    expect(screen.getByTestId('song-library-browser')).toBeInTheDocument()
    const toolbar = screen.getByTestId('song-library-toolbar')
    expect(toolbar).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Search songs' })).toBeInTheDocument()
    expect(screen.getByTitle('Filter by favorites')).toBeInTheDocument()
    expect(screen.getByTitle('Filter by tag')).toBeInTheDocument()
    expect(screen.getByText('Amazing Grace')).toBeInTheDocument()
    expect(screen.getByText('Way Maker')).toBeInTheDocument()
  })

  it('toggles Quick Access collapsed by default and expands/collapses on click', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <SongLibraryBrowser {...baseProps} />
      </ToastProvider>
    )

    const toggle = screen.getByTitle('Expand Quick Access')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)
    expect(useSettingsStore.getState().quickAccessCollapsed.songs).toBe(false)
  })

  it('supports search clear, favorites toggle, sort dropdown, and active tag filter styling', async () => {
    const user = userEvent.setup()
    useSongStore.setState({ selectedTagId: 'tag-1' })

    render(
      <ToastProvider>
        <SongLibraryBrowser {...baseProps} />
      </ToastProvider>
    )

    const tagBtn = screen.getByTitle('Filter by tag')
    expect(tagBtn.className).toContain('text-action-primary')
    expect(tagBtn).toHaveTextContent('Hymn')

    const search = screen.getByRole('textbox', { name: 'Search songs' })
    await user.type(search, 'Grace')
    await user.click(screen.getByLabelText('Clear song search'))
    expect(useSongStore.getState().searchQuery).toBe('')

    await user.click(screen.getByTitle('Filter by favorites'))
    expect(useSongStore.getState().favoritesOnly).toBe(true)

    await user.click(screen.getByTitle('Sort: Title'))
    await user.click(screen.getByText('Recently Used'))
    expect(useSongStore.getState().sortBy).toBe('recent')
  })

  it('renders standardized non-dockable Songs/Scriptures tabs with keyboard and click switching (UI-18)', async () => {
    const user = userEvent.setup()
    const onTabChange = jest.fn()
    render(
      <ToastProvider>
        <SongLibraryBrowser {...baseProps} onTabChange={onTabChange} />
      </ToastProvider>
    )

    expect(screen.getByRole('tablist')).toBeInTheDocument()
    const songsTab = screen.getByRole('tab', { name: 'Songs' })
    const scripturesTab = screen.getByTestId('library-tab-scriptures')

    expect(songsTab).toHaveAttribute('aria-selected', 'true')
    expect(scripturesTab).toHaveAttribute('aria-selected', 'false')
    expect(songsTab.className).toContain('text-xs')
    expect(songsTab.className).toContain('font-semibold')
    expect(songsTab.className).not.toContain('uppercase')

    await user.click(scripturesTab)
    expect(onTabChange).toHaveBeenCalledWith('scriptures')

    act(() => {
      songsTab.focus()
    })
    await user.keyboard('{ArrowRight}')
    expect(onTabChange).toHaveBeenCalledWith('scriptures')
  }, 15000)
})
