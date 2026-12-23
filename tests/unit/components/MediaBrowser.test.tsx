/**
 * @jest-environment jsdom
 */
import { MediaHeaderHost } from '../../../src/renderer/src/workspace/MediaHeader'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MediaBrowser } from '../../../src/renderer/src/components/workspace/MediaBrowser'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import {
  useMediaStore,
  usePresentationStore,
  useSettingsStore,
  useSlideStore
} from '../../../src/renderer/src/stores'
import { createAudioTopology } from '../../../src/shared/audioTopology'
import type { MediaInfo } from '../../../src/shared/types'

jest.mock('../../../src/renderer/src/components/ui/VirtualList', () => {
  const actual = jest.requireActual('../../../src/renderer/src/components/ui/VirtualList')
  return {
    ...actual,
    VirtualGrid: ({
      cellComponent: CellComponent,
      cellProps
    }: {
      cellComponent: React.ComponentType<Record<string, unknown>>
      cellProps: { items: unknown[]; columnCount: number } & Record<string, unknown>
    }) => {
      const cols = Math.max(1, cellProps.columnCount || 1)
      return (
        <div data-testid="mock-virtual-grid">
          {cellProps.items.map((_, idx) => (
            <CellComponent
              key={idx}
              rowIndex={Math.floor(idx / cols)}
              columnIndex={idx % cols}
              style={{}}
              {...cellProps}
            />
          ))}
        </div>
      )
    }
  }
})

