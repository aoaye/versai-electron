# VRS-226 Log — Ship the Service Review workspace

## Design Review

**Date:** 2026-09-03  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area           | Files / modules                                                                                                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Panel registry | `src/shared/workspacePanels.ts` — add `service-review`                                                                                                                                                                      |
| Dockview / App | `DockviewWorkspace.tsx`, `App.tsx`, `WorkspaceMenu.tsx`, default/workflow layouts                                                                                                                                           |
| Review UI      | `src/renderer/src/components/serviceReview/*` (new)                                                                                                                                                                         |
| State          | `serviceReviewStore` (Zustand) — selected run, selection sync, stale preview, busy flags                                                                                                                                    |
| Entry points   | Post-`endRun` / interrupted run affordance via TitleBar/WorkspaceHeader or ServiceFlow chrome                                                                                                                               |
| IPC consumers  | Existing `serviceTimeline` / `servicePlanAlignment` / `serviceTopicDetection` / `serviceFacts` / `serviceNotes` / `serviceTranscript` / `serviceEvents` — no new privileged IPC unless a thin “list recent runs” gap exists |
| Tests          | Component + store + liveMutationInvariant; keyboard/a11y smoke                                                                                                                                                              |

### Duplication check

- Reuse `VirtualList` (`react-window`) — do not invent a second virtualizer.
- Reuse `AlignmentStatusChip` / AccountSection text+`aria-label` pattern for Factual/Interpreted/Synthesized/Draft/Confirmed — not colour-only badges.
- Domain corrections call owning APIs only (no parallel mutation layer).
- Components structured for later VRS-271 archive reuse (exportable detail subcomponents).

### Interface proposal

- Workspace panel id: `service-review` (singleton, closePolicy `hide`, floatable/maximizable, popOutEligible true, defaultRegion `center` or overlay beside editor).
- `ServiceReviewWorkspace` composed of:
  - Run picker / header (retention + delete + export)
  - Synchronized timeline track (phases + plan pairs + topic bands)
  - Evidence inspector (transcript segments + provenance)
  - Candidates column (facts / quotes / actions)
  - Notes column (sections/claims; accept/edit/lock/regenerate/revert)
- `RecordKindBadge`: Factual | Interpreted | Synthesized | Draft | Confirmed with text + `aria-label` + optional icon (not colour-only).
- `previewDownstreamStale(scope)` pure helper: timeline → plan/topics/facts/notes; topics → facts/notes; facts → notes; never silently overwrite ACCEPTED notes / manual_locked.
- Opening Review during active run: load existing data only; heavy regenerate requires explicit confirm + cancelable IPC; never writes Preview/Live.

### Edge cases / failure modes

- Empty / interrupted run with partial domains
- Missing model / cancel mid-regenerate
- Accepted notes + upstream regen → stale warning; accepted/manual preserved
- Retention OFF / SESSION_ONLY / SAVE_LOCAL visibility + confirm delete
- Narrow layout stacking; long timelines virtualized
- Unauthorized IPC from non-main windows

### Test plan

- Unit: stale-dependency preview helper; store selection sync
- Component: badges accessible; evidence inspector shows provenance on select
- liveMutationInvariant: Review modules never import Live/Preview mutators
- Existing domain IPC tests remain green

### Scope cuts (intentional)

- No cross-service search (VRS-271)
- No mind-map / speaker archive (VRS-278+)
- No Preview/Live or plan mutation from Review
- No new backend domain logic beyond thin list-runs if missing

## Progress

- Design review recorded; ticket → In progress; implementation in one pass.
- Shipped Service Review workspace: panel registry `service-review` (reveal-on-demand, not in default layout),
  `ServiceReviewWorkspace` UI under `src/renderer/src/components/serviceReview/`, Zustand `serviceReviewStore`,
  pure `previewDownstreamStale`, accessible `RecordKindBadge`, VirtualList timeline/candidates, stale confirm dialog,
  domain IPC corrections/reruns/export/delete, post-`endRun` Review affordance + header Review button.
- Tests: stale preview, badges/evidence, liveMutationInvariant, panel/store smoke; existing Dockview/registry suites updated.
- Quality gates: typecheck / lint / test pass. Ticket → In review.

## Implementation review (iteration 1)

**Bugbot** — CHANGES_REQUIRED → fixed:

1. `cancelBusy` no longer clears `busy` while regenerate awaits — `executeRerun` finally owns busy; overlapping reruns rejected.
2. Discard clears `lastReviewableRun` / `selectedRunId` / matching `lastEndedRunId`.

**Security review** — medium privacy gap → fixed:

- `serviceTranscript:deleteForRun` now purges timeline/plan/topics/facts/notes version roots (FK cascade) before transcript purge; export blocked when notes absent after delete.

## Completion summary

Merged via [PR #182](https://github.com/aoaye/versai-electron/pull/182) (`d9e4ad4`). Shipped Service Review Dockview panel with accessible record-kind badges, evidence/provenance sync, stale-aware domain reruns, retention/export/delete (including derived purge), and no Preview/Live mutation. Bugbot cancel/discard and security derived-purge fixes included before merge.
