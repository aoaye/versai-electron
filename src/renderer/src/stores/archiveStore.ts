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
  ArchiveCollection,
  ArchiveCollectionItem,
  ArchiveEvidenceRef,
  ArchiveIntegrityReport,
  ArchiveMaintenanceOpKind,
  ArchiveMaintenanceStatusRecord,
  ArchiveSearchFacetBucket,
  ArchiveSearchFilters,
  ArchiveSearchHit,
  ArchiveSearchPartialState,
  ArchiveSearchResult,
  ArchiveSourceKey,
  ExportScope,
  SavedArchiveQuery
} from '../../../shared/serviceArchive'
import {
  ARCHIVE_SOURCE_KEYS,
  defaultArchiveEraseLimitations,
  emptyMaintenanceProgress
} from '../../../shared/serviceArchive'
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

export type ArchiveActionKind =
  | 'delete'
  | 'export-md'
  | 'export-json'
  | 'reindex'
  | 'export-collection-self-contained'
  | 'maintenance-full-rebuild'
  | 'maintenance-compact'

export interface ArchiveConfirmation {
  kind: ArchiveActionKind
  serviceRunId: string
  runLabel: string
  sourceKeys?: readonly ArchiveSourceKey[]
  /** Populated for `export-collection-self-contained`. */
  collectionId?: string
  collectionName?: string
  exportFormat?: 'markdown' | 'json'
  /** Populated for `maintenance-*` kinds. */
  maintenanceKind?: ArchiveMaintenanceOpKind
}

export interface ArchiveCollectionWithItems {
  collection: ArchiveCollection
  items: ArchiveCollectionItem[]
}

export interface AddToCollectionInput {
  collectionId: string
  ref: ArchiveEvidenceRef
  manualNote?: string | null
}

export interface ArchiveIndexChrome {
  generationId: string | null
  modelId: string | null
  profileVersion: string
  partial: ArchiveSearchPartialState | null
  postFiltered: boolean
  jobs: VersaiServiceArchiveJob[]
  /** Latest audit report, if any. */
  auditReport: ArchiveIntegrityReport | null
  auditRunning: boolean
  /** Most recent maintenance record surfaced to the UI. */
  maintenance: ArchiveMaintenanceStatusRecord | null
  maintenanceInFlight: boolean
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

  /* --------------- Saved queries (VRS-272) --------------- */
  savedQueries: SavedArchiveQuery[]
  savedQueriesLoading: boolean
  savedQueriesError: string | null
  /** ID of the saved query whose search state is currently loaded, if any. */
  activeSavedQueryId: string | null
  /** True while the save/rename dialog is open. */
  savedQueryDialogOpen: boolean

  /* ----------------- Collections (VRS-272) ---------------- */
  collections: ArchiveCollection[]
  collectionsLoading: boolean
  collectionsError: string | null
  selectedCollectionId: string | null
  selectedCollection: ArchiveCollectionWithItems | null
  selectedCollectionLoading: boolean
  selectedCollectionError: string | null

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

  /* -------------- Maintenance (VRS-273) -------------- */
  runAudit: () => Promise<boolean>
  runMaintenance: (
    kind: ArchiveMaintenanceOpKind,
    options?: {
      requestId?: string
      reason?: string
      scope?: { serviceRunIds?: readonly string[]; sourceKeys?: readonly ArchiveSourceKey[] }
    }
  ) => Promise<ArchiveMaintenanceStatusRecord | null>
  cancelMaintenance: (requestId: string) => Promise<boolean>

  openConfirmation: (input: ArchiveConfirmation) => void
  closeConfirmation: () => void
  confirmPending: () => Promise<boolean>

  deleteSelectedRun: (serviceRunId: string) => Promise<boolean>
  exportNotesMarkdownForRun: (serviceRunId: string) => Promise<boolean>
  exportNotesJsonForRun: (serviceRunId: string) => Promise<boolean>

  setActionNotice: (notice: { message: string; tone: 'success' | 'danger' | 'info' } | null) => void

