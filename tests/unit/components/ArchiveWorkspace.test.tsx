import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../../../src/renderer/src/components/ui'
import { ArchiveWorkspace } from '../../../src/renderer/src/components/archive/ArchiveWorkspace'
import { useArchiveStore } from '../../../src/renderer/src/stores/archiveStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type { ArchivedServiceSummary } from '../../../src/shared/serviceArchive'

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
    expect(screen.queryByTestId('service-inspector-pane')).not.toBeInTheDocument()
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
