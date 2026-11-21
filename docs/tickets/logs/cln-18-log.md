# CLN-18 — Unify Slide & Scripture Navigation Engine

## Design Review

- **Reviewer:** Independent `self` subagent (`92544118`)
- **Blast Radius:**
  - Stores: `src/renderer/src/stores/presentationStore.ts`, `src/renderer/src/stores/scriptureStore.ts`
  - Live / Navigation Bridge: `src/renderer/src/live/goLiveSequences.ts`, `src/renderer/src/live/usePresentLive.ts`
  - Keyboard & Selection: `src/renderer/src/keyboard/scope.ts`, `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts`, `src/renderer/src/hooks/useVerseSelection.ts`, `src/shared/keyboardShortcuts.ts`
  - Components: `src/renderer/src/components/workspace/SlideEditor.tsx`, `src/renderer/src/components/workspace/ScriptureViewer.tsx`, `src/renderer/src/App.tsx`
  - Tests: `tests/unit/stores/presentationStore.test.ts`, `tests/unit/hooks/useGlobalKeyboardShortcuts.test.tsx`, `tests/unit/hooks/useVerseSelection.test.tsx`, plus new `SlideEditor` / `ScriptureViewer` navigation tests.
- **Duplication & Conflict Findings:**
  1. Competing arrow-key systems: `useGlobalKeyboardShortcuts.ts` binds `ArrowRight`/`ArrowLeft` to `nextSlide`/`prevSlide` (without `ArrowUp`/`ArrowDown`), while `ScriptureViewer.tsx` focuses `verseGridRef` (`data-kbd-scope="verse-grid"`) on click so `useVerseSelection.ts` swallows all plain arrow keys before global shortcuts run.
  2. Two Go-Live paths: `presentationStore.goLive()` vs `applyDoubleClickSlideLive()` in `goLiveSequences.ts` (which doesn't update `activeSlideId`).
  3. `presentationStore.nextSlide()` / `prevSlide()` advance `liveSlideId` without keeping `activeSlideId` (Preview) synchronized.
- **Interface Proposal:**
  - Add `previewLockedToLive: boolean` to `usePresentationStore`.
  - Single-click (`setActiveSlideId`) updates `activeSlideId` and sets `previewLockedToLive: false`.
  - Double-click / `Space` / `Go Live` (`goLive` / `applyDoubleClickSlideLive`) sets `liveSlides`, `liveSlideId`, `activeSlideId: slideId`, and `previewLockedToLive: true`.
  - `nextSlide()` / `prevSlide()` step `liveSlideId`, set `previewLockedToLive: true`, and sync `activeSlideId` to `nextSlide.id` when `liveSlides` matches the active preview deck.
  - Support `ArrowDown` / `ArrowUp` alongside `ArrowRight` / `ArrowLeft` in `useGlobalKeyboardShortcuts.ts`; guard `SELECT` and `[role="dialog"], [aria-modal="true"]` in `isTextEntryTarget()`.
  - In `useVerseSelection.ts`, keep `Shift+Arrow*` and `Ctrl+Arrow*` for multi-verse range/focus selection, and let plain `Arrow*` step Live/Preview consistently (or in `ScriptureViewer`, step verse selection + Live together, and wire `onDoubleClick` on verses to go Live).
- **Edge Cases & Failure Modes:**
  - Focus inside `<input>`, `<textarea>`, `<select>`, `contentEditable`, or `[role="dialog"]` / `[aria-modal="true"]`.
  - Decoupled Preview vs Live: pressing arrow keys snaps Preview back to the stepped Live slide when `liveSlides` matches `previewSlides` (and avoids setting an invalid `activeSlideId` if Preview holds a different item).
  - Boundary clamping (`loop: false`), empty/single-slide decks, multi-verse double-click vs async alignment in `ScriptureViewer`.
- **Test Plan:**
  - Update `presentationStore.test.ts`, `useGlobalKeyboardShortcuts.test.tsx`, `useVerseSelection.test.tsx`; add `SlideEditor.test.tsx` and `ScriptureViewer.navigation.test.tsx`.
  - Run `npm run typecheck`, `npm run lint`, and targeted Jest suites.

## Implementation Review

### Iteration 1
- **Reviewer 1 (`58f18f98`, 7-Dimension Implementation Reviewer):** **CHANGES_REQUIRED**
  - `ScriptureViewer.tsx:285`: unguarded `verseGridRef.current?.scrollTo(0, 0)` threw in jsdom.
  - `ScriptureViewer.tsx:342`: `pendingGoLiveRef` inside `useEffect` caused ESLint `react-hooks/exhaustive-deps` warning.
  - `ScriptureViewer.tsx:213-263`: `handlePlainArrow` missed paginated `-p\d+` / `bookVerses` matching and stepped from `selectionFocus` instead of Live origin when decoupled.
  - `presentationStore.ts`: `nextSlide`/`prevSlide` set `previewLockedToLive: true` even when `previewHasTarget` was false; `nextPreviewSlide`/`prevPreviewSlide` did not clear `previewLockedToLive: false`.
  - Testing: needed `SlideEditor` navigation test and `ArrowUp`/`ArrowRight`/`ArrowLeft` coverage.
- **Reviewer 2 (`ee383b0e`, Defect & Live-Path Reviewer):** **CHANGES_REQUIRED**
  - Same `scrollTo` jsdom failure and paginated/`bookVerses` focus sync edge case, plus `handlePlainArrow` could overwrite an unrelated 1-slide Live item if `liveSlides.length === 1` was non-scripture.
- **Fixes applied:** Guarded `scrollTo?.(0, 0)`; moved `pendingGoLiveRef` into its own `useEffect`; updated `handlePlainArrow` with `isLiveScripture` check, Live-origin stepping when decoupled, `-p\d+` + `bookVerses` matching, and 1-column `ArrowRight`/`ArrowLeft` sequential stepping; updated `presentationStore.ts` `previewLockedToLive` invariants; added `SlideEditor.navigation.test.tsx` and expanded `ScriptureViewer.navigation.test.tsx`.

### Iteration 2
- **Reviewer 1 (`cc107211`, 7-Dimension Implementation Reviewer):** **PASS** across all 7 dimensions.
- **Reviewer 2 (`c295905e`, Defect & Live-Path Reviewer):** **PASS** — all Iteration 1 findings resolved cleanly.
- **Quality Gates Verified:**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (0 errors).
  - `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:904`).
  - Targeted Jest suites: `presentationStore.test.ts`, `useGlobalKeyboardShortcuts.test.tsx`, `useVerseSelection.test.tsx`, `ScriptureViewer.browse.test.tsx`, `ScriptureViewer.navigation.test.tsx`, `SlideEditor.navigation.test.tsx` (**6/6 suites, 50/50 tests passed**; Reviewer 2 also verified `goLiveSequences.test.ts` — 9/9 passed).