describe('MediaBrowser channel topology & compact chrome (UI-19)', () => {
  const stereoTopology = createAudioTopology({
    channelCount: 2,
    provenance: 'FILE',
    idPrefix: 'stereo'
  })
  const multiTopology = createAudioTopology({
    channelCount: 4,
    provenance: 'FILE',
    idPrefix: 'multi'
  })

  const stereoVideo: MediaInfo = {
    id: 'vid-stereo',
    title: 'Welcome Video.mp4',
    filePath: '/media/welcome.mp4',
    mediaType: 'video',
    folderId: null,
    createdAt: 1,
    updatedAt: 1,
    audioTopologyJson: JSON.stringify(stereoTopology)
  }

  const multiAudio: MediaInfo = {
    id: 'aud-multi',
    title: 'Multi Stem.wav',
    filePath: '/media/stem.wav',
    mediaType: 'audio',
    folderId: null,
    createdAt: 2,
    updatedAt: 2,
    audioTopologyJson: JSON.stringify(multiTopology)
  }

  const baseProps = {
    onSelectMedia: jest.fn(),
    onDoubleClickMedia: jest.fn()
  }

  beforeEach(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = jest.fn()
    }
    ;(window as unknown as { api: unknown }).api = {
      settings: { update: jest.fn().mockResolvedValue({ success: true }) },
      media: {
        checkMissing: jest.fn().mockResolvedValue({ success: true, data: { missingIds: [] } }),
        getRecentUsed: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getMostUsed: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getFavorites: jest.fn().mockResolvedValue({ success: true, data: [] }),
        updateAudioChannel: jest.fn().mockResolvedValue({ success: true }),
        reprocessMetadata: jest.fn().mockResolvedValue({ success: true })
      }
    }
    useSettingsStore.setState({
      advancedMode: false,
      quickAccessCollapsed: { songs: true, slides: true, media: true }
    })
    useSlideStore.setState({
      slides: [],
      loading: false,
      fetchSlides: jest.fn().mockResolvedValue(undefined)
    } as never)
    usePresentationStore.setState({
      setTransientPreviewSlides: jest.fn(),
      setActiveSlideId: jest.fn()
    } as never)
    useMediaStore.setState({
      activeCategory: 'videos',
      currentFolderId: null,
      breadcrumbs: [{ id: null, name: 'Root' }],
      folders: [],
      mediaList: [stereoVideo, multiAudio],
      recentUploads: [],
      recentUsed: [],
      mostUsed: [],
      favoriteMedia: [],
      missingIds: [],
      loading: false,
      fetchCategoryContents: jest.fn().mockResolvedValue(undefined),
      setActiveCategory: jest.fn(),
      navigateToFolder: jest.fn(),
      navigateUp: jest.fn(),
      logUsage: jest.fn().mockResolvedValue(undefined),
      reprocessMetadata: jest.fn().mockResolvedValue(undefined)
    } as never)
  })

  it('keeps the typed folder name on failure and permits a retry', async () => {
    const user = userEvent.setup()
    const createFolder = jest
      .fn()
      .mockResolvedValueOnce({ success: false })
      .mockResolvedValueOnce({ success: true })
    Object.assign(window.api.media, { createFolder })
    render(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )
    await user.click(screen.getByRole('button', { name: 'New Folder' }))
    const input = screen.getByPlaceholderText('Folder Name')
    await user.type(input, 'Rehearsal')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByText('Could not create the folder. Try again.')).toBeVisible()
    expect(input).toHaveValue('Rehearsal')
    expect(screen.queryByText('Created folder "Rehearsal"')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(createFolder).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Created folder "Rehearsal"')).toBeVisible()
  })

  it('defaults advancedMode to false and does not mount ChannelTopologyInspector inline on selection', async () => {
    const user = userEvent.setup()
    expect(useSettingsStore.getState().advancedMode).toBe(false)

    render(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )

    await user.click(screen.getByText('Welcome Video.mp4'))
    expect(screen.queryByTestId('media-channel-topology-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('media-audio-channels-button')).not.toBeInTheDocument()
  })

  it('shows Audio Channels popover trigger when advancedMode is true and dismisses via close, Escape, and outside click', async () => {
    const user = userEvent.setup()
    useSettingsStore.setState({ advancedMode: true })

    render(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )

    await user.click(screen.getByText('Welcome Video.mp4'))
    const trigger = screen.getByTestId('media-audio-channels-button')
    expect(trigger).toBeInTheDocument()
    expect(screen.queryByTestId('media-channel-topology-panel')).not.toBeInTheDocument()

    await user.click(trigger)
    expect(screen.getByTestId('media-channel-topology-panel')).toBeInTheDocument()
    expect(screen.queryByTestId('channel-topology-inspecting-badge')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('channel-topology-close'))
    expect(screen.queryByTestId('media-channel-topology-panel')).not.toBeInTheDocument()

    await user.click(trigger)
    expect(screen.getByTestId('media-channel-topology-panel')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('media-channel-topology-panel')).not.toBeInTheDocument()

    await user.click(trigger)
    expect(screen.getByTestId('media-channel-topology-panel')).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByTestId('media-channel-topology-panel')).not.toBeInTheDocument()
  })

  it('shows Audio Channels trigger for >2 channel files even when advancedMode is false', async () => {
    const user = userEvent.setup()

    render(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )

    await user.click(screen.getByText('Multi Stem.wav'))
    expect(screen.getByTestId('media-audio-channels-button')).toBeInTheDocument()
    expect(screen.queryByTestId('media-channel-topology-panel')).not.toBeInTheDocument()
  })

  it('keeps Audio Channels popover open when changing channel role via portaled Select (UI-19)', async () => {
    const user = userEvent.setup()

    render(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )

    await user.click(screen.getByText('Multi Stem.wav'))
    await user.click(screen.getByTestId('media-audio-channels-button'))
    expect(screen.getByTestId('media-channel-topology-panel')).toBeInTheDocument()

    const roleTrigger = screen.getByRole('combobox', { name: 'Role for channel 1' })
    act(() => {
      roleTrigger.focus()
    })
    await user.keyboard('{Enter}')
    const clickOption = await screen.findByRole('option', { name: 'Click' })
    fireEvent.mouseDown(clickOption)
    await user.click(clickOption)

    expect(screen.getByTestId('media-channel-topology-panel')).toBeInTheDocument()
    expect(
      (window.api.media as unknown as { updateAudioChannel: jest.Mock }).updateAudioChannel
    ).toHaveBeenCalledWith('aud-multi', multiTopology.channels[0].id, { role: 'CLICK' })
  })

  it('places Root, subfolder indicator, Missing, New Folder, and Import File in Bar 1 and supports navigateUp/Root (UI-27)', async () => {
    const user = userEvent.setup()
    const navigateToFolder = jest.fn()
    const navigateUp = jest.fn()
    ;(
      window.api.media as unknown as { checkMissing: jest.Mock }
    ).checkMissing.mockResolvedValueOnce({
      success: true,
      data: { missingIds: ['m1', 'm2'] }
    })
    useMediaStore.setState({
      mediaList: [],
      folders: [],
      activeCategory: 'videos',
      currentFolderId: 'sub-1',
      breadcrumbs: [
        { id: null, name: 'Root' },
        { id: 'sub-1', name: 'Subfolder' }
      ],
      navigateToFolder,
      navigateUp
    } as never)

    const { rerender } = render(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )

    const videosTab = screen.getByRole('button', { name: 'Videos' })
    const upBtn = screen.getByRole('button', { name: 'Go up one folder' })
    const rootBtn = screen.getByRole('button', { name: 'Root' })
    const missingBtn = await screen.findByRole('button', { name: 'Missing (2)' })
    const newFolderBtn = screen.getByRole('button', { name: 'New Folder' })
    const importBtn = screen.getByRole('button', { name: 'Import File' })

    expect(videosTab).toHaveAttribute('title', 'Videos')
    expect(screen.getByTestId('media-current-folder')).toHaveTextContent('/ Subfolder')
    expect(videosTab.closest('div.border-b')).toBe(upBtn.closest('div.border-b'))
    expect(videosTab.closest('div.border-b')).toBe(rootBtn.closest('div.border-b'))
    expect(videosTab.closest('div.border-b')).toBe(missingBtn.closest('div.border-b'))
    expect(videosTab.closest('div.border-b')).toBe(newFolderBtn.closest('div.border-b'))
    expect(videosTab.closest('div.border-b')).toBe(importBtn.closest('div.border-b'))

    await user.click(upBtn)
    expect(navigateUp).toHaveBeenCalledTimes(1)

    await user.click(rootBtn)
    expect(navigateToFolder).toHaveBeenCalledWith(null, 'Root')

    act(() => {
      useMediaStore.setState({
        currentFolderId: null,
        breadcrumbs: [{ id: null, name: 'Root' }],
        recentUsed: [
          {
            id: 'recent-1',
            title: 'Recent Motion',
            filePath: '/tmp/recent.mp4',
            mediaType: 'video',
            folderId: null,
            duration: 12,
            width: 1920,
            height: 1080,
            createdAt: new Date('2026-01-01T00:00:00Z'),
            updatedAt: new Date('2026-01-01T00:00:00Z')
          }
        ]
      } as never)
    })
    rerender(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )
    expect(screen.getByRole('button', { name: 'Root' })).toBeDisabled()
    expect(screen.getByText('Quick Access')).toBeInTheDocument()

    act(() => {
      useMediaStore.setState({ activeCategory: 'recent' } as never)
    })
    rerender(
      <ToastProvider>
        <MediaBrowser {...baseProps} />
      </ToastProvider>
    )
    expect(screen.queryByRole('button', { name: 'Root' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'New Folder' })).toBeNull()
  })

  it('moves one set of keyboard actions to the active media header and preserves toggle focus', async () => {
    const user = userEvent.setup()
    const importFiles = jest.fn().mockResolvedValue(undefined)
    const original = useMediaStore.getState().importFiles
    Object.assign(window.api.media, {
      getFavorites: jest.fn().mockResolvedValue({ success: true, data: [stereoVideo] })
    })
    useMediaStore.setState({ importFiles, favoriteMedia: [stereoVideo] })
    const host = document.createElement('div')
    document.body.append(host)
    const panel = (target: HTMLElement | null): React.JSX.Element => (
      <ToastProvider>
        <MediaHeaderHost.Provider value={target}>
          <MediaBrowser {...baseProps} />
        </MediaHeaderHost.Provider>
      </ToastProvider>
    )
    const view = render(panel(host))
    try {
      const button = (name: string): HTMLElement => screen.getByRole('button', { name })
      expect(host).toContainElement(button('Import File'))
      button('Import File').focus()
      await user.keyboard('{Enter}')
      expect(importFiles).toHaveBeenCalledTimes(1)
      button('Quick Access').focus()
      await user.keyboard(' ')
      expect(button('Quick Access')).toHaveFocus()
      expect(button('Quick Access')).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Pinned')).toBeVisible()
      await user.keyboard('{Enter}')
      expect(screen.queryByText('Pinned')).toBeNull()
      button('New Folder').focus()
      await user.keyboard(' ')
      expect(screen.getByPlaceholderText('Folder Name')).toBeVisible()
      await user.keyboard('{Escape}')
      view.rerender(panel(null))
      expect(host).toBeEmptyDOMElement()
      expect(button('New Folder')).toBeVisible()
    } finally {
      view.unmount()
      host.remove()
      useMediaStore.setState({ importFiles: original })
    }
  })
})
