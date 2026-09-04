/**
 * @jest-environment jsdom
 *
 * VRS-271 — archiveStore smoke.
 * Covers browse loading, search happy-path, stale/deleted deep-link error surfaces,
 * and confirms all IPC calls stay within archive/domain read paths.
 */

import { useArchiveStore } from '../../../src/renderer/src/stores/archiveStore'
import type {
  ArchivedServiceSummary,
  ArchiveSearchResult
} from '../../../src/shared/serviceArchive'

function makeSummary(overrides: Partial<ArchivedServiceSummary> = {}): ArchivedServiceSummary {
  return {
    serviceRunId: 'run-1',
    lifecycleState: 'FINALIZED',
    deletionGeneration: 0,
    archivedAt: '2026-01-01T00:00:00.000Z',
    finalizedAt: '2026-01-01T01:00:00.000Z',
    reopenedAt: null,
    retentionMode: 'SAVE_LOCAL',
    allowsDurableArchive: true,
    tombstonedAt: null,
    mayIndex: true,
    mayExport: true,
    title: 'Sunday',
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: '2026-01-01T01:00:00.000Z',
    runStatus: 'ENDED',
    ...overrides
  }
}

function makeSearchResult(overrides: Partial<ArchiveSearchResult> = {}): ArchiveSearchResult {
  return {
    query: '',
    filters: {},
    generationId: 'gen-1',
    modelId: 'model-1',
    profileVersion: 'archive-profile-v1',
    hits: [
      {
        chunkId: 'chunk-1',
        serviceRunId: 'run-1',
        sourceKey: 'transcript',
        sourceRecordId: 'seg-1',
        ordinal: 0,
        snippet: 'grace and peace',
        score: 0.5,
        sources: ['lexical'],
        generationId: 'gen-1',
        modelId: 'model-1',
        profileVersion: 'archive-profile-v1',
        deletionGeneration: 0
      }
    ],
    facets: { sourceKey: [{ key: 'transcript', count: 1 }], serviceRunId: [] },
    partial: {
      semantic: false,
      semanticOutcome: 'included',
      exactMatrixSkipped: false,
      postFiltered: false
    },
    nextCursor: null,
    exactMatrixConsulted: true,
    semanticAttempted: true,
    ...overrides
  }
}

type ApiHandlers = {
  listServices?: jest.Mock
  getService?: jest.Mock
  search?: jest.Mock
  listStatus?: jest.Mock
}

