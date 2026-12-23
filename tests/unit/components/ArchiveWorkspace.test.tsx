import { useElementWidth } from '../../../src/renderer/src/hooks/useElementWidth'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../../../src/renderer/src/components/ui'
import { ServiceAudioPlayer } from '../../../src/renderer/src/components/archive/ServiceAudioPlayer'
import { ArchiveWorkspace } from '../../../src/renderer/src/components/archive/ArchiveWorkspace'
import { useArchiveStore } from '../../../src/renderer/src/stores/archiveStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type { ArchivedServiceSummary } from '../../../src/shared/serviceArchive'

jest.mock('../../../src/renderer/src/hooks/useElementWidth', () => ({
  useElementWidth: jest.fn(() => 1200)
}))

const SAMPLE_SERVICE: ArchivedServiceSummary = {
  serviceRunId: 'run-1',
  lifecycleState: 'FINALIZED',
  deletionGeneration: 0,
  archivedAt: '2026-12-21T16:40:00.000Z',
  finalizedAt: '2026-12-21T16:40:00.000Z',
  reopenedAt: null,
  retentionMode: 'SAVE_LOCAL',
  allowsDurableArchive: true,
  tombstonedAt: null,
  mayIndex: true,
  mayExport: true,
  title: 'Sunday Service',
  startedAt: '2026-12-21T15:32:00.000Z',
  endedAt: '2026-12-21T16:37:00.000Z',
  runStatus: 'ENDED',
  series: 'Foundations',
  serviceType: 'Sunday Service'
}

