# VRS-271 Log — Ship the local archive and service-detail workspace

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area           | Files / modules                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| Panel registry | `src/shared/workspacePanels.ts` — add `archive` (reveal-on-demand, like service-review)                 |
| Store          | `src/renderer/src/stores/archiveStore.ts` — session filters/hits/selection; IPC only                    |
| UI             | `src/renderer/src/components/archive/*` — workspace shell, browse list, search, facets, results, detail |
| App wiring     | `App.tsx` panel map; optional header “Archive”; reuse `focusOrRevealWorkspacePanel`                     |
| IPC            | Thin `serviceArchive:listServices` / `getService` (+ preload / versaiApi) for catalogue browse          |
| Reuse          | Service Review detail pieces + `RecordKindBadge`; delete/export via existing domain APIs                |
| Tests          | Live-mutation invariant; archive store/UI smoke; listServices unit                                      |

### Duplication check

- Mirror Service Review Dockview + Zustand pattern; do **not** introduce React Router.
- Reuse `VirtualList` / `VirtualGrid` — no second virtualizer.
- Search only via VRS-270 `serviceArchive:search` with `surface: 'archive_workspace'`.
- No second evidence inspector — compose VRS-226 components.

### Interface proposal

- Panel id `archive`, `componentKey: 'workspace.archive'`, `closePolicy: 'hide'`.
- `archiveStore`: browse list, debounced search query, filters, facets, cursor, selected hit/run, busy/error, index partial flags.
- `listServices` returns archived services with run title/startedAt/retention/lifecycle for browse.
- Detail pane: breadcrumb + load run into review presentational children (or shared loader) without mutating presentation/Live stores.
- Session-only query state (persisted saved queries → VRS-272).

### Edge cases

- Tombstoned/deleted / mayIndex=false — honest empty; deep links show failure, not crash.
- Large result sets stay virtualized; keyboard nav + Escape.
- Degraded semantic (`partial.semantic`) labelled in chrome.
- Delete/export/reindex confirms exact `serviceRunId` scope.
- Opening Archive never imports or calls Preview/Live/presentation APIs.

### Test plan

- Live mutation invariant (static import scan like VRS-226)
- Browse + search + open evidence smoke
- Stale/deleted deep link
- typecheck / lint / npm test

### Scope cuts

- Persisted saved queries / collections → VRS-272 (omit or disabled “Coming soon”)
- Recover / migrate / full rebuild UI → VRS-273
- Graph → VRS-286
- Disk usage meter (no IPC) — omit or “unavailable”
- Generated answers → Epic 47

## Progress — 2026-09-04 (implementation)

**Status transition:** In progress → In review.

### What shipped

- **Panel + wiring.** Added `archive` to `WORKSPACE_PANEL_IDS` /
  `WORKSPACE_PANEL_DEFINITIONS` in `src/shared/workspacePanels.ts` mirroring
  `service-review` (reveal-on-demand, `closePolicy: 'hide'`,
  `defaultRegion: 'center'`, `componentKey: 'workspace.archive'`, not in
  `LAYOUT_REQUIRED_PANEL_IDS`). `workspacePanelActions.ts` routes reveal into
  the `editor-viewer` region alongside `service-review`. Registered in
  `App.tsx` panel map with `PanelErrorBoundary`; header exposes an "Archive"
  button that `focusOrReveal`s the panel like Review. Workspace menu picks it
  up automatically via the shared defs.
- **Catalogue IPC.** New `listArchivedServiceSummaries` /
  `getArchivedServiceSummary` in `serviceArchiveRepository.ts` project archived
  rows joined with `service_runs` for `title`, `startedAt`, `endedAt`,
  `runStatus`, `retentionMode`, `allowsDurableArchive`, `mayIndex`,
  `mayExport`, `tombstonedAt`, and `lifecycleState`. Operator-gated handlers
  `serviceArchive:listServices` (`{ includeDeleted?: boolean }`) and
  `serviceArchive:getService` (`serviceRunId`) added with Zod schemas; preload
  and `VersaiServiceArchiveApi` extended (new
  `ArchivedServiceSummary` shared type and
  `VersaiServiceArchiveServiceDetail`). `DELETED` archives are hidden by
  default; `TOMBSTONED` remain visible with `tombstonedAt` chrome.
- **Store.** `src/renderer/src/stores/archiveStore.ts` (Zustand) owns browse
  services, selected `serviceRunId`, session search text/filters, hits,
  facets, cursor + monotonic `searchRequestSeq` (drops stale results),
  `indexChrome` (generation/model/profile/partial/jobs), confirm dialog, and
  transient action notice. Reads only through
  `window.api.serviceArchive.*` (list/get/search/enqueue/reconcile/listStatus)
  and existing `serviceTranscript.deleteForRun` /
  `serviceNotes.exportMarkdown|exportJson` (same as Service Review). Never
  mutates Preview/Live/presentation/output/slide/service-flow state. All
  search calls pass `surface: 'archive_workspace'`.
- **UI.** `src/renderer/src/components/archive/` ships the workspace shell
  (`data-workspace-panel="archive"`, empty-state copy stating Archive does not
  change Preview/Live), plus `ArchiveServiceList` and `ArchiveResultsList`
  (both `VirtualList`-backed, keyboard-operable via listbox roles),
  `ArchiveSearchBar` (debounced text + source chips + date range),
  `ArchiveFacetPanel`, `ArchiveIndexStatus` (generation/model/partial/job
  chrome + Reconcile), `ArchiveConfirmDialog` (delete/export/reindex with
  exact `serviceRunId` scope). `ArchiveServiceDetail` composes existing
  Service Review presentational pieces
  (`RecordKindBadge`, `ServiceReviewTimeline`, `ServiceReviewCandidates`,
  `ServiceReviewEvidenceInspector`) driven by a local
  `useArchiveDetailData` hook that mirrors `serviceReviewStore.loadRun`'s
  read-only IPC paths without touching that store's selection.
