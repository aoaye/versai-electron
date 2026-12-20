import { useDiagnosticsMode } from '../../hooks/useDiagnosticsMode'
import { useServiceReviewStore } from '../../stores/serviceReviewStore'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PANE_DENSITY_CLASS } from '../workspace/paneDensity'
import { useArchiveStore } from '../../stores/archiveStore'
import { Button, useToast } from '../ui'
import { ArchiveServiceList } from './ArchiveServiceList'
import { ArchiveSearchBar } from './ArchiveSearchBar'
import { ArchiveFacetPanel } from './ArchiveFacetPanel'
import { ArchiveResultsList } from './ArchiveResultsList'
import { ArchiveServiceDetail } from './ArchiveServiceDetail'
import { ArchiveIndexStatus } from './ArchiveIndexStatus'
import { ArchiveConfirmDialog } from './ArchiveConfirmDialog'
import { ArchiveSaveQueryDialog } from './ArchiveSaveQueryDialog'
import { ArchiveSavedQueriesPanel } from './ArchiveSavedQueriesPanel'
import { ArchiveCollectionsPanel } from './ArchiveCollectionsPanel'
import { archiveServiceTitle } from './labels'
import type { ArchivedServiceSummary } from '../../../../shared/serviceArchive'

export interface ArchiveWorkspaceProps {
  reviewTools?: React.ReactNode
  onClose?: () => void
}

/**
 * Archive workspace shell — browse list, session-only search, and evidence-linked
 * detail. Reveal-on-demand Dockview panel (VRS-271). Opening or refining Archive
 * never mutates Preview, Live, presentation, output, or service-flow state.
 */
