/**
 * @jest-environment jsdom
 *
 * VRS-272 — archive store: saved queries + collections + collection export.
 */

import { useArchiveStore } from '../../../src/renderer/src/stores/archiveStore'
import type {
  ArchiveCollection,
  ArchiveCollectionItem,
  SavedArchiveQuery
} from '../../../src/shared/serviceArchive'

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

function makeSavedQuery(overrides?: Partial<SavedArchiveQuery>): SavedArchiveQuery {
  return {
    id: 'q-1',
    schemaVersion: 1,
    name: 'Weekly research',
    text: 'grace',
    filters: { sourceKeys: ['transcript'] },
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
    ...overrides
  }
}

function makeCollection(overrides?: Partial<ArchiveCollection>): ArchiveCollection {
  return {
    id: 'col-1',
    schemaVersion: 1,
    name: 'Sunday research',
    description: null,
    itemCount: 0,
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
    ...overrides
  }
}

function makeCollectionItem(): ArchiveCollectionItem {
  return {
    id: 'item-1',
    collectionId: 'col-1',
    ref: { kind: 'transcript_segment', id: 'seg-1' },
    manualNote: null,
    sortOrder: 10,
    addedAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z'
  }
}

type ApiHandlers = Record<string, jest.Mock>

function installApi(handlers: ApiHandlers): void {
  const defaults: Record<string, jest.Mock> = {
    listServices: jest.fn(async () => ({ success: true, data: [] })),
    getService: jest.fn(async () => ({ success: true, data: null })),
    search: jest.fn(async () => ({
      success: true,
      data: {
        query: '',
        filters: {},
        generationId: null,
        modelId: null,
        profileVersion: 'archive-profile-v1',
        hits: [],
        facets: { sourceKey: [], serviceRunId: [] },
        partial: {
          semantic: false,
          semanticOutcome: 'included',
          exactMatrixSkipped: false,
          postFiltered: false
        },
        nextCursor: null,
        exactMatrixConsulted: true,
        semanticAttempted: true
      }
    })),
    listStatus: jest.fn(async () => ({ success: true, data: [] })),
    listSavedQueries: jest.fn(async () => ({ success: true, data: [] })),
    createSavedQuery: jest.fn(async () => ({ success: true, data: makeSavedQuery() })),
    reopenSavedQuery: jest.fn(async () => ({
      success: true,
      data: {
        ok: true,
        value: { text: 'grace', filters: { sourceKeys: ['transcript'] } },
        savedQueryId: 'q-1'
      }
    })),
    deleteSavedQuery: jest.fn(async () => ({ success: true, data: { deleted: true } })),
    listCollections: jest.fn(async () => ({ success: true, data: [] })),
    getCollection: jest.fn(async () => ({
      success: true,
      data: { collection: makeCollection(), items: [] }
    })),
    createCollection: jest.fn(async () => ({ success: true, data: makeCollection() })),
    updateCollection: jest.fn(async () => ({ success: true, data: makeCollection() })),
    deleteCollection: jest.fn(async () => ({ success: true, data: { deleted: true } })),
    addCollectionItem: jest.fn(async () => ({
      success: true,
      data: { status: 'added', item: makeCollectionItem() }
    })),
    updateCollectionItem: jest.fn(async () => ({
      success: true,
      data: makeCollectionItem()
    })),
    removeCollectionItem: jest.fn(async () => ({ success: true, data: { removed: true } })),
    reorderCollection: jest.fn(async () => ({ success: true, data: [] })),
    exportCollection: jest.fn(async () => ({
      success: true,
      data: {
        filename: 'archive-collection-x-reference-only.md',
        mimeType: 'text/markdown',
        contents: '# collection',
        missingRefCount: 0,
        privateTextRedacted: 0,
        manifest: { schemaVersion: 1 }
      }
    }))
  }
  ;(window as unknown as { api: Record<string, unknown> }).api = {
    serviceArchive: { ...defaults, ...handlers }
  }
}

beforeEach(() => {
  resetStore()
  // jsdom lacks URL.createObjectURL/revokeObjectURL; shim so download probes succeed.
  if (typeof URL.createObjectURL !== 'function') {
    Object.assign(URL, {
      createObjectURL: () => 'blob:mock',
      revokeObjectURL: () => undefined
    })
  }
})

afterEach(() => {
  ;(window as unknown as { api?: unknown }).api = undefined
})

