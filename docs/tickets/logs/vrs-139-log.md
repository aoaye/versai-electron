# VRS-139 — Ship the live transcript panel

**Ticket:** VRS-139
**Epic:** 28 — Live Audio & Transcription
**Status:** Complete
**Opened:** 2026-08-19

## Design Review

**Date:** 2026-08-19
**Tree:** `vrs-139` from `origin/main` at `587ba87` (VRS-138 merged, PR #56)
**Verdict:** **Proceed as scoped.** Operator-facing panel in the existing resizable right pane; hide is settings UI state, not engine stop.

### Blast radius

| Module                                     | Why                                                             |
| ------------------------------------------ | --------------------------------------------------------------- |
| `src/shared/types.ts`                      | `liveTranscriptVisible` on `AppSettings`                        |
| `src/renderer/src/stores/settingsStore.ts` | Persist hide/show                                               |
| **New** `useStabilizedTranscript.ts`       | Subscribe to VRS-138 snapshot                                   |
| **New** `LiveTranscriptPanel.tsx`          | Committed lines + provisional tail                              |
| **New** `OutputPreviewColumn.tsx`          | Nested vertical split: preview + transcript                     |
| `App.tsx`                                  | Slot column into `topCenter` (workspace-right)                  |
| `AudioSection` + `settingsSearch`          | Restore visibility when hidden                                  |
| Tests                                      | Class/aria distinction; hide does not call `transcription.stop` |

**Must not:** stop ASR on hide; scripture suggestions; diagnostics-only placement; new fixed-size shell pane.

### Duplication check

- `useLiveTranscription` stays capture start/stop only.
- Do not duplicate stabilizer logic in the renderer.
- Reuse `@container` / `PANE_DENSITY_CLASS` (VRS-105), `PanelErrorBoundary` `displays`.

### Interface proposal

```text
WorkspaceLayout workspace-right (already resizable)
  OutputPreviewColumn
    ResizablePanelGroup vertical
      OutputPreview
      LiveTranscriptPanel (if liveTranscriptVisible)
        committed: data-kind=committed
        tail: data-kind=provisional aria-live=polite
```

- Hide control → `updateSettings({ liveTranscriptVisible: false })`.
- Show again from Live Audio settings.

### Edge cases

- Hidden: unmount panel; engine still follows `audioCaptureEnabled`.
- Empty snapshot: idle copy, no overflow.
- Engine restart: `getStabilized` on mount + `onStabilized`.
- Narrow pane: truncate/wrap, hide verbose header via container query.

### Test plan

- Component: committed vs provisional class + aria.
- Integration: hide does not invoke `transcription.stop` while capture stays on.
- Narrow overflow: overflow-x-hidden / break-words on the body.

**Verdict:** Proceed.

## Implementation Review — iteration 1

**Date:** 2026-08-19
**Reviewers:** Bugbot, security-review, independent generalPurpose
**Overall:** **CHANGES_REQUIRED** (UX, Edge cases)

Quality gates (pre-fix): typecheck 0; lint 0 after prettier; tests 134 suites / 833 passed.

### Findings

1. Hide/show remounted `OutputPreview` (`OutputPreviewColumn` early return vs group wrapper), releasing preview media followers.
2. Late `getStabilized` could overwrite a newer `onStabilized` snapshot.

Security: no medium+ issues (operator-only existing IPC; hide does not stop ASR).

### Fixes applied

- Always keep `ResizablePanel id="output-preview"`; gate only handle + transcript sibling.
- Subscribe first; ignore seed when a live event already arrived.
- Tests: `OutputPreviewColumn.test.tsx`, late-seed test in `LiveTranscriptPanel.test.tsx`.

## Implementation Review — iteration 2 (after CHANGES_REQUIRED iteration 1)

**Date:** 2026-08-19
**Reviewer:** independent (did not author the implementation)
**Quality gates (cited, not re-run this iteration):** `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 135 passed, 835 tests, 1 skipped.

### Prior defects (iteration 1) — verified fixed

1. **OutputPreview remount on hide** — `OutputPreviewColumn` always mounts `ResizablePanel id="output-preview"` and only gates the transcript sibling (`OutputPreviewColumn.tsx` 20–30). Test: `keeps OutputPreview mounted when the transcript is hidden` (`OutputPreviewColumn.test.tsx` 45–53) asserts `previewUnmount` is not called.
2. **Stale `getStabilized` overwrite** — `useStabilizedTranscript` ignores the seed when `receivedLive` is set (`useStabilizedTranscript.ts` 17–26). Test: `does not let a late getStabilized overwrite a live event` (`LiveTranscriptPanel.test.tsx` 120–138).

### Dimensions

| Dimension    | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS    | Hide is a panel control (`LiveTranscriptPanel.tsx` 31–43); restore is Live Audio settings (`AudioSection.tsx` 70–92). Nested split stays in `workspace-right` (`App.tsx` 2005–2008, `OutputPreviewColumn.tsx` 14–31). Committed vs provisional: primary vs italic muted + `data-kind` (`LiveTranscriptPanel.tsx` 53–77). Compact header via `PANE_DENSITY_CLASS` (22–29). No Epic 29 suggestions.                                             |
| Correctness  | PASS    | Hide updates settings only, not `transcription.stop` (`LiveTranscriptPanel.tsx` 38–40; `useLiveTranscription.ts` 6–23 depends solely on `audioCaptureEnabled`; `App.tsx` 112). Tests: `hides via settings and does not call transcription.stop while capture stays on` (92–118), `unsubscribes on unmount without stopping transcription` (84–90). Distinction test 59–71. Persist default true (`settingsStore.ts` 152, 256; `store.ts` 36). |
| Edge cases   | PASS    | Empty snapshot idle copy (`LiveTranscriptPanel.tsx` 49–50; test 151–158). Late seed ignored (hook 22–23). Unmount unsubscribe without stop. Hidden: transcript unmounts, preview stays. Missing `window.api.transcription` early-return (`useStabilizedTranscript.ts` 14–15).                                                                                                                                                                 |
| Performance  | PASS    | Snapshot state lives in `useStabilizedTranscript`, used only by `LiveTranscriptPanel`. `OutputPreviewColumn` selects `liveTranscriptVisible` only (11), so ASR events do not re-render `OutputPreview`. No work on the live output payload path. At most 8 committed lines (`liveTranscriptText.ts` 1, 11).                                                                                                                                   |
| Testing      | PASS    | Named tests above plus overflow class (`LiveTranscriptPanel.test.tsx` 73–81), later events (141–149), settings restore (`AudioSection.test.tsx` 39–44), settings search (`settingsSearch.test.ts` 78–81). Gates cited above, not re-run.                                                                                                                                                                                                      |
| Architecture | PASS    | Engine start/stop stays in `useLiveTranscription`; panel is display + settings. Types in `src/shared`. Privileged ASR stays in main; renderer subscribes via existing VRS-138 IPC. No scripture/suggestion modules.                                                                                                                                                                                                                           |
| Consistency  | PASS    | Reuses `ResizablePanelGroup`, `PANE_DENSITY_CLASS`, `PanelErrorBoundary` `displays`, `Button`, settings store/`updateSettings`. Restore toggle indexed in `settingsSearch.ts` 151–154.                                                                                                                                                                                                                                                        |

**Overall:** **PASS** (worst dimension = PASS)

No remaining iteration-1 defects. No Epic 29 expansion.

## Completion Summary

**Merged:** 2026-08-19 — PR #58 (`d0d8994`)

Shipped an optional live transcript panel in the existing resizable right/output column (`OutputPreviewColumn` + `LiveTranscriptPanel`). Committed vs provisional text are visually and aria-distinct; hide persists as `liveTranscriptVisible` and does not stop capture/ASR. `OutputPreview` stays mounted across hide toggles; `useStabilizedTranscript` ignores a late `getStabilized` after live events. Restored from Live Audio settings. Quality gates green; implementation review PASS after one CHANGES_REQUIRED iteration.