export function ArchiveWorkspace({
  onClose,
  reviewTools
}: ArchiveWorkspaceProps): React.ReactElement {
  const diagnostics = useDiagnosticsMode()
  const [tools, showTools] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const { toast } = useToast()
  const [libraryDrawerOpen, setLibraryDrawerOpen] = useState(false)

  const services = useArchiveStore((s) => s.services)
  const servicesLoading = useArchiveStore((s) => s.servicesLoading)
  const servicesError = useArchiveStore((s) => s.servicesError)
  const selectedServiceRunId = useArchiveStore((s) => s.selectedServiceRunId)
  const selectedServiceDetail = useArchiveStore((s) => s.selectedServiceDetail)
  const selectedServiceLoading = useArchiveStore((s) => s.selectedServiceLoading)
  const selectedServiceError = useArchiveStore((s) => s.selectedServiceError)
  const searchText = useArchiveStore((s) => s.searchText)
  const searchFilters = useArchiveStore((s) => s.searchFilters)
  const searchHits = useArchiveStore((s) => s.searchHits)
  const searchFacets = useArchiveStore((s) => s.searchFacets)
  const searchLoading = useArchiveStore((s) => s.searchLoading)
  const searchAppending = useArchiveStore((s) => s.searchAppending)
  const searchError = useArchiveStore((s) => s.searchError)
  const searchResult = useArchiveStore((s) => s.searchResult)
  const selectedHitChunkId = useArchiveStore((s) => s.selectedHitChunkId)
  const indexChrome = useArchiveStore((s) => s.indexChrome)
  const pendingConfirmation = useArchiveStore((s) => s.pendingConfirmation)
  const actionNotice = useArchiveStore((s) => s.actionNotice)

  const refreshBrowse = useArchiveStore((s) => s.refreshBrowse)
  const selectService = useArchiveStore((s) => s.selectService)
  const clearSelection = useArchiveStore((s) => s.clearSelection)
  const setSearchText = useArchiveStore((s) => s.setSearchText)
  const toggleSourceKey = useArchiveStore((s) => s.toggleSourceKeyFilter)
  const setFilter = useArchiveStore((s) => s.setSearchFilter)
  const clearSearchFilters = useArchiveStore((s) => s.clearSearchFilters)
  const runSearch = useArchiveStore((s) => s.runSearch)
  const loadMoreSearch = useArchiveStore((s) => s.loadMoreSearch)
  const selectHit = useArchiveStore((s) => s.selectHit)
  const clearSearch = useArchiveStore((s) => s.clearSearch)
  const refreshIndexStatus = useArchiveStore((s) => s.refreshIndexStatus)
  const reconcileIndex = useArchiveStore((s) => s.reconcileIndex)
  const openConfirmation = useArchiveStore((s) => s.openConfirmation)
  const closeConfirmation = useArchiveStore((s) => s.closeConfirmation)
  const confirmPending = useArchiveStore((s) => s.confirmPending)
  const setActionNotice = useArchiveStore((s) => s.setActionNotice)
  const runAudit = useArchiveStore((s) => s.runAudit)
  const cancelMaintenance = useArchiveStore((s) => s.cancelMaintenance)

  useEffect(() => {
    void refreshBrowse()
    if (diagnostics) void refreshIndexStatus()
  }, [diagnostics, refreshBrowse, refreshIndexStatus])

  useEffect(() => {
    if (!actionNotice) return
    toast(actionNotice.message, actionNotice.tone === 'info' ? 'info' : actionNotice.tone)
    setActionNotice(null)
  }, [actionNotice, toast, setActionNotice])

  const selectedHit = useMemo(
    () => searchHits.find((h) => h.chunkId === selectedHitChunkId) ?? null,
    [searchHits, selectedHitChunkId]
  )

  const handleSelectService = useCallback(
    (id: string) => {
      void selectService(id)
      if (reviewTools) useServiceReviewStore.getState().setSelectedRunId(id)
    },
    [selectService, reviewTools]
  )

  const handleBackToBrowse = useCallback(() => {
    clearSelection()
  }, [clearSelection])

  const handleRequestDelete = useCallback(
    (summary: ArchivedServiceSummary) => {
      openConfirmation({
        kind: 'delete',
        serviceRunId: summary.serviceRunId,
        runLabel: archiveServiceTitle(summary)
      })
    },
    [openConfirmation]
  )

  const handleRequestExportMd = useCallback(
    (summary: ArchivedServiceSummary) => {
      openConfirmation({
        kind: 'export-md',
        serviceRunId: summary.serviceRunId,
        runLabel: archiveServiceTitle(summary)
      })
    },
    [openConfirmation]
  )

  const handleRequestExportJson = useCallback(
    (summary: ArchivedServiceSummary) => {
      openConfirmation({
        kind: 'export-json',
        serviceRunId: summary.serviceRunId,
        runLabel: archiveServiceTitle(summary)
      })
    },
    [openConfirmation]
  )

  const handleRequestReindex = useCallback(
    (summary: ArchivedServiceSummary) => {
      openConfirmation({
        kind: 'reindex',
        serviceRunId: summary.serviceRunId,
        runLabel: archiveServiceTitle(summary)
      })
    },
    [openConfirmation]
  )

  const handleRequestFullRebuild = useCallback(() => {
    openConfirmation({
      kind: 'maintenance-full-rebuild',
      serviceRunId: 'archive',
      runLabel: 'Full archive rebuild',
      maintenanceKind: 'full_rebuild'
    })
  }, [openConfirmation])

  const handleRequestCompact = useCallback(() => {
    openConfirmation({
      kind: 'maintenance-compact',
      serviceRunId: 'archive',
      runLabel: 'Archive compaction (VACUUM)',
      maintenanceKind: 'compact'
    })
  }, [openConfirmation])

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (pendingConfirmation) {
        event.stopPropagation()
        closeConfirmation()
        return
      }
      if (selectedHitChunkId) {
        event.stopPropagation()
        selectHit(null)
        return
      }
      if (selectedServiceRunId) {
        event.stopPropagation()
        clearSelection()
        return
      }
      onClose?.()
    },
    [
      pendingConfirmation,
      closeConfirmation,
      selectedHitChunkId,
      selectHit,
      selectedServiceRunId,
      clearSelection,
      onClose
    ]
  )

  const hasNextPage = Boolean(searchResult?.nextCursor)
  const hasSearchInput =
    searchText.trim().length > 0 ||
    searchFilters.sourceKeys.length > 0 ||
    Boolean(searchFilters.dateFrom) ||
    Boolean(searchFilters.dateTo)

  return (
    <div
      ref={rootRef}
      className={`@container relative flex h-full min-h-0 w-full flex-col bg-background text-text-primary ${PANE_DENSITY_CLASS.padding}`}
      data-testid="archive-workspace"
      data-workspace-panel="service-review"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      aria-label="Archive workspace"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-xs border-b border-border-subtle pb-2xs">
        <div className="min-w-0">
          <h2 className="truncate text-xs font-bold text-text-primary">Past services</h2>
          <p className="text-2xs text-text-muted">
            Browse, search, and inspect retained services. Opening or searching Archive never
            changes Preview or Live.
          </p>
        </div>
        <div className="flex items-center gap-2xs">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setLibraryDrawerOpen((v) => !v)}
            className={`border font-semibold ${
              libraryDrawerOpen
                ? 'border-action-primary/50 bg-action-primary/10 text-action-primary'
                : 'border-border-subtle text-text-secondary hover:border-border-strong hover:bg-transparent'
            }`}
            aria-expanded={libraryDrawerOpen}
            aria-controls="archive-side-panels-drawer"
            data-testid="archive-side-panels-toggle"
          >
            Saved & Collections
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => void refreshBrowse()}
            className="border border-border-subtle font-semibold text-text-secondary hover:border-border-strong hover:bg-transparent"
            aria-label="Refresh archived services"
            data-testid="archive-refresh-browse"
          >
            Refresh
          </Button>
          {reviewTools && (
            <Button size="xs" variant="ghost" onClick={() => showTools(!tools)}>
              {tools ? 'Past services' : 'Analysis & notes'}
            </Button>
          )}
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onClose}
              className="border border-border-subtle font-semibold text-text-secondary hover:border-border-strong hover:bg-transparent"
              aria-label="Close Archive workspace"
              data-testid="archive-workspace-close"
            >
              Close
            </Button>
          ) : null}
        </div>
      </header>

      {tools ? (
        reviewTools
      ) : (
        <div className="mt-2xs flex min-h-0 flex-1 flex-col @[820px]:flex-row">
          <aside
            className="flex min-h-0 min-w-0 flex-[0.55] flex-col border-b border-border-subtle pb-2xs @[820px]:border-b-0 @[820px]:border-r @[820px]:pb-0 @[820px]:pr-2xs"
            aria-label="Archived services"
          >
            <div className="shrink-0 pb-2xs">
              <ArchiveSearchBar
                searchText={searchText}
                filters={searchFilters}
                loading={searchLoading}
                onTextChange={setSearchText}
                onToggleSourceKey={toggleSourceKey}
                onSetDateFrom={(value) => setFilter('dateFrom', value)}
                onSetDateTo={(value) => setFilter('dateTo', value)}
                onClearFilters={clearSearchFilters}
                onSubmit={() => void runSearch()}
                onClear={clearSearch}
              />
              <ArchiveFacetPanel
                facets={searchFacets}
                services={services}
                selectedSourceKeys={searchFilters.sourceKeys}
                onToggleSourceKey={(key) => {
                  toggleSourceKey(key)
                  void runSearch()
                }}
                onSelectService={handleSelectService}
              />
            </div>
            {hasSearchInput ? (
              <ArchiveResultsList
                hits={searchHits}
                loading={searchLoading}
                appending={searchAppending}
                error={searchError}
                hasNextPage={hasNextPage}
                selectedChunkId={selectedHitChunkId}
                services={services}
                onSelectHit={selectHit}
                onLoadMore={() => void loadMoreSearch()}
              />
            ) : (
              <ArchiveServiceList
                services={services}
                loading={servicesLoading}
                error={servicesError}
                selectedServiceRunId={selectedServiceRunId}
                onSelect={handleSelectService}
              />
            )}
          </aside>
          <section
            className="flex min-h-0 min-w-0 flex-[1.4] flex-col @[820px]:pl-2xs"
            aria-label="Archive detail"
          >
            <ArchiveServiceDetail
              detail={selectedServiceDetail}
              loading={selectedServiceLoading}
              error={selectedServiceError}
              selectedHit={selectedHit}
              onBack={handleBackToBrowse}
              onRequestDelete={handleRequestDelete}
              onRequestExportMd={handleRequestExportMd}
              onRequestExportJson={handleRequestExportJson}
              onRequestReindex={handleRequestReindex}
            />
          </section>
        </div>
      )}

      {libraryDrawerOpen ? (
        <div
          id="archive-side-panels-drawer"
          className="mt-2xs grid gap-2xs @[820px]:grid-cols-2 shrink-0"
          data-testid="archive-workspace-side-panels"
        >
          <ArchiveSavedQueriesPanel />
          <ArchiveCollectionsPanel selectedHit={selectedHit} />
        </div>
      ) : null}

      {diagnostics && (
        <ArchiveIndexStatus
          chrome={indexChrome}
          onReconcile={() => void reconcileIndex()}
          onRunAudit={() => void runAudit()}
          onRunRebuild={handleRequestFullRebuild}
          onRunCompact={handleRequestCompact}
          onCancelMaintenance={(requestId) => void cancelMaintenance(requestId)}
        />
      )}

      <ArchiveConfirmDialog
        pending={pendingConfirmation}
        onCancel={closeConfirmation}
        onConfirm={() => void confirmPending()}
      />
      <ArchiveSaveQueryDialog />
    </div>
  )
}
