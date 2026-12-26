# VRS-467 Log

## Design Review (2026-12-26)

### Blast radius

- **New shared live action helper:**
  - `src/renderer/src/live/clearLiveText.ts` — single one-shot `clearLiveText()` and `restoreLastClearedLive()` helpers (mirrors `goLiveSequences.ts` / `liveOutputSync.ts` to avoid circular store imports) plus `hasLiveTextToClear()` and label extraction.
- **Stores:**
  - `src/renderer/src/stores/outputStore.ts` — add `ClearedLiveSnapshot` type, `lastClearedLive: ClearedLiveSnapshot | null`, `setLastClearedLive`, clear `lastClearedLive` automatically on non-empty `setLiveOutputText`, and keep `setClear()` as a compatibility delegate? (To be aligned with `outputStore` tests.)
  - `src/renderer/src/stores/presentationStore.ts` — clear `lastClearedLive` when `goLive()` runs or `setLiveSlideId(id)` sets a non-empty slide ID.
- **Clear entry points (unified one-shot path):**
  - `src/renderer/src/App.tsx` — pass `canClear` and wire `onToggleClear` directly to `clearLiveText()` (no `if (isClear) setOutputMode('live')` toggle); pass `clearLiveText` into `useGlobalKeyboardShortcuts` and `useOperatorBusBridge`.
  - `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts` — make Clear shortcut always dispatch `live.clear` one-way (remove toggle back to `'live'`).
  - `src/renderer/src/hooks/useOperatorBusBridge.ts` — make `live.clear` always execute `depsRef.current.setClear()` one-way (remove toggle back to `'live'`).
- **UI components:**
  - `src/renderer/src/components/workspace/WorkspaceFooter.tsx` — render `Clear` as a plain one-shot button (no `aria-pressed`, no persistent yellow active highlight) and disable when `canClear === false`.
  - `src/renderer/src/components/workspace/OutputPreview.tsx` — render a transient `"Restore <label>"` chip in the bottom bar (alongside the existing VRS-347 `"Back to <ref>"` chip, and visible even when `previousPassage` is null) that calls `restoreLastClearedLive()`.
- **Tests:**
  - `tests/unit/live/clearLiveText.test.ts` (new) — tests one-shot clear, background/timer/overlay preservation, scripture follow-along detachment (and allowing a new scripture later), Restore chip snapshot recovery without touching Preview, and auto-dismissal on next Go Live.
  - `tests/unit/workspaceFooter.test.tsx` — verify Clear is a plain one-shot button (no `aria-pressed`) and respects `canClear={false}`.
  - `tests/unit/components/OutputPreview.test.tsx` — verify `"Restore <label>"` chip renders after Clear, restores live slide without disturbing Preview, and disappears when new content goes live.
  - `tests/unit/hooks/useOperatorBusBridge.test.tsx` — verify `live.clear` stays one-shot even if called repeatedly.

### Duplication check

- Reuses `extractScripturePassageKey` (`src/shared/liveSuggestions/passageHistory.ts`) for friendly scripture labels on the Restore chip.
- Mirrors `OutputPreview.tsx`'s existing `passage-history-bar` and `ArrowCounterClockwise` chip pattern from VRS-347 instead of introducing a separate overlay/banner system.
- Reuses existing `useScriptureFollowAlong` subscription on `liveSlides` / `liveSlideId` — clearing `liveSlides: []` and `liveSlideId: ''` immediately calls `anchor()`, clears `preStagedNextRef`, and detaches verse follow-along cleanly while leaving future scripture takes untouched.

### Edge cases & failure modes

