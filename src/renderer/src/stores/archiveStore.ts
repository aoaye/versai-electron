/**
 * Archive workspace state (VRS-271).
 *
 * Session-only browse/search state for the local service archive. This store
 * NEVER mutates Preview, Live, presentation, output, slide, or service-flow
 * stores. It only reads from and writes to archive-specific IPC (VRS-269/VRS-270)
 * plus the domain export/delete APIs already used by Service Review.
 *
 * The Archive workspace lives beside Preview/Live and must not disturb them —
 * opening a service, refining search, or running a reindex is a purely
 * inspection-level activity. Anyone modifying this file must keep it that way
 * (see `tests/unit/serviceArchive/archiveLiveMutationInvariant.test.ts`).
 */

import { create } from 'zustand'
import type {
  ArchivedServiceSummary,
  ArchiveSearchFacetBucket,
  ArchiveSearchFilters,
  ArchiveSearchHit,
  ArchiveSearchPartialState,
  ArchiveSearchResult,
  ArchiveSourceKey
} from '../../../shared/serviceArchive'
import { ARCHIVE_SOURCE_KEYS } from '../../../shared/serviceArchive'
import type {
  VersaiServiceArchiveJob,
  VersaiServiceArchiveServiceDetail
} from '../../../shared/ipc/versaiApi'

const DEFAULT_PAGE_LIMIT = 20

export interface ArchiveSearchDraftFilters {
  sourceKeys: ArchiveSourceKey[]
  dateFrom: string | null
  dateTo: string | null
}

function emptyDraftFilters(): ArchiveSearchDraftFilters {
  return { sourceKeys: [], dateFrom: null, dateTo: null }
}

function draftToApiFilters(draft: ArchiveSearchDraftFilters): ArchiveSearchFilters {
  return {
    sourceKeys: draft.sourceKeys.length > 0 ? [...draft.sourceKeys] : undefined,
    dateFrom: draft.dateFrom ?? undefined,
    dateTo: draft.dateTo ?? undefined
  }
}

export type ArchiveActionKind = 'delete' | 'export-md' | 'export-json' | 'reindex'

export interface ArchiveConfirmation {
  kind: ArchiveActionKind
  serviceRunId: string
  runLabel: string
  sourceKeys?: readonly ArchiveSourceKey[]
}

export interface ArchiveIndexChrome {
  generationId: string | null
  modelId: string | null
  profileVersion: string
  partial: ArchiveSearchPartialState | null
  postFiltered: boolean
  jobs: VersaiServiceArchiveJob[]
}

export interface ArchiveStoreState {
  /** Bounded browse projection. */
  services: ArchivedServiceSummary[]
  servicesLoading: boolean
  servicesError: string | null

  /** Selected serviceRunId in the browse column. */
  selectedServiceRunId: string | null
  selectedServiceDetail: VersaiServiceArchiveServiceDetail | null
  selectedServiceLoading: boolean
  selectedServiceError: string | null

  /** Free-text search draft — session state only. */
  searchText: string
  searchFilters: ArchiveSearchDraftFilters

  /** Latest search result payload. */
  searchResult: ArchiveSearchResult | null
  searchHits: ArchiveSearchHit[]
  searchFacets: {
    sourceKey: readonly ArchiveSearchFacetBucket[]
    serviceRunId: readonly ArchiveSearchFacetBucket[]
  }
  searchLoading: boolean
  searchError: string | null
  searchAppending: boolean
  /** Monotonic id — later results with a stale id are dropped. */
  searchRequestSeq: number

  /** Index chrome: generation / partial / job status. */
  indexChrome: ArchiveIndexChrome

  /** Selected hit in the results column. */
  selectedHitChunkId: string | null

  /** Pending confirm dialog for delete/export/reindex. */
  pendingConfirmation: ArchiveConfirmation | null

  /** Latest transient action feedback (success/error). Cleared by the UI. */
  actionNotice: { message: string; tone: 'success' | 'danger' | 'info' } | null

  /* -------------------------- Actions -------------------------- */
  refreshBrowse: () => Promise<void>
  selectService: (serviceRunId: string | null) => Promise<void>
  clearSelection: () => void

  setSearchText: (text: string) => void
  setSearchFilter: <K extends keyof ArchiveSearchDraftFilters>(
    key: K,
    value: ArchiveSearchDraftFilters[K]
  ) => void
  toggleSourceKeyFilter: (key: ArchiveSourceKey) => void
  clearSearchFilters: () => void
  runSearch: () => Promise<void>
  loadMoreSearch: () => Promise<void>
  selectHit: (chunkId: string | null) => void
  clearSearch: () => void