  /* -------------- Saved queries (VRS-272) -------------- */
  refreshSavedQueries: () => Promise<void>
  openSavedQueryDialog: () => void
  closeSavedQueryDialog: () => void
  createSavedQuery: (name: string) => Promise<SavedArchiveQuery | null>
  applySavedQuery: (id: string) => Promise<boolean>
  deleteSavedQuery: (id: string) => Promise<boolean>

  /* --------------- Collections (VRS-272) --------------- */
  refreshCollections: () => Promise<void>
  selectCollection: (id: string | null) => Promise<void>
  createCollection: (name: string, description?: string | null) => Promise<ArchiveCollection | null>
  renameCollection: (id: string, name: string) => Promise<boolean>
  deleteCollection: (id: string) => Promise<boolean>
  addRefToCollection: (
    input: AddToCollectionInput
  ) => Promise<'added' | 'already_present' | 'error'>
  updateCollectionItemNote: (itemId: string, manualNote: string | null) => Promise<boolean>
  removeCollectionItem: (itemId: string) => Promise<boolean>
  reorderCollectionItems: (collectionId: string, itemIds: readonly string[]) => Promise<boolean>
  exportCollectionMarkdown: (collectionId: string, scope: ExportScope) => Promise<boolean>
  exportCollectionJson: (collectionId: string, scope: ExportScope) => Promise<boolean>
  /** Called by the confirm dialog for self-contained exports. */
  confirmSelfContainedExport: (
    collectionId: string,
    format: 'markdown' | 'json'
  ) => Promise<boolean>
}