- **Double-press Clear:** Second click/shortcut/remote command is a safe no-op (`hasLiveTextToClear()` is `false`); it does not resurrect the cleared slide and does not overwrite `lastClearedLive`.
- **Background media, overlays, and timers:** Because `clearLiveText()` clears `liveSlides` / `liveSlideId` / `liveOutputText` and keeps `outputMode: 'live'` (`isClear: false`), `LiveRenderer` continues rendering `liveBackgroundMedia` and `<PublicLayers />`, and `useStageRuntimeStore` countdown timers keep running untouched.
- **Restore after Preview moved on:** `restoreLastClearedLive()` restores `liveSlides`, `liveSlideId`, `lyricStep`, `liveOutputText`, and `liveTakenFrom` (+ `liveId` when it belonged to a service item) **without** modifying `transientPreviewSlides`, `activeSlideId`, `previewSource`, or `previewBackgroundMedia`.
- **Scripture follow-along detachment:** Clearing sets `liveSlides: []` / `liveSlideId: ''`, so `useScriptureFollowAlong`'s `anchor()` sees no active scripture slide and stops tracking/advancing that passage. A subsequent new scripture go-live sets fresh `liveSlides`/`liveSlideId` and re-anchors normally.
- **Frozen output:** If `isFrozen` is true, should Clear unfreeze or just clear live text? Clear only wipes live text/slide state cleanly and leaves `outputMode` consistent (if `outputMode === 'clear'`, reset to `'live'`).
- **Auto-dismiss Restore chip:** Any new non-empty live take (`goLive()`, `setLiveSlideId(nonEmpty)`, `setLiveOutputText(nonEmpty)`) clears `lastClearedLive` to `null`.
- **Label generation:** Scripture slides use `extractScripturePassageKey(slide)?.referenceLabel`; song/other slides use the first non-empty line trimmed to 32 chars, or `slide.title` / `'live slide'`.

### Test plan

- Run `npm run typecheck`, `eslint` on all touched files, and targeted Jest suites (`clearLiveText.test.ts`, `workspaceFooter.test.tsx`, `OutputPreview.test.tsx`, `useOperatorBusBridge.test.tsx`, plus any `outputStore`/`useScriptureFollowAlong` tests).
- Run fresh independent read-only implementation review before pushing/opening PR.

## Implementation Review

### Pass 1 (2026-12-26) — `PASS`

Fresh independent read-only review (`research` subagent `eebee39d-9857-41ad-989d-a058f70c829e`):

- **UX:** PASS
- **Correctness:** PASS
- **Edge cases:** PASS
- **Performance:** PASS
- **Testing:** PASS
- **Architecture:** PASS
- **Consistency:** PASS

Non-blocking minor notes recorded:

1. `useGlobalKeyboardShortcuts.ts:316-317` shows the `'Cleared live output display'` toast unconditionally even if `clearLiveText()` was a no-op.
2. Legacy `useOutputStore.setClear()` (`outputStore.ts:151-167`) remains on the store for compatibility with existing low-level `outputStore` / `freezeOutput` tests; no caller in `src/` invokes it.
3. Follow-along detachment in `tests/unit/live/clearLiveText.test.ts` is verified indirectly via `liveSlides`/`liveSlideId`/`preStagedNextRef` rather than mounting `useScriptureFollowAlong`.

## Completion Summary

Implemented one-shot Clear with a transient Restore chip and scripture follow-along detachment:

- Added `src/renderer/src/live/clearLiveText.ts` (`clearLiveText`, `restoreLastClearedLive`, `hasLiveTextToClear`, `buildClearedLiveLabel`).
- Added `ClearedLiveSnapshot` / `lastClearedLive` in `src/renderer/src/stores/outputStore.ts` and automatic dismissal on new live content across `outputStore.ts` (`setLiveOutputText`) and `src/renderer/src/stores/presentationStore.ts` (`goLive`, `setLiveSlideId`).
- Unified all three Clear entry points (`src/renderer/src/App.tsx`, `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts`, and `src/renderer/src/hooks/useOperatorBusBridge.ts`) to execute `clearLiveText()` one-way (no toggle back to `'live'`).
- Updated `src/renderer/src/components/workspace/WorkspaceFooter.tsx` to render `Clear` as a plain one-shot button (no `aria-pressed`, no persistent yellow highlight, disabled when `!canClear`).
- Added the transient `"Restore <label>"` chip in `src/renderer/src/components/workspace/OutputPreview.tsx` alongside the existing VRS-347 `"Back to <ref>"` chip.
- Verified with `eslint` (0 errors; 1 pre-existing Prettier warning in `useOperatorBusBridge.test.tsx:49`), `npm run typecheck` (exit 0), and Jest (`7/7` suites, `65/65` tests passed).
