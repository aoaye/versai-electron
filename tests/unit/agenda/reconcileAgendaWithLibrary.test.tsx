import {
  mediaPathsMatch,
  normalizeMediaPathForMatch,
  reconcileAgendaDeckUpdate,
  reconcileAgendaMediaRelink,
  reconcileAgendaSongUpdate
} from '../../../src/renderer/src/agenda/reconcileAgendaWithLibrary'
import { convertSlideDeckToNative } from '../../../src/renderer/src/documents/slideDeckDocumentConvert'
import { slideDeckDocumentAdapter } from '../../../src/renderer/src/documents/slideDeckDocumentAdapter'
import { saveSlideDeckDocumentSession } from '../../../src/renderer/src/documents/slideDeckDocumentSave'
import { saveSongDocumentSession } from '../../../src/renderer/src/documents/songDocumentSave'
import { adoptSongSession } from '../../../src/renderer/src/documents/songDocumentAdapter'
import { useDocumentWorkspaceStore } from '../../../src/renderer/src/stores/documentWorkspaceStore'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useServiceEventStore } from '../../../src/renderer/src/stores/serviceEventStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useSongStore } from '../../../src/renderer/src/stores/songStore'
import { useSlideStore } from '../../../src/renderer/src/stores/slideStore'

jest.mock('../../../src/renderer/src/live/lyricTrackingLiveBind', () => ({
  __esModule: true,
  syncLyricTrackingForLiveItem: jest.fn().mockResolvedValue(null)
}))