describe('archiveStore saved queries (VRS-272)', () => {
  it('createSavedQuery sends current search state and refreshes the list', async () => {
    const created = makeSavedQuery({ name: 'A' })
    const createMock = jest.fn(async () => ({ success: true, data: created }))
    const listMock = jest.fn(async () => ({ success: true, data: [created] }))
    installApi({ createSavedQuery: createMock, listSavedQueries: listMock })

    useArchiveStore.setState({
      searchText: 'grace',
      searchFilters: { sourceKeys: ['transcript'], dateFrom: null, dateTo: null }
    })
    const result = await useArchiveStore.getState().createSavedQuery('A')
    expect(result?.id).toBe(created.id)
    expect(createMock).toHaveBeenCalledWith({
      name: 'A',
      text: 'grace',
      filters: { sourceKeys: ['transcript'], dateFrom: undefined, dateTo: undefined }
    })
    expect(listMock).toHaveBeenCalled()
    expect(useArchiveStore.getState().activeSavedQueryId).toBe(created.id)
  })

  it('applySavedQuery loads inputs into search state and runs the search', async () => {
    const searchMock = jest.fn(async () => ({
      success: true,
      data: {
        query: 'grace',
        filters: { sourceKeys: ['transcript'] },
        generationId: null,
        modelId: null,
        profileVersion: 'archive-profile-v1',
        hits: [],
        facets: { sourceKey: [], serviceRunId: [] },
        partial: {
          semantic: false,
          semanticOutcome: 'included',
          exactMatrixSkipped: false,
          postFiltered: false
        },
        nextCursor: null,
        exactMatrixConsulted: true,
        semanticAttempted: true
      }
    }))
    installApi({ search: searchMock })
    const ok = await useArchiveStore.getState().applySavedQuery('q-1')
    expect(ok).toBe(true)
    expect(useArchiveStore.getState().searchText).toBe('grace')
    expect(useArchiveStore.getState().searchFilters.sourceKeys).toEqual(['transcript'])
    expect(useArchiveStore.getState().activeSavedQueryId).toBe('q-1')
    expect(searchMock).toHaveBeenCalled()
  })

  it('applySavedQuery reports incompatible schema versions verbatim', async () => {
    installApi({
      reopenSavedQuery: jest.fn(async () => ({
        success: true,
        data: {
          ok: false,
          code: 'incompatible_version',
          message: 'schemaVersion 99 is not supported',
          savedQueryId: 'q-9'
        }
      }))
    })
    const ok = await useArchiveStore.getState().applySavedQuery('q-9')
    expect(ok).toBe(false)
    const notice = useArchiveStore.getState().actionNotice
    expect(notice?.tone).toBe('danger')
    expect(notice?.message).toMatch(/incompatible/i)
  })
})

describe('archiveStore collections + export (VRS-272)', () => {
  it('reference-only export streams contents through the IPC and reports success', async () => {
    const exportMock = jest.fn(async () => ({
      success: true,
      data: {
        filename: 'archive-collection-x-reference-only.md',
        mimeType: 'text/markdown',
        contents: '# collection',
        missingRefCount: 0,
        privateTextRedacted: 0,
        manifest: { schemaVersion: 1 }
      }
    }))
    installApi({ exportCollection: exportMock })
    const ok = await useArchiveStore.getState().exportCollectionMarkdown('col-1', 'reference_only')
    // jsdom `click` on an anchor should return true without throwing.
    expect(ok).toBe(true)
    expect(exportMock).toHaveBeenCalledWith({
      collectionId: 'col-1',
      format: 'markdown',
      scope: 'reference_only',
      savedQueryId: null
    })
  })

  it('self-contained export opens the confirm dialog rather than running immediately', async () => {
    const exportMock = jest.fn(async () => ({
      success: true,
      data: {
        filename: 'x.md',
        mimeType: 'text/markdown',
        contents: '',
        missingRefCount: 0,
        privateTextRedacted: 0,
        manifest: {}
      }
    }))
    installApi({ exportCollection: exportMock })
    useArchiveStore.setState({ collections: [makeCollection({ id: 'col-1', name: 'A' })] })
    const ok = await useArchiveStore.getState().exportCollectionMarkdown('col-1', 'self_contained')
    expect(ok).toBe(true)
    // IPC not invoked yet — waits on the confirm dialog.
    expect(exportMock).not.toHaveBeenCalled()
    const pending = useArchiveStore.getState().pendingConfirmation
    expect(pending?.kind).toBe('export-collection-self-contained')
    expect(pending?.collectionId).toBe('col-1')
    expect(pending?.exportFormat).toBe('markdown')

    await useArchiveStore.getState().confirmPending()
    expect(exportMock).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'self_contained', format: 'markdown' })
    )
  })

  it('addRefToCollection surfaces already_present as an info notice', async () => {
    installApi({
      addCollectionItem: jest.fn(async () => ({
        success: true,
        data: { status: 'already_present', item: makeCollectionItem() }
      }))
    })
    const outcome = await useArchiveStore.getState().addRefToCollection({
      collectionId: 'col-1',
      ref: { kind: 'transcript_segment', id: 'seg-1' }
    })
    expect(outcome).toBe('already_present')
    expect(useArchiveStore.getState().actionNotice?.tone).toBe('info')
  })
})
