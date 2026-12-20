import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ArchiveWorkspace } from '../../../src/renderer/src/components/archive/ArchiveWorkspace'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { useArchiveStore } from '../../../src/renderer/src/stores/archiveStore'

describe('ArchiveWorkspace simplified layout (UI-09)', () => {
  beforeEach(() => {
    useSettingsStore.setState({ liveSuggestionDiagnosticsEnabled: false })
    ;(window as unknown as { api: unknown }).api = {
      archive: {
        listServices: jest.fn().mockResolvedValue({ success: true, data: [] }),
        listSavedQueries: jest.fn().mockResolvedValue({ success: true, data: [] }),
        listCollections: jest.fn().mockResolvedValue({ success: true, data: [] }),
        getIndexChrome: jest.fn().mockResolvedValue({
          success: true,
          data: {
            generationId: 1,
            modelId: 'minilm',
            profileVersion: 'v1',
            jobs: [],
            partial: null,
            auditReport: null,
            auditRunning: false,
            maintenance: null,
            maintenanceInFlight: false
          }
        })
      }
    }

    useArchiveStore.setState({
      services: [],
      servicesLoading: false,
      servicesError: null,
      searchText: '',
      searchFilters: { sourceKeys: [], dateFrom: null, dateTo: null },
      searchHits: [],
      searchFacets: { sourceKey: [], serviceRunId: [] },
      searchLoading: false,
      searchAppending: false,
      searchError: null,
      hasNextPage: false,
      selectedHitChunkId: null,
      selectedServiceRunId: null,
      selectedServiceDetail: null,
      selectedServiceLoading: false,
      selectedServiceError: null,
      savedQueries: [],
      collections: [],
      pendingConfirmation: null,
      reconcileIndex: jest.fn().mockResolvedValue(undefined),
      runAudit: jest.fn().mockResolvedValue(undefined),
      refreshBrowse: jest.fn().mockResolvedValue(undefined)
    } as never)
  })

  it('keeps filters, Saved & Collections, and maintenance buttons collapsed by default', () => {
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    expect(screen.getByTestId('archive-search-bar')).toBeInTheDocument()
    expect(screen.queryByTestId('archive-filters-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('archive-workspace-side-panels')).not.toBeInTheDocument()
    expect(screen.queryByTestId('archive-reconcile')).not.toBeInTheDocument()
    expect(screen.queryByTestId('archive-full-rebuild')).not.toBeInTheDocument()
    expect(screen.queryByTestId('archive-maintenance-menu')).toBeNull()
  })

  it('toggles filters with date presets, shows active filter count badge, and toggles Saved & Collections drawer', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    await user.click(screen.getByTestId('archive-filters-toggle'))
    expect(screen.getByTestId('archive-filters-panel')).toBeInTheDocument()

    await user.click(screen.getByTestId('archive-date-preset-7d'))
    expect(useArchiveStore.getState().searchFilters.dateFrom).toBeTruthy()
    expect(useArchiveStore.getState().searchFilters.dateTo).toBeTruthy()

    await user.click(screen.getByTestId('archive-filters-toggle'))
    expect(screen.queryByTestId('archive-filters-panel')).not.toBeInTheDocument()
    expect(screen.getByTestId('archive-filters-badge')).toHaveTextContent('1')

    await user.click(screen.getByTestId('archive-side-panels-toggle'))
    expect(screen.getByTestId('archive-workspace-side-panels')).toBeInTheDocument()
  })

  it('opens maintenance overflow menu and triggers reconcile/audit actions', async () => {
    const user = userEvent.setup()
    const reconcileIndex = jest.fn().mockResolvedValue(undefined)
    useArchiveStore.setState({ reconcileIndex } as never)

    useSettingsStore.setState({ liveSuggestionDiagnosticsEnabled: true })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await user.click(screen.getByTestId('archive-maintenance-menu'))
    await user.click(screen.getByText('Reconcile index'))
    expect(reconcileIndex).toHaveBeenCalledTimes(1)
  })
})