describe('ArchiveWorkspace unified 3-zone workspace (VRS-423)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(useElementWidth).mockReturnValue(1200)
    useArchiveStore.setState({
      services: [SAMPLE_SERVICE],
      servicesLoading: false,
      servicesError: null,
      selectedServiceRunId: 'run-1',
      searchHits: [],
      pendingConfirmation: null,
      actionNotice: null,
      refreshBrowse: jest.fn().mockResolvedValue(undefined),
      selectService: jest.fn().mockResolvedValue(undefined),
      runSearch: jest.fn().mockResolvedValue(undefined),
      clearSearch: jest.fn()
    })
    useSettingsStore.setState({
      reviewMarkers: {},
      reviewMarkerNotes: {},
      customHotwords: ''
    })
    const w = window as unknown as { api?: Record<string, unknown> }
    w.api = {
      structuredGeneration: {
        listModels: jest.fn().mockResolvedValue({ success: true, data: { activeModelId: null } })
      },
      serviceEvents: {
        list: jest.fn().mockResolvedValue({ success: true, data: [] })
      },
      serviceNotes: {
        getCurrent: jest.fn().mockResolvedValue({ success: true, data: null }),
        getAccepted: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceTranscript: {
        getSessionForRun: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceTimeline: { getCurrent: jest.fn().mockResolvedValue({ success: true, data: null }) },
      servicePlanAlignment: {
        getCurrent: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceTopicDetection: {
        getCurrent: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceFacts: { getCurrent: jest.fn().mockResolvedValue({ success: true, data: null }) },
      speakerIdentity: {
        getReviewBundle: jest.fn().mockResolvedValue({ success: true, data: null })
      }
    }
  })

  it('renders unified 3-zone layout without removed legacy chrome or epistemic badges', () => {
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    expect(screen.getByTestId('archive-workspace')).toBeInTheDocument()
    expect(screen.getByTestId('archive-sidebar')).toBeInTheDocument()
    expect(screen.getByTestId('service-header-bar')).toBeInTheDocument()
    expect(screen.getByTestId('service-inspector-pane')).toBeInTheDocument()
    expect(screen.getByTestId('service-title-heading')).toHaveTextContent('Sunday Service')
    expect(screen.getByTestId('copy-recap-button')).toBeInTheDocument()

    // Legacy removed chrome must be gone
    expect(screen.queryByText(/Saved & Collections/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Analysis & notes/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Retention off/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/FACTUAL/i)).not.toBeInTheDocument()
  })

  it('pauses hidden review audio without resetting its position', () => {
    const player = (hidden: boolean): React.JSX.Element => (
      <ServiceAudioPlayer
        playbackUri="test.mp3"
        hidden={hidden}
        seekSeconds={null}
        seekRequestId={0}
      />
    )
    const { container, rerender } = render(player(false))
    const audio = container.querySelector('audio')!
    Object.defineProperty(audio, 'paused', { value: false })
    audio.pause = jest.fn()
    audio.currentTime = 12
    rerender(player(true))
    expect(audio.pause).toHaveBeenCalledTimes(1)
    rerender(player(false))
    expect(container.querySelector('audio')).toBe(audio)
    expect(audio.currentTime).toBe(12)
  })

  it('switches compact panes and restores the independent wide layout without remounting playback or inspector', async () => {
    const user = userEvent.setup()
    const view = (): React.JSX.Element => (
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    const { rerender } = render(view())
    const player = screen.getByTestId('service-audio-player-empty')
    const inspector = screen.getByTestId('service-inspector-pane')
    await user.click(screen.getByTestId('archive-toggle-left'))
    await user.click(screen.getByTestId('archive-toggle-right'))
    jest.mocked(useElementWidth).mockReturnValue(456)
    rerender(view())
    expect(screen.getByTestId('archive-sidebar')).toBeVisible()
    expect(player.closest('.hidden')).not.toBeNull()
    await user.click(screen.getByTestId('archive-service-row'))
    expect(screen.getByRole('radio', { name: 'Transcript' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    expect(screen.getByTestId('service-audio-player-empty')).toBe(player)
    await user.click(screen.getByRole('radio', { name: 'Inspector' }))
    expect(screen.getByTestId('service-inspector-pane')).toBe(inspector)
    jest.mocked(useElementWidth).mockReturnValue(1200)
    rerender(view())
    expect(screen.queryByTestId('archive-sidebar')).toBeNull()
    expect(screen.getByTestId('service-audio-player-empty')).toBe(player)
    expect(screen.getByTestId('service-inspector-pane')).toBe(inspector)
  })

  it('opens the saved transcript marker even without a recording', async () => {
    jest.mocked(useElementWidth).mockReturnValue(456)
    useSettingsStore.setState({ reviewMarkers: { 'run-1': ['seg-1'] } })
    Object.assign(window.api.serviceTranscript, {
      getSessionForRun: jest.fn().mockResolvedValue({ success: true, data: { id: 'session' } }),
      listSegments: jest.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'seg-1', sequence: 1, text: 'Saved moment', startServiceUs: 1000000 }]
      })
    })
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await user.click(screen.getByRole('radio', { name: 'Transcript' }))
    const search = await screen.findByPlaceholderText('Find in transcript…')
    const jump = jest.fn()
    const previous = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = jump
    try {
      for (const filter of ['missing', 'Saved', 'missing']) {
        await user.clear(search)
        await user.type(search, filter)
        expect(search).toHaveValue(filter)
        if (filter === 'missing') expect(screen.queryByTestId('transcript-segment-row')).toBeNull()
        await user.click(screen.getByRole('radio', { name: 'Inspector' }))
        await user.click(await screen.findByText('Markers (1)'))
        jump.mockClear()
        await user.click(
          within(screen.getByTestId('marker-item')).getByRole('button', { name: '00:01' })
        )
        expect(screen.getByRole('radio', { name: 'Transcript' })).toHaveAttribute(
          'aria-checked',
          'true'
        )
        expect(search).toHaveValue(filter === 'missing' ? '' : filter)
        expect(screen.getByTestId('transcript-segment-row').closest('.hidden')).toBeNull()
        expect(jump).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
      }
    } finally {
      HTMLElement.prototype.scrollIntoView = previous
    }
  })

  it('disables timestamp navigation when the service has no recording', async () => {
    jest.mocked(useElementWidth).mockReturnValue(456)
    const user = userEvent.setup()
    jest.mocked(window.api.serviceEvents.list).mockResolvedValue({
      success: true,
      data: [
        {
          eventType: 'AGENDA_ITEM_DISPLAYED',
          id: 'evt',
          startMs: 1500,
          payload: { itemType: 'song', title: 'Opening hymn', itemId: 'song' }
        }
      ]
    } as Awaited<ReturnType<typeof window.api.serviceEvents.list>>)
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await user.click(screen.getByRole('radio', { name: 'Inspector' }))
    expect(await screen.findByRole('button', { name: /Opening hymn/ })).toBeDisabled()
  })

  it('leaves the list reachable without a selection', () => {
    jest.mocked(useElementWidth).mockReturnValue(659)
    useArchiveStore.setState({ services: [], selectedServiceRunId: null })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    expect(screen.getByTestId('archive-sidebar')).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Transcript' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Inspector' })).toBeDisabled()
  })

  it('collapses left and right panes independently and hides Find in transcript when empty', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    expect(screen.queryByTestId('transcript-search-input')).not.toBeInTheDocument()
    expect(screen.getByTestId('transcript-empty-state')).toBeInTheDocument()

    await user.click(screen.getByTestId('archive-toggle-left'))
    expect(screen.queryByTestId('archive-sidebar')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('archive-toggle-right'))
    expect(screen.getByTestId('service-inspector-pane').closest('.hidden')).not.toBeNull()
  })

  it('shows strict SLM gate in Summary tab and routes to AI Settings when clicked', async () => {
    const user = userEvent.setup()
    const onOpenSettings = jest.fn()
    render(
      <ToastProvider>
        <ArchiveWorkspace onOpenSettings={onOpenSettings} />
      </ToastProvider>
    )

    await user.click(screen.getByTestId('inspector-tab-summary'))
    await waitFor(() => {
      expect(screen.getByTestId('summary-slm-required')).toBeInTheDocument()
    })
    await user.click(screen.getByTestId('summary-open-ai-settings'))
    expect(onOpenSettings).toHaveBeenCalledWith('ai')
  })

  it('closes Export menu on Escape and disables raw transcript exports when empty', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    await user.click(screen.getByTestId('service-export-menu-trigger'))
    expect(screen.getByTestId('service-export-menu')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Raw Transcript (Markdown)' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Raw Transcript (JSON)' })).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('service-export-menu')).not.toBeInTheDocument()
  })

  it('keeps the sidebar mounted while searching and toggles filter panel', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    await user.type(screen.getByTestId('archive-search-input'), 'Sun')
    expect(screen.getByTestId('archive-sidebar')).toBeInTheDocument()

    await user.click(screen.getByTestId('archive-filters-toggle'))
    expect(screen.getByLabelText('Filter from date')).toBeInTheDocument()
  })
})