## Completion Summary

1. **Unified Preview-Live lock & stepping (`src/renderer/src/stores/presentationStore.ts`, `src/renderer/src/live/goLiveSequences.ts`):**
   - Added `previewLockedToLive` and `lockPreviewToSlide(id)` on `usePresentationStore`.
   - `setActiveSlideId`, `nextPreviewSlide`, and `prevPreviewSlide` decouple Preview (`previewLockedToLive: false`) without changing Live.
   - `goLive`, `applyDoubleClickSlideLive`, `applyAgendaItemLive`, and `applyGeneratedSlidesLive` lock Preview to Live (`previewLockedToLive: true`).
   - `nextSlide` and `prevSlide` advance/rewind `liveSlideId` and synchronize `activeSlideId` + `previewLockedToLive: true` whenever `resolvePreviewSlides` contains the stepped slide.
2. **Global & scoped keyboard guards (`src/renderer/src/keyboard/scope.ts`, `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts`, `src/renderer/src/hooks/useVerseSelection.ts`):**
   - Extended `isTextEntryTarget` to guard `SELECT` elements and `[role="dialog"], [aria-modal="true"]` containers.
   - Mapped unmodified `ArrowDown` / `ArrowUp` alongside `activeShortcuts.nextSlide` / `prevSlide`.
   - Added `onPlainArrow` hook option on `useVerseSelection` so `ScriptureViewer` handles plain arrow stepping while `Shift+Arrow*` and `Ctrl+Arrow*` preserve multi-verse range/focus selection.
3. **Scripture double-click & arrow navigation (`src/renderer/src/components/workspace/ScriptureViewer.tsx`, `src/renderer/src/App.tsx`):**
   - Wired `onDoubleClick` on verse rows to go Live immediately (or on alignment completion via `pendingGoLiveRef`), connected to `presentClickedSlide` in `App.tsx`.
   - Implemented `handlePlainArrow` to step multi-slide Live decks or Live scripture verses while keeping Preview synchronized and never hijacking unrelated non-scripture Live items.
4. **Tests:**
   - Updated `tests/unit/stores/presentationStore.test.ts` and `tests/unit/hooks/useGlobalKeyboardShortcuts.test.tsx`; added `tests/unit/components/ScriptureViewer.navigation.test.tsx` and `tests/unit/components/SlideEditor.navigation.test.tsx`.
5. **Post-PR follow-up (`AudioContext` error handlers, requested on `cln-18`):**
   - Attached `AudioContext` `error` event listeners (with listener removal on teardown/catch) in `src/renderer/src/audio/audioRoutingEngine.ts` (sets `phase: 'failed'` and tears down graph) and `src/renderer/src/audio/audioCaptureService.ts` (finalizes recording if active, tears down capture, and emits error).
   - Re-verified `npm run typecheck`, `npm run lint` (0 errors), and `tests/unit/audio/audioCaptureService.test.ts` (17/17 passed).