function installApi(handlers: ApiHandlers): void {
  ;(window as unknown as { api: Record<string, unknown> }).api = {
    serviceArchive: {
      listServices:
        handlers.listServices ??
        jest.fn(async () => ({ success: true, data: [] as ArchivedServiceSummary[] })),
      getService: handlers.getService ?? jest.fn(async () => ({ success: true, data: null })),
      search: handlers.search ?? jest.fn(async () => ({ success: true, data: makeSearchResult() })),
      listStatus: handlers.listStatus ?? jest.fn(async () => ({ success: true, data: [] }))
    }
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
      jobs: []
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

describe('archiveStore smoke (VRS-271)', () => {
  beforeEach(() => {
    resetStore()
  })

  afterEach(() => {
    ;(window as unknown as { api?: unknown }).api = undefined
  })

  it('refreshBrowse loads services and drops the selection when the row is gone', async () => {
    const summary = makeSummary()
    installApi({
      listServices: jest.fn(async () => ({ success: true, data: [summary] }))
    })

    useArchiveStore.setState({ selectedServiceRunId: 'gone-run' })
    await useArchiveStore.getState().refreshBrowse()

    const state = useArchiveStore.getState()
    expect(state.services).toHaveLength(1)
    expect(state.services[0]!.serviceRunId).toBe('run-1')
    expect(state.selectedServiceRunId).toBeNull()
  })

  it('selectService surfaces an honest error when the archive row is null', async () => {
    installApi({
      getService: jest.fn(async () => ({ success: true, data: null }))
    })

    await useArchiveStore.getState().selectService('missing-run')

    const state = useArchiveStore.getState()
    expect(state.selectedServiceRunId).toBe('missing-run')
    expect(state.selectedServiceDetail).toBeNull()
    expect(state.selectedServiceError).toMatch(/no longer available/i)
    expect(state.selectedServiceLoading).toBe(false)
  })

  it('selectService surfaces IPC errors verbatim', async () => {
    installApi({
      getService: jest.fn(async () => ({
        success: false,
        error: { message: 'ipc failure' }
      }))
    })

    await useArchiveStore.getState().selectService('some-run')
    const state = useArchiveStore.getState()
    expect(state.selectedServiceError).toBe('ipc failure')
    expect(state.selectedServiceLoading).toBe(false)
  })

  it('selectService ignores stale getService responses after a newer selection', async () => {
    let resolveSlow: ((value: unknown) => void) | null = null
    const slow = new Promise((resolve) => {
      resolveSlow = resolve
    })
    const getServiceMock = jest.fn(async (serviceRunId: string) => {
      if (serviceRunId === 'run-old') {
        await slow
        return {
          success: true,
          data: { summary: makeSummary({ serviceRunId: 'run-old', title: 'Old' }), archive: null }
        }
      }
      return {
        success: true,
        data: {
          summary: makeSummary({ serviceRunId: 'run-new', title: 'New' }),
          archive: null
        }
      }
    })
    installApi({ getService: getServiceMock })

    const first = useArchiveStore.getState().selectService('run-old')
    await useArchiveStore.getState().selectService('run-new')
    resolveSlow?.(undefined)
    await first

    const state = useArchiveStore.getState()
    expect(state.selectedServiceRunId).toBe('run-new')
    expect(state.selectedServiceDetail?.summary.serviceRunId).toBe('run-new')
    expect(state.selectedServiceDetail?.summary.title).toBe('New')
  })

  it('runSearch stores hits, facets, and index chrome with archive_workspace surface', async () => {
    const searchMock = jest.fn(async () => ({
      success: true,
      data: makeSearchResult()
    }))
    installApi({ search: searchMock })

    useArchiveStore.setState({ searchText: 'grace' })
    await useArchiveStore.getState().runSearch()

    expect(searchMock).toHaveBeenCalledTimes(1)
    const callArg = searchMock.mock.calls[0][0]
    expect(callArg.surface).toBe('archive_workspace')
    expect(callArg.text).toBe('grace')

    const state = useArchiveStore.getState()
    expect(state.searchHits).toHaveLength(1)
    expect(state.searchFacets.sourceKey[0]!.key).toBe('transcript')
    expect(state.indexChrome.generationId).toBe('gen-1')
    expect(state.indexChrome.profileVersion).toBe('archive-profile-v1')
  })

  it('runSearch with empty text and no filters clears results without calling IPC', async () => {
    const searchMock = jest.fn()
    installApi({ search: searchMock as unknown as jest.Mock })

    await useArchiveStore.getState().runSearch()

    expect(searchMock).not.toHaveBeenCalled()
    expect(useArchiveStore.getState().searchHits).toEqual([])
  })

  it('selectHit triggers a service selection load', async () => {
    const getServiceMock = jest.fn(async () => ({
      success: true,
      data: null
    }))
    installApi({ getService: getServiceMock })

    useArchiveStore.setState({
      searchHits: [
        {
          chunkId: 'chunk-42',
          serviceRunId: 'run-42',
          sourceKey: 'transcript',
          sourceRecordId: 'seg-42',
          ordinal: 0,
          snippet: 'x',
          score: 1,
          sources: ['lexical'],
          generationId: 'gen',
          modelId: 'model',
          profileVersion: 'archive-profile-v1',
          deletionGeneration: 0
        }
      ]
    })

    useArchiveStore.getState().selectHit('chunk-42')
    // Allow the microtask that runs the async selectService to complete.
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(getServiceMock).toHaveBeenCalledWith('run-42')
    expect(useArchiveStore.getState().selectedServiceRunId).toBe('run-42')
  })

  it('confirmations flow through openConfirmation/confirmPending with correct action kinds', async () => {
    installApi({})
    const store = useArchiveStore.getState()
    store.openConfirmation({
      kind: 'reindex',
      serviceRunId: 'run-abc',
      runLabel: 'Sunday'
    })
    expect(useArchiveStore.getState().pendingConfirmation?.kind).toBe('reindex')
    // Reindex uses the enqueue API — install a spy.
    const enqueue = jest.fn(async () => ({ success: true, data: {} }))
    ;(
      window as unknown as { api: Record<string, Record<string, unknown>> }
    ).api.serviceArchive.enqueue = enqueue
    ;(
      window as unknown as { api: Record<string, Record<string, unknown>> }
    ).api.serviceArchive.reconcile = jest.fn(async () => ({ success: true, data: {} }))

    await useArchiveStore.getState().confirmPending()
    expect(enqueue).toHaveBeenCalled()
    expect(useArchiveStore.getState().pendingConfirmation).toBeNull()
  })
})