const EMPTY_INDEX_CHROME: ArchiveIndexChrome = {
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
  selectedCollectionError: null,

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
  setSearchText: (text) =>
    set((state) => ({
      searchText: text,
      // Manual edits detach the export from a previously applied saved query.
      activeSavedQueryId: text === state.searchText ? state.activeSavedQueryId : null
    })),

  setSearchFilter: (key, value) =>
    set((state) => ({
      searchFilters: { ...state.searchFilters, [key]: value },
      activeSavedQueryId: null
    })),

  toggleSourceKeyFilter: (key) =>
    set((state) => {
      const current = state.searchFilters.sourceKeys
      const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
      return {
        searchFilters: { ...state.searchFilters, sourceKeys: next },
        activeSavedQueryId: null
      }
    }),

  clearSearchFilters: () => set({ searchFilters: emptyDraftFilters(), activeSavedQueryId: null }),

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
      activeSavedQueryId: null,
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

  /* ---------------------- Maintenance (VRS-273) ---------------------- */
  runAudit: async () => {
    set((state) => ({
      indexChrome: { ...state.indexChrome, auditRunning: true }
    }))
    try {
      const res = await window.api.serviceArchive.audit()
      if (!res.success || !res.data) {
        set((state) => ({
          indexChrome: { ...state.indexChrome, auditRunning: false },
          actionNotice: {
            message: res.error?.message ?? 'Archive audit failed.',
            tone: 'danger'
          }
        }))
        return false
      }
      const report = res.data
      set((state) => ({
        indexChrome: { ...state.indexChrome, auditRunning: false, auditReport: report },
        actionNotice: {
          message: `Audit complete — ${report.issues.length} issue${report.issues.length === 1 ? '' : 's'} found.`,
          tone: report.issues.length === 0 ? 'success' : 'info'
        }
      }))
      return true
    } catch (err) {
      set((state) => ({
        indexChrome: { ...state.indexChrome, auditRunning: false },
        actionNotice: {
          message: err instanceof Error ? err.message : 'Archive audit failed.',
          tone: 'danger'
        }
      }))
      return false
    }
  },

  runMaintenance: async (kind, options) => {
    const requestId =
      options?.requestId ??
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${kind}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`)
    const now = new Date().toISOString()
    // Optimistic running record so Cancel is available while the blocking IPC awaits.
    const optimistic: ArchiveMaintenanceStatusRecord = {
      requestId,
      kind,
      status: 'running',
      reason: options?.reason ?? null,
      scope: options?.scope ?? null,
      checkpoint: null,
      progress: emptyMaintenanceProgress(),
      createdAt: now,
      updatedAt: now,
      startedAt: now,
      completedAt: null,
      errorMessage: null,
      limitations: defaultArchiveEraseLimitations()
    }
    set((state) => ({
      indexChrome: {
        ...state.indexChrome,
        maintenanceInFlight: true,
        maintenance: optimistic
      }
    }))
    try {
      const res = await window.api.serviceArchive.maintain({
        kind,
        requestId,
        reason: options?.reason ?? null,
        scope: options?.scope
      })
      if (!res.success || !res.data) {
        set((state) => ({
          indexChrome: {
            ...state.indexChrome,
            maintenanceInFlight: false,
            maintenance:
              state.indexChrome.maintenance?.requestId === requestId &&
              (state.indexChrome.maintenance.status === 'running' ||
                state.indexChrome.maintenance.status === 'paused')
                ? {
                    ...state.indexChrome.maintenance,
                    status: 'failed',
                    completedAt: new Date().toISOString(),
                    errorMessage: res.error?.message ?? 'Maintenance failed.'
                  }
                : state.indexChrome.maintenance
          },
          actionNotice: {
            message: res.error?.message ?? 'Maintenance failed.',
            tone: 'danger'
          }
        }))
        return null
      }
      const record = res.data
      set((state) => ({
        indexChrome: {
          ...state.indexChrome,
          maintenanceInFlight: false,
          maintenance: record,
          auditReport: record.auditReport ?? state.indexChrome.auditReport
        },
        actionNotice:
          record.status === 'completed'
            ? { message: `Maintenance (${kind}) completed.`, tone: 'success' }
            : record.status === 'cancelled'
              ? { message: `Maintenance (${kind}) cancelled.`, tone: 'info' }
              : {
                  message: record.errorMessage ?? `Maintenance (${kind}) did not complete.`,
                  tone: 'danger'
                }
      }))
      await get().refreshIndexStatus()
      return record
    } catch (err) {
      set((state) => ({
        indexChrome: {
          ...state.indexChrome,
          maintenanceInFlight: false,
          maintenance:
            state.indexChrome.maintenance?.requestId === requestId &&
            (state.indexChrome.maintenance.status === 'running' ||
              state.indexChrome.maintenance.status === 'paused')
              ? {
                  ...state.indexChrome.maintenance,
                  status: 'failed',
                  completedAt: new Date().toISOString(),
                  errorMessage: err instanceof Error ? err.message : 'Maintenance failed.'
                }
              : state.indexChrome.maintenance
        },
        actionNotice: {
          message: err instanceof Error ? err.message : 'Maintenance failed.',
          tone: 'danger'
        }
      }))
      return null
    }
  },

  cancelMaintenance: async (requestId) => {
    try {
      const res = await window.api.serviceArchive.cancelMaintenance(requestId)
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Cancel failed.',
            tone: 'danger'
          }
        })
        return false
      }
      set((state) => ({
        indexChrome: {
          ...state.indexChrome,
          maintenance: res.data?.record ?? state.indexChrome.maintenance
        },
        actionNotice: {
          message: 'Maintenance cancellation requested.',
          tone: 'info'
        }
      }))
      return Boolean(res.data?.cancelled)
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Cancel failed.',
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
      case 'export-collection-self-contained':
        if (!pending.collectionId || !pending.exportFormat) return false
        return get().confirmSelfContainedExport(pending.collectionId, pending.exportFormat)
      case 'maintenance-full-rebuild': {
        const record = await get().runMaintenance('full_rebuild', {
          reason: pending.runLabel
        })
        return record?.status === 'completed'
      }
      case 'maintenance-compact': {
        const record = await get().runMaintenance('compact', {
          reason: pending.runLabel
        })
        return record?.status === 'completed'
      }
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

  setActionNotice: (notice) => set({ actionNotice: notice }),

  /* -------------------- Saved queries (VRS-272) -------------------- */
  refreshSavedQueries: async () => {
    set({ savedQueriesLoading: true, savedQueriesError: null })
    try {
      const res = await window.api.serviceArchive.listSavedQueries()
      if (!res.success) {
        set({
          savedQueriesLoading: false,
          savedQueriesError: res.error?.message ?? 'Failed to load saved queries'
        })
        return
      }
      set({ savedQueries: res.data ?? [], savedQueriesLoading: false })
    } catch (err) {
      set({
        savedQueriesLoading: false,
        savedQueriesError: err instanceof Error ? err.message : 'Failed to load saved queries'
      })
    }
  },

  openSavedQueryDialog: () => set({ savedQueryDialogOpen: true }),
  closeSavedQueryDialog: () => set({ savedQueryDialogOpen: false }),

  createSavedQuery: async (name) => {
    const trimmed = name.trim()
    if (trimmed.length === 0) {
      set({
        actionNotice: { message: 'Saved query name must not be empty.', tone: 'danger' }
      })
      return null
    }
    const { searchText, searchFilters } = get()
    try {
      const res = await window.api.serviceArchive.createSavedQuery({
        name: trimmed,
        text: searchText.trim(),
        filters: draftToApiFilters(searchFilters)
      })
      if (!res.success || !res.data) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to save query.',
            tone: 'danger'
          }
        })
        return null
      }
      await get().refreshSavedQueries()
      set({
        activeSavedQueryId: res.data.id,
        savedQueryDialogOpen: false,
        actionNotice: { message: `Saved query "${trimmed}".`, tone: 'success' }
      })
      return res.data
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to save query.',
          tone: 'danger'
        }
      })
      return null
    }
  },

  applySavedQuery: async (id) => {
    try {
      const res = await window.api.serviceArchive.reopenSavedQuery(id)
      if (!res.success || !res.data) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to load saved query.',
            tone: 'danger'
          }
        })
        return false
      }
      const outcome = res.data
      if (!outcome.ok) {
        set({
          actionNotice: {
            message:
              outcome.code === 'incompatible_version'
                ? `Saved query is incompatible with this app version (${outcome.message}).`
                : outcome.message,
            tone: 'danger'
          }
        })
        return false
      }
      const inputs = outcome.value
      const draft: ArchiveSearchDraftFilters = {
        sourceKeys: inputs.filters.sourceKeys ? [...inputs.filters.sourceKeys] : [],
        dateFrom: inputs.filters.dateFrom ?? null,
        dateTo: inputs.filters.dateTo ?? null
      }
      set({
        searchText: inputs.text,
        searchFilters: draft,
        activeSavedQueryId: outcome.savedQueryId,
        actionNotice: { message: 'Saved query loaded.', tone: 'info' }
      })
      await get().runSearch()
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to load saved query.',
          tone: 'danger'
        }
      })
      return false
    }
  },

  deleteSavedQuery: async (id) => {
    try {
      const res = await window.api.serviceArchive.deleteSavedQuery(id)
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to delete saved query.',
            tone: 'danger'
          }
        })
        return false
      }
      await get().refreshSavedQueries()
      if (get().activeSavedQueryId === id) set({ activeSavedQueryId: null })
      set({ actionNotice: { message: 'Saved query deleted.', tone: 'success' } })
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to delete saved query.',
          tone: 'danger'
        }
      })
      return false
    }
  },

  /* -------------------- Collections (VRS-272) -------------------- */
  refreshCollections: async () => {
    set({ collectionsLoading: true, collectionsError: null })
    try {
      const res = await window.api.serviceArchive.listCollections()
      if (!res.success) {
        set({
          collectionsLoading: false,
          collectionsError: res.error?.message ?? 'Failed to load collections.'
        })
        return
      }
      set({ collections: res.data ?? [], collectionsLoading: false })
      const selected = get().selectedCollectionId
      if (selected && !(res.data ?? []).some((c) => c.id === selected)) {
        set({
          selectedCollectionId: null,
          selectedCollection: null,
          selectedCollectionError: null
        })
      }
    } catch (err) {
      set({
        collectionsLoading: false,
        collectionsError: err instanceof Error ? err.message : 'Failed to load collections.'
      })
    }
  },

  selectCollection: async (id) => {
    if (id == null) {
      set({
        selectedCollectionId: null,
        selectedCollection: null,
        selectedCollectionError: null
      })
      return
    }
    set({
      selectedCollectionId: id,
      selectedCollectionLoading: true,
      selectedCollectionError: null,
      selectedCollection: null
    })
    try {
      const res = await window.api.serviceArchive.getCollection(id)
      if (get().selectedCollectionId !== id) return
      if (!res.success) {
        set({
          selectedCollectionLoading: false,
          selectedCollectionError: res.error?.message ?? 'Failed to load collection.'
        })
        return
      }
      const data = res.data ?? { collection: null, items: [] }
      if (!data.collection) {
        set({
          selectedCollectionLoading: false,
          selectedCollectionError: 'Collection is no longer available.',
          selectedCollection: null
        })
        return
      }
      set({
        selectedCollectionLoading: false,
        selectedCollection: {
          collection: data.collection,
          items: [...data.items]
        }
      })
    } catch (err) {
      if (get().selectedCollectionId !== id) return
      set({
        selectedCollectionLoading: false,
        selectedCollectionError: err instanceof Error ? err.message : 'Failed to load collection.'
      })
    }
  },

  createCollection: async (name, description) => {
    const trimmed = name.trim()
    if (trimmed.length === 0) {
      set({
        actionNotice: { message: 'Collection name must not be empty.', tone: 'danger' }
      })
      return null
    }
    try {
      const res = await window.api.serviceArchive.createCollection({
        name: trimmed,
        description: description ?? null
      })
      if (!res.success || !res.data) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to create collection.',
            tone: 'danger'
          }
        })
        return null
      }
      await get().refreshCollections()
      set({
        actionNotice: { message: `Collection "${trimmed}" created.`, tone: 'success' }
      })
      return res.data
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to create collection.',
          tone: 'danger'
        }
      })
      return null
    }
  },

  renameCollection: async (id, name) => {
    try {
      const res = await window.api.serviceArchive.updateCollection({ id, name })
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to rename collection.',
            tone: 'danger'
          }
        })
        return false
      }
      await get().refreshCollections()
      if (get().selectedCollectionId === id) await get().selectCollection(id)
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to rename collection.',
          tone: 'danger'
        }
      })
      return false
    }
  },

  deleteCollection: async (id) => {
    try {
      const res = await window.api.serviceArchive.deleteCollection(id)
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to delete collection.',
            tone: 'danger'
          }
        })
        return false
      }
      await get().refreshCollections()
      if (get().selectedCollectionId === id) {
        set({ selectedCollectionId: null, selectedCollection: null })
      }
      set({ actionNotice: { message: 'Collection deleted.', tone: 'success' } })
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to delete collection.',
          tone: 'danger'
        }
      })
      return false
    }
  },

  addRefToCollection: async (input) => {
    try {
      const res = await window.api.serviceArchive.addCollectionItem({
        collectionId: input.collectionId,
        ref: input.ref,
        manualNote: input.manualNote ?? null
      })
      if (!res.success || !res.data) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to add evidence to collection.',
            tone: 'danger'
          }
        })
        return 'error'
      }
      // Refresh collection view + list.
      await Promise.all([
        get().refreshCollections(),
        get().selectedCollectionId === input.collectionId
          ? get().selectCollection(input.collectionId)
          : Promise.resolve()
      ])
      const outcome = res.data.status
      set({
        actionNotice:
          outcome === 'added'
            ? { message: 'Evidence added to collection.', tone: 'success' }
            : { message: 'This evidence is already in the collection.', tone: 'info' }
      })
      return outcome
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to add evidence to collection.',
          tone: 'danger'
        }
      })
      return 'error'
    }
  },

  updateCollectionItemNote: async (itemId, manualNote) => {
    try {
      const res = await window.api.serviceArchive.updateCollectionItem({
        itemId,
        manualNote
      })
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to update note.',
            tone: 'danger'
          }
        })
        return false
      }
      const selected = get().selectedCollectionId
      if (selected) await get().selectCollection(selected)
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to update note.',
          tone: 'danger'
        }
      })
      return false
    }
  },

  removeCollectionItem: async (itemId) => {
    try {
      const res = await window.api.serviceArchive.removeCollectionItem(itemId)
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to remove item.',
            tone: 'danger'
          }
        })
        return false
      }
      const selected = get().selectedCollectionId
      if (selected) await get().selectCollection(selected)
      await get().refreshCollections()
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to remove item.',
          tone: 'danger'
        }
      })
      return false
    }
  },

  reorderCollectionItems: async (collectionId, itemIds) => {
    try {
      const res = await window.api.serviceArchive.reorderCollection({
        collectionId,
        itemIds: [...itemIds]
      })
      if (!res.success) {
        set({
          actionNotice: {
            message: res.error?.message ?? 'Failed to reorder items.',
            tone: 'danger'
          }
        })
        return false
      }
      if (get().selectedCollectionId === collectionId) {
        await get().selectCollection(collectionId)
      }
      return true
    } catch (err) {
      set({
        actionNotice: {
          message: err instanceof Error ? err.message : 'Failed to reorder items.',
          tone: 'danger'
        }
      })
      return false
    }
  },

  exportCollectionMarkdown: async (collectionId, scope) => {
    if (scope === 'self_contained') {
      const collection = get().collections.find((c) => c.id === collectionId)
      set({
        pendingConfirmation: {
          kind: 'export-collection-self-contained',
          serviceRunId: collectionId,
          runLabel: collection?.name ?? collectionId,
          collectionId,
          collectionName: collection?.name ?? collectionId,
          exportFormat: 'markdown'
        }
      })
      return true
    }
    return runCollectionExport(get, set, collectionId, 'markdown', 'reference_only')
  },

  exportCollectionJson: async (collectionId, scope) => {
    if (scope === 'self_contained') {
      const collection = get().collections.find((c) => c.id === collectionId)
      set({
        pendingConfirmation: {
          kind: 'export-collection-self-contained',
          serviceRunId: collectionId,
          runLabel: collection?.name ?? collectionId,
          collectionId,
          collectionName: collection?.name ?? collectionId,
          exportFormat: 'json'
        }
      })
      return true
    }
    return runCollectionExport(get, set, collectionId, 'json', 'reference_only')
  },

  confirmSelfContainedExport: async (collectionId, format) => {
    return runCollectionExport(get, set, collectionId, format, 'self_contained')
  }
}))

async function runCollectionExport(
  get: () => ArchiveStoreState,
  set: (
    partial: Partial<ArchiveStoreState> | ((state: ArchiveStoreState) => Partial<ArchiveStoreState>)
  ) => void,
  collectionId: string,
  format: 'markdown' | 'json',
  scope: ExportScope
): Promise<boolean> {
  try {
    const activeSavedQueryId = get().activeSavedQueryId
    const res = await window.api.serviceArchive.exportCollection({
      collectionId,
      format,
      scope,
      savedQueryId: activeSavedQueryId ?? null
    })
    if (!res.success || !res.data) {
      set({
        actionNotice: {
          message: res.error?.message ?? 'Collection export failed.',
          tone: 'danger'
        }
      })
      return false
    }
    const { filename, mimeType, contents, missingRefCount, privateTextRedacted } = res.data
    const downloaded = downloadTextInBrowser(filename, contents, mimeType)
    const scopeLabel = scope === 'self_contained' ? 'Self-contained' : 'Reference-only'
    const parts = [`${scopeLabel} export ready.`]
    if (missingRefCount > 0) parts.push(`${missingRefCount} missing ref(s) marked.`)
    if (privateTextRedacted > 0)
      parts.push(`${privateTextRedacted} item(s) had private text redacted (mayExport = false).`)
    set({
      actionNotice: downloaded
        ? { message: parts.join(' '), tone: 'success' }
        : {
            message: 'Export prepared but browser download was blocked.',
            tone: 'info'
          }
    })
    return downloaded
  } catch (err) {
    set({
      actionNotice: {
        message: err instanceof Error ? err.message : 'Collection export failed.',
        tone: 'danger'
      }
    })
    return false
  }
}