  refreshIndexStatus: () => Promise<void>
  enqueueReindex: (
    serviceRunId: string,
    sourceKeys?: readonly ArchiveSourceKey[]
  ) => Promise<boolean>
  reconcileIndex: () => Promise<boolean>

  openConfirmation: (input: ArchiveConfirmation) => void
  closeConfirmation: () => void
  confirmPending: () => Promise<boolean>

  deleteSelectedRun: (serviceRunId: string) => Promise<boolean>
  exportNotesMarkdownForRun: (serviceRunId: string) => Promise<boolean>
  exportNotesJsonForRun: (serviceRunId: string) => Promise<boolean>

  setActionNotice: (notice: { message: string; tone: 'success' | 'danger' | 'info' } | null) => void
}

const EMPTY_INDEX_CHROME: ArchiveIndexChrome = {
  generationId: null,
  modelId: null,
  profileVersion: '',
  partial: null,
  postFiltered: false,
  jobs: []
}

function downloadTextInBrowser(filename: string, contents: string, mime: string): boolean {
  try {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return false
    const blob = new Blob([contents], { type: mime })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
    return true
  } catch {
    return false
  }
}

export const useArchiveStore = create<ArchiveStoreState>((set, get) => ({
  services: [],
  servicesLoading: false,
  servicesError: null,

  selectedServiceRunId: null,
  selectedServiceDetail: null,
  selectedServiceLoading: false,
  selectedServiceError: null,

  searchText: '',
  searchFilters: emptyDraftFilters(),

  searchResult: null,
  searchHits: [],
  searchFacets: { sourceKey: [], serviceRunId: [] },
  searchLoading: false,
  searchError: null,
  searchAppending: false,
  searchRequestSeq: 0,

  indexChrome: EMPTY_INDEX_CHROME,

  selectedHitChunkId: null,

  pendingConfirmation: null,
  actionNotice: null,

  /* --------------------------- Browse --------------------------- */
  refreshBrowse: async () => {
    set({ servicesLoading: true, servicesError: null })
    try {
      const res = await window.api.serviceArchive.listServices({ includeDeleted: false })
      if (!res.success) {
        set({
          servicesLoading: false,
          servicesError: res.error?.message ?? 'Failed to load archived services'
        })
        return
      }
      const services = res.data ?? []
      set({ services, servicesLoading: false })

      // Drop selection when the row is gone (deleted / recovered elsewhere).
      const { selectedServiceRunId } = get()
      if (selectedServiceRunId && !services.some((s) => s.serviceRunId === selectedServiceRunId)) {
        set({
          selectedServiceRunId: null,
          selectedServiceDetail: null,
          selectedServiceError: null
        })
      }
    } catch (err) {
      set({
        servicesLoading: false,
        servicesError: err instanceof Error ? err.message : 'Failed to load archived services'
      })
    }
  },

  selectService: async (serviceRunId) => {
    if (serviceRunId == null) {
      set({
        selectedServiceRunId: null,
        selectedServiceDetail: null,
        selectedServiceError: null
      })
      return
    }
    set({
      selectedServiceRunId: serviceRunId,
      selectedServiceLoading: true,
      selectedServiceError: null,
      selectedServiceDetail: null
    })
    try {
      const res = await window.api.serviceArchive.getService(serviceRunId)
      // Drop stale responses when the operator moved on to another service/hit.
      if (get().selectedServiceRunId !== serviceRunId) return
      if (!res.success) {
        set({
          selectedServiceLoading: false,
          selectedServiceError: res.error?.message ?? 'Failed to load archived service'
        })
        return
      }
      const detail = res.data ?? null
      set({
        selectedServiceDetail: detail,
        selectedServiceLoading: false,
        selectedServiceError: detail
          ? null
          : 'This archived service is no longer available (deleted or purged).'
      })
    } catch (err) {
      if (get().selectedServiceRunId !== serviceRunId) return
      set({
        selectedServiceLoading: false,
        selectedServiceError: err instanceof Error ? err.message : 'Failed to load archived service'
      })
    }
  },

  clearSelection: () =>
    set({
      selectedServiceRunId: null,
      selectedServiceDetail: null,
      selectedServiceError: null,
      selectedHitChunkId: null
    }),

  /* --------------------------- Search --------------------------- */
  setSearchText: (text) => set({ searchText: text }),

  setSearchFilter: (key, value) =>
    set((state) => ({ searchFilters: { ...state.searchFilters, [key]: value } })),

  toggleSourceKeyFilter: (key) =>
    set((state) => {
      const current = state.searchFilters.sourceKeys
      const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
      return { searchFilters: { ...state.searchFilters, sourceKeys: next } }
    }),

  clearSearchFilters: () => set({ searchFilters: emptyDraftFilters() }),

  runSearch: async () => {
    const { searchText, searchFilters } = get()
    const trimmed = searchText.trim()
    const hasFilter =
      searchFilters.sourceKeys.length > 0 ||
      Boolean(searchFilters.dateFrom) ||
      Boolean(searchFilters.dateTo)
    if (trimmed.length === 0 && !hasFilter) {
      set({
        searchResult: null,
        searchHits: [],
        searchFacets: { sourceKey: [], serviceRunId: [] },
        searchLoading: false,
        searchError: null,
        selectedHitChunkId: null
      })
      return
    }

    const seq = get().searchRequestSeq + 1
    set({
      searchLoading: true,
      searchError: null,
      searchRequestSeq: seq,
      selectedHitChunkId: null
    })
    try {
      const res = await window.api.serviceArchive.search({
        text: trimmed,
        filters: draftToApiFilters(searchFilters),
        surface: 'archive_workspace',
        limit: DEFAULT_PAGE_LIMIT
      })
      if (get().searchRequestSeq !== seq) return // stale
      if (!res.success) {
        set({
          searchLoading: false,
          searchError: res.error?.message ?? 'Search failed'
        })
        return
      }
      const result = res.data!
      set((state) => ({
        searchLoading: false,
        searchResult: result,
        searchHits: [...result.hits],
        searchFacets: result.facets,
        indexChrome: {
          ...state.indexChrome,
          generationId: result.generationId,
          modelId: result.modelId,
          profileVersion: result.profileVersion,
          partial: result.partial,
          postFiltered: result.partial.postFiltered
        }
      }))
    } catch (err) {
      if (get().searchRequestSeq !== seq) return
      set({
        searchLoading: false,
        searchError: err instanceof Error ? err.message : 'Search failed'
      })
    }
  },

  loadMoreSearch: async () => {
    const { searchText, searchFilters, searchResult, searchAppending } = get()
    if (!searchResult || !searchResult.nextCursor || searchAppending) return
    const seq = get().searchRequestSeq
    set({ searchAppending: true, searchError: null })
    try {
      const res = await window.api.serviceArchive.search({
        text: searchText.trim(),
        filters: draftToApiFilters(searchFilters),
        surface: 'archive_workspace',
        limit: DEFAULT_PAGE_LIMIT,
        cursor: searchResult.nextCursor
      })
      if (get().searchRequestSeq !== seq) return
      if (!res.success) {
        set({
          searchAppending: false,
          searchError: res.error?.message ?? 'Load more failed'
        })
        return
      }
      const result = res.data!
      set((state) => ({
        searchAppending: false,
        searchResult: result,
        searchHits: [...state.searchHits, ...result.hits],
        searchFacets: result.facets,
        indexChrome: {
          ...state.indexChrome,
          generationId: result.generationId,
          modelId: result.modelId,
          profileVersion: result.profileVersion,
          partial: result.partial,
          postFiltered: state.indexChrome.postFiltered || result.partial.postFiltered
        }
      }))
    } catch (err) {
      if (get().searchRequestSeq !== seq) return
      set({
        searchAppending: false,
        searchError: err instanceof Error ? err.message : 'Load more failed'
      })
    }
  },

  selectHit: (chunkId) => {
    set({ selectedHitChunkId: chunkId })
    if (chunkId) {
      const hit = get().searchHits.find((h) => h.chunkId === chunkId)
      if (hit) void get().selectService(hit.serviceRunId)
    }
  },

  clearSearch: () =>
    set({
      searchText: '',
      searchFilters: emptyDraftFilters(),
      searchResult: null,
      searchHits: [],
      searchFacets: { sourceKey: [], serviceRunId: [] },
      searchError: null,
      selectedHitChunkId: null,
      searchRequestSeq: get().searchRequestSeq + 1
    }),

  /* ------------------------- Index status ------------------------ */
  refreshIndexStatus: async () => {
    try {
      const res = await window.api.serviceArchive.listStatus()
      if (!res.success) return
      set((state) => ({
        indexChrome: { ...state.indexChrome, jobs: res.data ?? [] }
      }))
    } catch {
      // Non-fatal — chrome only.
    }
  },

  enqueueReindex: async (serviceRunId, sourceKeys) => {
    const keys = sourceKeys && sourceKeys.length > 0 ? sourceKeys : ARCHIVE_SOURCE_KEYS
    let ok = true
    for (const key of keys) {
      try {
        const res = await window.api.serviceArchive.enqueue({
          serviceRunId,
          sourceKey: key
        })
        if (!res.success) ok = false
      } catch {
        ok = false
      }
    }
    await get().refreshIndexStatus()
    set({
      actionNotice: ok
        ? {
            message: `Reindex enqueued for ${keys.length} source${keys.length === 1 ? '' : 's'}.`,
            tone: 'success'
          }
        : {
            message: 'One or more reindex jobs failed to enqueue.',
            tone: 'danger'
          }
    })
    return ok
  },

  reconcileIndex: async () => {
    try {
      const res = await window.api.serviceArchive.reconcile()
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Reconcile failed',
            tone: 'danger'
          }
        })
        return false
      }
      await get().refreshIndexStatus()
      set({
        actionNotice: {
          message: 'Archive index reconciled.',
          tone: 'success'
        }
      })
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Reconcile failed',
          tone: 'danger'
        }
      })
      return false
    }
  },

  /* ------------------------- Confirmations ----------------------- */
  openConfirmation: (input) => set({ pendingConfirmation: input }),

  closeConfirmation: () => set({ pendingConfirmation: null }),

  confirmPending: async () => {
    const pending = get().pendingConfirmation
    if (!pending) return false
    set({ pendingConfirmation: null })
    switch (pending.kind) {
      case 'delete':
        return get().deleteSelectedRun(pending.serviceRunId)
      case 'export-md':
        return get().exportNotesMarkdownForRun(pending.serviceRunId)
      case 'export-json':
        return get().exportNotesJsonForRun(pending.serviceRunId)
      case 'reindex':
        return get().enqueueReindex(pending.serviceRunId, pending.sourceKeys)
      default:
        return false
    }
  },

  deleteSelectedRun: async (serviceRunId) => {
    try {
      const res = await window.api.serviceTranscript.deleteForRun(serviceRunId)
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Delete failed',
            tone: 'danger'
          }
        })
        return false
      }
      // Refresh browse + selection state; the row may have been tombstoned.
      await get().refreshBrowse()
      if (get().selectedServiceRunId === serviceRunId) {
        await get().selectService(serviceRunId)
      }
      set({
        actionNotice: {
          message: 'Transcript and derived analysis deleted for this run.',
          tone: 'success'
        }
      })
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Delete failed',
          tone: 'danger'
        }
      })
      return false
    }
  },

  exportNotesMarkdownForRun: async (serviceRunId) => {
    try {
      const res = await window.api.serviceNotes.exportMarkdown(serviceRunId)
      if (!res.success || typeof res.data !== 'string') {
        set({
          actionNotice: {
            message: res.error?.message ?? 'No notes available to export.',
            tone: 'danger'
          }
        })
        return false
      }
      const ok = downloadTextInBrowser(
        `archive-notes-${serviceRunId}.md`,
        res.data,
        'text/markdown'
      )
      set({
        actionNotice: ok
          ? { message: 'Notes exported as Markdown.', tone: 'success' }
          : { message: 'Export completed but download was blocked.', tone: 'info' }
      })
      return ok
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Export failed',
          tone: 'danger'
        }
      })
      return false
    }
  },

  exportNotesJsonForRun: async (serviceRunId) => {
    try {
      const res = await window.api.serviceNotes.exportJson(serviceRunId)
      if (!res.success || typeof res.data !== 'string') {
        set({
          actionNotice: {
            message: res.error?.message ?? 'No notes available to export.',
            tone: 'danger'
          }
        })
        return false
      }
      const ok = downloadTextInBrowser(
        `archive-notes-${serviceRunId}.json`,
        res.data,
        'application/json'
      )
      set({
        actionNotice: ok
          ? { message: 'Notes exported as JSON.', tone: 'success' }
          : { message: 'Export completed but download was blocked.', tone: 'info' }
      })
      return ok
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Export failed',
          tone: 'danger'
        }
      })
      return false
    }
  },

  setActionNotice: (notice) => set({ actionNotice: notice })
}))
