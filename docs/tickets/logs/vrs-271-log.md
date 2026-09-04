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