- **Actions honesty.** Delete reuses `serviceTranscript.deleteForRun`;
  export reuses `serviceNotes.exportMarkdown|Json`; reindex `enqueue`s
  per-source or across all `ARCHIVE_SOURCE_KEYS`; `reconcile` is exposed via
  the index-status footer. Save-query is a disabled button that says
  "coming in VRS-272". Disk usage is intentionally omitted.
- **Tests.**
  - `tests/unit/serviceArchive/archiveLiveMutationInvariant.test.ts` — static
    import scan across `components/archive/**` and `stores/archiveStore.ts`
    forbidding presentation/slide/output/media/live/serviceFlow/goLive
    references.
  - `tests/unit/serviceArchive/archiveCatalogue.test.ts` — repo unit tests
    for `listArchivedServiceSummaries` (ordering, `includeDeleted`,
    tombstoned surface) and `getArchivedServiceSummary` (aggregate + null
    when missing).
  - `tests/unit/serviceArchive/archiveStore.test.ts` — jsdom store smoke:
    `refreshBrowse` drops the selection when the row is gone, `selectService`
    surfaces honest empty ("no longer available") for stale deep links and
    IPC-error verbatim, `runSearch` passes `surface: 'archive_workspace'`
    and short-circuits when empty, `selectHit` cascades to `selectService`,
    and the confirmation flow routes reindex to `enqueue`.
  - Updated `tests/unit/workspacePanels.test.ts` and
    `tests/unit/dockviewWorkspace.test.tsx` to include `archive`.

### Issues encountered

- **IPC arg-arity + Zod.** `wrapHandler`'s tuple schema failed when the
  renderer invoked `listServices()` with no arguments (`raw = []`). Resolved
  by always passing at least `{}` from the preload
  (`listServices: (options) => ipc.invoke(..., options ?? {})`) and requiring
  a strict object in the handler schema.
- **Detail load without touching Service Review.** Reusing
  `serviceReviewStore.loadRun` would overwrite the operator's active review
  selection whenever an archive service was clicked. Solved by extracting
  `useArchiveDetailData` — a local reducer that fetches the same read-only
  IPC bundle (transcript session, segments, notes, occurrences, alignment
  pairs, topic occurrences, fact occurrences) that Service Review reads,
  keeping presentational children (`ServiceReviewTimeline`,
  `ServiceReviewEvidenceInspector`, etc.) pure of store coupling.
- **Delete lifecycle filter.** Initial `listArchivedServiceSummaries` hid
  DELETED only when `tombstonedAt` was null, but `deleteArchive` always sets
  a tombstone — so no rows were ever hidden. Fixed to hide `lifecycleState
=== 'DELETED'` unconditionally when `includeDeleted` is false; the
  `TOMBSTONED` lifecycle (retained tombstone) remains visible with
  `tombstonedAt` chrome.
- **Lint / no-restricted-syntax.** All chip/toggle rows were rewritten to
  the `Button` primitive with `variant="ghost"` + explicit `h-auto` /
  hover-preserving classNames; no `eslint-disable` escape hatches were
  used.

### Gate results

- `npm run typecheck` → PASS.
- `npm run lint` → PASS (0 warnings, 0 errors).
- `npm test` → 353 test suites / 2299 tests pass (1 skipped). No new
  flakes introduced. Coverage remains above thresholds.

### Intentional gaps

- Saved queries / collections and full evidence-bundle exports live in
  VRS-272 — surfaced as a disabled "Save query… (VRS-272)" button and
  Markdown/JSON note exports only.
- Recover / migrate / rebuild UI (VRS-273) not shipped; reindex is scoped
  to `enqueue` + `reconcile` and is honestly labelled as such.
- Speaker review (VRS-278) and graph (VRS-286) intentionally out of scope.
- Disk usage meter omitted — no read-only IPC exists yet, and a fake
  reading would violate the honesty criterion.

## Implementation review fixes (pre-PR)

Addressed Bugbot findings (security review: no medium+ issues):

1. **Hit evidence resolution** — `selectionFromHit` uses `sourceRecordId` as
   the selection id / evidenceIds and maps `sourceKey` → review source so
   timeline/candidates/inspector can match Epic 38 rows without `evidenceRef`.
2. **Stale selectService** — ignore `getService` responses when
   `selectedServiceRunId` has moved on.
3. **Manual selection sticky** — clear `manualSelection` when `selectedHit` or
   `runId` changes so subsequent hits update the inspector.

## Completion summary

**PR:** https://github.com/aoaye/versai-electron/pull/188 (merged)

Shipped the Archive Dockview workspace: browse catalogue IPC, session search/facets, virtualized results, service detail reusing Service Review evidence UI, scoped delete/export/reindex, and Live/Preview mutation invariant tests. Pre-PR fixes covered hit evidence resolution, stale `getService`, sticky selection, and keeping `node:crypto` chunker out of the renderer bundle so CI build passes.

Persisted saved queries / collections / evidence-bundle exports deferred to VRS-272.
