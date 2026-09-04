/**
 * @jest-environment jsdom
 *
 * VRS-273 — archiveStore maintenance action smoke.
 */

import { useArchiveStore } from '../../../src/renderer/src/stores/archiveStore'
import type {
  ArchiveIntegrityReport,
  ArchiveMaintenanceStatusRecord
} from '../../../src/shared/serviceArchive'

function makeReport(overrides: Partial<ArchiveIntegrityReport> = {}): ArchiveIntegrityReport {
  return {
    generatedAt: '2026-09-04T00:00:00.000Z',
    activeGenerationId: 'gen-1',
    chunkProfileVersion: 'archive-chunks-v1',
    profileVersion: 'v1.0.0',
    totals: {
      archivedServices: 1,
      chunks: 3,
      ftsRows: 3,
      orphanChunks: 0,
      orphanFtsRows: 0,
      missingServices: 0,
      staleChunks: 0,
      corruptChunks: 0,
      futureVersionChunks: 0
    },
    issues: [],
    limitations: [],
    ...overrides
  }
}

function makeRecord(
  overrides: Partial<ArchiveMaintenanceStatusRecord> = {}
): ArchiveMaintenanceStatusRecord {
  return {
    requestId: 'req-1',
    kind: 'full_rebuild',
    status: 'completed',
    reason: null,
    scope: null,
    checkpoint: null,
    progress: {
      processedRuns: 1,
      totalRuns: 1,
      processedSources: 6,
      totalSources: 6,
      chunksWritten: 3,
      phase: 'done'
    },
    createdAt: '2026-09-04T00:00:00.000Z',
    updatedAt: '2026-09-04T00:01:00.000Z',
    startedAt: '2026-09-04T00:00:01.000Z',
    completedAt: '2026-09-04T00:01:00.000Z',
    errorMessage: null,
    limitations: [],
    ...overrides
  }
}

function resetStore(): void {
  useArchiveStore.setState({
    services: [],
    servicesLoading: false,
    servicesError: null,
    selectedServiceRunId: null,
    selectedServiceDetail: null,
    selectedServiceLoading: false,
    selectedServiceError: null,
    searchText: '',
    searchFilters: { sourceKeys: [], dateFrom: null, dateTo: null },
    searchResult: null,
    searchHits: [],
    searchFacets: { sourceKey: [], serviceRunId: [] },
    searchLoading: false,
    searchError: null,
    searchAppending: false,
    searchRequestSeq: 0,
    indexChrome: {
      generationId: null,
      modelId: null,
      profileVersion: '',
      partial: null,
      postFiltered: false,
      jobs: [],
      auditReport: null,
      auditRunning: false,
      maintenance: null,
      maintenanceInFlight: false
    },
    selectedHitChunkId: null,
    pendingConfirmation: null,
    actionNotice: null,
    savedQueries: [],
    savedQueriesLoading: false,
    savedQueriesError: null,
    activeSavedQueryId: null,
    savedQueryDialogOpen: false,
    collections: [],
    collectionsLoading: false,
    collectionsError: null,
    selectedCollectionId: null,
    selectedCollection: null,
    selectedCollectionLoading: false,
    selectedCollectionError: null
  })
}

describe('archiveStore maintenance smoke (VRS-273)', () => {
  beforeEach(() => resetStore())
  afterEach(() => {
    ;(window as unknown as { api?: unknown }).api = undefined
  })

  it('runAudit populates the audit report and clears loading state', async () => {
    const report = makeReport({ totals: { ...makeReport().totals, orphanChunks: 2 } })
    ;(window as unknown as { api: Record<string, Record<string, unknown>> }).api = {
      serviceArchive: {
        audit: jest.fn(async () => ({ success: true, data: report })),
        listStatus: jest.fn(async () => ({ success: true, data: [] }))
      }
    }

    const ok = await useArchiveStore.getState().runAudit()
    expect(ok).toBe(true)
    const state = useArchiveStore.getState()
    expect(state.indexChrome.auditRunning).toBe(false)
    expect(state.indexChrome.auditReport?.totals.orphanChunks).toBe(2)
  })

  it('runMaintenance stores the returned record and refreshes index status', async () => {
    const record = makeRecord()
    const listStatus = jest.fn(async () => ({ success: true, data: [] }))
    ;(window as unknown as { api: Record<string, Record<string, unknown>> }).api = {
      serviceArchive: {
        maintain: jest.fn(async () => ({ success: true, data: record })),
        listStatus
      }
    }

    const returned = await useArchiveStore.getState().runMaintenance('full_rebuild', {
      requestId: 'req-1'
    })
    expect(returned?.status).toBe('completed')
    expect(useArchiveStore.getState().indexChrome.maintenance?.requestId).toBe('req-1')
    expect(listStatus).toHaveBeenCalled()
  })

  it('runMaintenance publishes an optimistic running record so Cancel is available mid-flight', async () => {
    let resolveMaintain!: (value: { success: true; data: ArchiveMaintenanceStatusRecord }) => void
    const maintainPromise = new Promise<{ success: true; data: ArchiveMaintenanceStatusRecord }>(
      (resolve) => {
        resolveMaintain = resolve
      }
    )
    ;(window as unknown as { api: Record<string, Record<string, unknown>> }).api = {
      serviceArchive: {
        maintain: jest.fn(() => maintainPromise),
        listStatus: jest.fn(async () => ({ success: true, data: [] }))
      }
    }

    const runPromise = useArchiveStore.getState().runMaintenance('full_rebuild', {
      requestId: 'req-optimistic'
    })
    // Before IPC resolves, chrome must already expose a running requestId for Cancel.
    await Promise.resolve()
    const mid = useArchiveStore.getState().indexChrome
    expect(mid.maintenanceInFlight).toBe(true)
    expect(mid.maintenance?.requestId).toBe('req-optimistic')
    expect(mid.maintenance?.status).toBe('running')

    resolveMaintain({ success: true, data: makeRecord({ requestId: 'req-optimistic' }) })
    await runPromise
    expect(useArchiveStore.getState().indexChrome.maintenance?.status).toBe('completed')
  })

  it('cancelMaintenance surfaces the cancel record without throwing', async () => {
    const record = makeRecord({ status: 'cancelled', errorMessage: 'cancelled' })
    ;(window as unknown as { api: Record<string, Record<string, unknown>> }).api = {
      serviceArchive: {
        cancelMaintenance: jest.fn(async () => ({
          success: true,
          data: { cancelled: true, record }
        }))
      }
    }
    const ok = await useArchiveStore.getState().cancelMaintenance('req-1')
    expect(ok).toBe(true)
    expect(useArchiveStore.getState().indexChrome.maintenance?.status).toBe('cancelled')
  })

  it('confirmPending routes maintenance-full-rebuild through runMaintenance', async () => {
    const record = makeRecord()
    ;(window as unknown as { api: Record<string, Record<string, unknown>> }).api = {
      serviceArchive: {
        maintain: jest.fn(async () => ({ success: true, data: record })),
        listStatus: jest.fn(async () => ({ success: true, data: [] }))
      }
    }
    useArchiveStore.getState().openConfirmation({
      kind: 'maintenance-full-rebuild',
      serviceRunId: 'archive',
      runLabel: 'Full archive rebuild',
      maintenanceKind: 'full_rebuild'
    })
    const ok = await useArchiveStore.getState().confirmPending()
    expect(ok).toBe(true)
    expect(useArchiveStore.getState().indexChrome.maintenance?.kind).toBe('full_rebuild')
    expect(useArchiveStore.getState().pendingConfirmation).toBeNull()
  })
})