describe('reconcileAgendaWithLibrary', () => {
  beforeEach(() => {
    useServiceFlowStore.setState({
      items: [],
      activeId: '',
      liveId: '',
      past: [],
      future: [],
      slidesByItemId: {}
    })
    usePresentationStore.setState({
      liveSlides: [],
      liveSlideId: '',
      activeSlideId: '',
      transientPreviewSlides: []
    })
    useOutputStore.setState({ liveOutputText: '' })
    useMediaStore.setState({
      previewBackgroundMedia: '',
      liveBackgroundMedia: ''
    })
    useServiceEventStore.setState({
      openRun: { id: 'run-1', status: 'ACTIVE' } as never
    })
    useSettingsStore.setState({
      displayTemplates: [],
      displayTemplateAssignments: {
        songs: 'builtin:presentation-fullscreen',
        scripture: 'builtin:presentation-fullscreen',
        slides: 'builtin:presentation-fullscreen',
        other: 'builtin:presentation-fullscreen'
      },
      defaultPresentationFont: 'sans'
    } as never)
  })

  it('normalizes Windows and local-file:// media paths consistently', () => {
    expect(normalizeMediaPathForMatch('C:\\Media\\Loop.mp4')).toBe('c:/media/loop.mp4')
    expect(
      mediaPathsMatch(
        'local-file://local/?path=' + encodeURIComponent('C:\\Media\\Loop.mp4'),
        'c:/media/loop.mp4'
      )
    ).toBe(true)
  })

  it('reconciles song edits into referencing Agenda items without changing active live output', async () => {
    useServiceFlowStore.setState({
      items: [
        {
          id: 'song-s1-100',
          title: 'Old Title',
          type: 'song',
          librarySongId: 's1',
          songVersionId: 'v1',
          songVersionPolicy: 'follow_latest'
        },
        {
          id: 'song-s1-pinned',
          title: 'Old Title',
          type: 'song',
          librarySongId: 's1',
          songVersionId: 'v1',
          songVersionPolicy: 'pinned'
        }
      ],
      liveId: 'song-s1-100',
      slidesByItemId: {
        'song-s1-100': [{ id: 'song-s1-100-1', text: 'Old lyric' }],
        'song-s1-pinned': [{ id: 'song-s1-pinned-1', text: 'Pinned lyric' }]
      }
    })
    usePresentationStore.setState({
      liveSlides: [{ id: 'song-s1-100-1', text: 'Old lyric' }],
      liveSlideId: 'song-s1-100-1'
    })

    useOutputStore.setState({ liveOutputText: 'Old lyric' })
    await reconcileAgendaSongUpdate(
      {
        id: 's1',
        title: 'New Title',
        artist: null,
        composer: null,
        lyrics: 'Amazing new verse',
        verseArrangement: null,
        latestVersionId: 'v2',
        isFavorite: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        tags: []
      },
      { respectPinnedPolicy: true }
    )

    const flow = useServiceFlowStore.getState()
    expect(flow.items[0]?.title).toBe('New Title')
    expect(flow.items[0]?.songVersionId).toBe('v2')
    expect(flow.slidesByItemId['song-s1-100']?.[0]?.text).toContain('Amazing new verse')
    expect(usePresentationStore.getState().liveSlides[0]?.text).toBe('Old lyric')
    expect(useOutputStore.getState().liveOutputText).toBe('Old lyric')
    const { syncLyricTrackingForLiveItem } = jest.requireMock(
      '../../../src/renderer/src/live/lyricTrackingLiveBind'
    )
    expect(syncLyricTrackingForLiveItem).not.toHaveBeenCalled()
    // Pinned item keeps its frozen version and slides on version bump while title updates
    expect(flow.items[1]?.title).toBe('New Title')
    expect(flow.items[1]?.songVersionId).toBe('v1')
    expect(flow.slidesByItemId['song-s1-pinned']?.[0]?.text).toBe('Pinned lyric')
  })

  it('reconciles slide deck edits only for matching librarySlideId items', () => {
    useServiceFlowStore.setState({
      items: [
        {
          id: 'pres-1',
          title: 'Old Deck',
          type: 'presentation',
          librarySlideId: 'deck-1',
          loop: false
        },
        {
          id: 'pres-unlinked',
          title: 'Local Deck',
          type: 'presentation',
          librarySlideId: null
        }
      ],
      liveId: 'pres-1',
      slidesByItemId: {
        'pres-1': [{ id: 's1', text: 'Before' }],
        'pres-unlinked': [{ id: 's2', text: 'Keep me' }]
      }
    })

    usePresentationStore.setState({ liveSlides: [{ id: 's1', text: 'Before' }], liveSlideId: 's1' })
    reconcileAgendaDeckUpdate({
      id: 'deck-1',
      title: 'Updated Deck',
      content: JSON.stringify({
        type: 'native',
        loop: true,
        slides: [{ id: 's1', text: 'After' }]
      }),
      createdAt: new Date(),
      updatedAt: new Date()
    })

    const flow = useServiceFlowStore.getState()
    expect(flow.items[0]?.title).toBe('Updated Deck')
    expect(flow.items[0]?.loop).toBe(true)
    expect(flow.slidesByItemId['pres-1']?.[0]?.text).toBe('After')
    expect(usePresentationStore.getState().liveSlides[0]?.text).toBe('Before')
    expect(flow.slidesByItemId['pres-unlinked']?.[0]?.text).toBe('Keep me')
  })

  it('reconciles media relinks across Agenda items, slides, elements, and mediaStore', () => {
    useServiceFlowStore.setState({
      items: [
        {
          id: 'media-1',
          title: 'Motion Loop',
          type: 'media',
          libraryMediaId: 'm1',
          filePath: 'C:\\Missing\\loop.mp4'
        }
      ],
      slidesByItemId: {
        'pres-1': [
          {
            id: 'sl-1',
            text: 'Hero',
            imagePath: 'c:/missing/loop.mp4',
            backgroundImage:
              'local-file://local/?path=' + encodeURIComponent('C:\\Missing\\loop.mp4'),
            elements: [
              { type: 'image', x: 0, y: 0, w: 50, h: 50, imagePath: 'C:\\Missing\\loop.mp4' }
            ]
          }
        ]
      }
    })
    useMediaStore.setState({
      previewBackgroundMedia: 'C:\\Missing\\loop.mp4',
      liveBackgroundMedia: 'c:/missing/loop.mp4'
    })

    reconcileAgendaMediaRelink([
      { id: 'm1', oldPath: 'C:\\Missing\\loop.mp4', newPath: 'D:\\Relinked\\loop.mp4' }
    ])

    const flow = useServiceFlowStore.getState()
    expect(flow.items[0]?.filePath).toBe('D:\\Relinked\\loop.mp4')
    const slide = flow.slidesByItemId['pres-1']![0]!
    expect(slide.imagePath).toBe('D:\\Relinked\\loop.mp4')
    expect(slide.backgroundImage).toBe(
      'local-file://local/?path=' + encodeURIComponent('D:\\Relinked\\loop.mp4')
    )
    expect(slide.elements?.[0]?.imagePath).toBe('D:\\Relinked\\loop.mp4')
    expect(useMediaStore.getState().previewBackgroundMedia).toBe('D:\\Relinked\\loop.mp4')
    expect(useMediaStore.getState().liveBackgroundMedia).toBe('c:/missing/loop.mp4')
  })

  it('prevents song id prefix collisions and handles oldPath: null + videoPath/posterPath + live loop sync', async () => {
    useServiceFlowStore.setState({
      items: [
        {
          id: 'song-foo-bar-100',
          title: 'Foo Bar Song',
          type: 'song',
          librarySongId: 'foo-bar',
          songVersionPolicy: 'follow_latest'
        },
        {
          id: 'media-1',
          title: 'Video Cue',
          type: 'media',
          libraryMediaId: 'm1',
          filePath: 'C:\\Missing\\vid.mp4'
        },
        {
          id: 'pres-live',
          title: 'Deck Live',
          type: 'presentation',
          librarySlideId: 'deck-live',
          loop: false
        }
      ],
      liveId: 'pres-live',
      slidesByItemId: {
        'song-foo-bar-100': [{ id: 'fb-1', text: 'Original Foo Bar' }],
        'pres-live': [
          {
            id: 'old-slide-id',
            text: 'Before',
            elements: [
              {
                type: 'video',
                x: 0,
                y: 0,
                w: 100,
                h: 100,
                videoPath: 'C:\\Missing\\vid.mp4',
                posterPath: 'C:\\Missing\\vid.mp4'
              }
            ]
          }
        ]
      }
    })
    usePresentationStore.setState({
      liveSlides: [{ id: 'old-slide-id', text: 'Before' }],
      liveSlideId: 'old-slide-id',
      loop: false
    })
    useMediaStore.setState({
      previewBackgroundMedia: 'C:\\Missing\\vid.mp4',
      liveBackgroundMedia: ''
    })

    // Editing song 'foo' must NOT collide with 'song-foo-bar-100'
    await reconcileAgendaSongUpdate({
      id: 'foo',
      title: 'Foo Only',
      artist: null,
      composer: null,
      lyrics: 'Foo lyrics',
      verseArrangement: null,
      latestVersionId: 'vf1',
      isFavorite: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      tags: []
    })
    expect(useServiceFlowStore.getState().items[0]?.title).toBe('Foo Bar Song')

    // Relink with oldPath: null uses item's stored filePath and updates videoPath/posterPath + mediaStore
    reconcileAgendaMediaRelink([{ id: 'm1', oldPath: null, newPath: 'D:\\New\\vid.mp4' }])
    expect(useServiceFlowStore.getState().items[1]?.filePath).toBe('D:\\New\\vid.mp4')
    const el = useServiceFlowStore.getState().slidesByItemId['pres-live']?.[0]?.elements?.[0]
    expect(el?.videoPath).toBe('D:\\New\\vid.mp4')
    expect(el?.posterPath).toBe('D:\\New\\vid.mp4')
    expect(useMediaStore.getState().previewBackgroundMedia).toBe('D:\\New\\vid.mp4')

    // Deck update syncs loop and falls back liveSlideId to nextSlides[0].id
    reconcileAgendaDeckUpdate({
      id: 'deck-live',
      title: 'Deck Live Updated',
      content: JSON.stringify({
        type: 'native',
        loop: true,
        slides: [{ id: 'new-slide-1', text: 'Updated slide text' }]
      }),
      createdAt: new Date(),
      updatedAt: new Date()
    })
    expect(usePresentationStore.getState().loop).toBe(false)
    expect(usePresentationStore.getState().liveSlideId).toBe('old-slide-id')
    expect(useOutputStore.getState().liveOutputText).toBe('')
  })

  it('wires songDocumentSave, slideDeckDocumentSave, and convertSlideDeckToNative to agenda reconciliation', async () => {
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        slides: {
          update: jest
            .fn()
            .mockImplementation(async (id, { title, content, expectedUpdatedAtMs }) => ({
              success: true,
              data: {
                id,
                title: title ?? 'Deck Converted',
                content,
                createdAt: new Date(0),
                updatedAt: new Date(expectedUpdatedAtMs + 1000)
              }
            })),
          getById: jest.fn().mockResolvedValue({
            success: true,
            data: {
              id: 'deck-1',
              title: 'Deck Converted',
              content: JSON.stringify({
                type: 'native',
                loop: true,
                slides: [{ id: 's1', text: 'Slide A' }]
              }),
              createdAt: new Date(),
              updatedAt: new Date(1000)
            }
          }),
          getAll: jest.fn().mockResolvedValue({ success: true, data: [] })
        }
      }
    })

    useSlideStore.setState({ fetchSlides: jest.fn().mockResolvedValue(undefined) } as never)
    useSongStore.setState({
      updateSong: jest.fn().mockResolvedValue(true),
      fetchSongs: jest.fn().mockResolvedValue(undefined)
    } as never)

    useServiceFlowStore.setState({
      items: [
        {
          id: 'song-s1-1',
          title: 'Old Song',
          type: 'song',
          librarySongId: 's1',
          songVersionId: 'v1'
        },
        { id: 'pres-1', title: 'Deck Before', type: 'presentation', librarySlideId: 'deck-1' }
      ],
      slidesByItemId: {
        'song-s1-1': [{ id: 's1-1', text: 'Old' }],
        'pres-1': [{ id: 'p1-1', text: 'Old Deck' }]
      }
    })

    useDocumentWorkspaceStore.setState({
      sessions: {
        'sess-song': { id: 'sess-song', kind: 'song', title: 'Old Song', dirty: true } as never,
        'sess-deck': {
          id: 'sess-deck',
          kind: 'slide-deck',
          title: 'Deck Before',
          dirty: true
        } as never
      }
    })
    adoptSongSession('sess-song', {
      id: 's1',
      title: 'Old Song',
      artist: null,
      composer: null,
      lyrics: 'Old',
      verseArrangement: null,
      latestVersionId: 'v1',
      isFavorite: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      tags: []
    })

    const toast = jest.fn()
    await expect(
      saveSongDocumentSession(
        'sess-song',
        {
          title: 'Song Saved',
          artist: null,
          composer: null,
          lyrics: 'New lyric body',
          isFavorite: false
        },
        [],
        { songId: 's1', usedContentVersion: true, versionId: 'v2' },
        toast
      )
    ).resolves.toBe(true)
    expect(useServiceFlowStore.getState().items[0]?.title).toBe('Song Saved')
    expect(useServiceFlowStore.getState().items[0]?.songVersionId).toBe('v2')

    await slideDeckDocumentAdapter.load('sess-deck', { kind: 'slide-deck', resourceId: 'deck-1' })
    await expect(
      saveSlideDeckDocumentSession(
        'sess-deck',
        'deck-1',
        'Deck Saved',
        JSON.stringify([{ id: 's2', text: 'Deck Body 2' }]),
        toast
      )
    ).resolves.toBe(true)
    expect(useServiceFlowStore.getState().items[1]?.title).toBe('Deck Saved')
    expect(useServiceFlowStore.getState().slidesByItemId['pres-1']?.[0]?.text).toBe('Deck Body 2')

    await expect(
      convertSlideDeckToNative(
        {
          id: 'deck-1',
          title: 'Deck Converted',
          content: JSON.stringify({ slides: [{ id: 's1', text: 'Converted Text' }] }),
          createdAt: new Date(),
          updatedAt: new Date(2000)
        },
        { toast }
      )
    ).resolves.toBe(true)
    expect(useServiceFlowStore.getState().items[1]?.title).toBe('Deck Converted')
  })
})
