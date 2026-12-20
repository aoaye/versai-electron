# VRS-347 — Add scripture passage history stack and verse-completion auto-advance follow-along

## Design Review

**Reviewed against:** `main` (`e16dce46`, post `VRS-346`, `VRS-350`–`VRS-359`, `VRS-383`–`VRS-392`)  
**Verdict:** **PASS** (well-scoped as a single ticket; 4 plan adjustments incorporated into `docs/tickets/vrs-347.md`)

### 1. Blast Radius & Codebase Drift

#### New Files

- `src/shared/liveSuggestions/passageHistory.ts` — pure bounded passage history stack (`ScripturePassageKey`, `PassageHistoryEntry`, `PassageHistoryState`, `extractScripturePassageKey`, `pushPassageHistory`, `peekPreviousPassage`, `goBackPassageHistory`).
- `src/shared/liveSuggestions/verseFollowAlong.ts` — pure deterministic `VerseFollowAlongTracker` + normalized ordered token overlap helpers (`VerseFollowAlongAnchor`, `VerseFollowAlongConfig`, `VerseFollowAlongDecision`).
- `src/renderer/src/stores/scriptureHistoryStore.ts` — dedicated Zustand store subscribed to `usePresentationStore` live transitions, exposing `entries`, `previousPassage`, `preStagedNextRef`, `goBackToPreviousPassage()`, and `reset()`.
- `src/renderer/src/hooks/useScriptureFollowAlong.ts` — renderer hook subscribing to `window.api.transcription.onStabilized` (only when `audioCaptureEnabled && scriptureFollowAlongMode !== 'off'`), resolving verse `N+1` from `liveSlides` or via `bible:getVersesByRange` + `buildScriptureSlidesFromCurrentSettings`, and executing `pre-stage` or `auto-advance`.

#### Modified Files

- `src/shared/liveSuggestions/index.ts`: re-export `passageHistory` and `verseFollowAlong`.
- `src/shared/types.ts` (`AppSettings`, lines 520–525): add `export type ScriptureFollowAlongMode = 'off' | 'pre-stage' | 'auto-advance'` and `scriptureFollowAlongMode?: ScriptureFollowAlongMode`.
- `src/main/store.ts` (lines 103–106, 177–200): default `scriptureFollowAlongMode: 'off'` and normalize unknown persisted values to `'off'`.
- `src/renderer/src/stores/settingsStore.ts` (lines 160–164, 317–321, 599–603): add `scriptureFollowAlongMode: ScriptureFollowAlongMode` (default `'off'`).
- `src/renderer/src/stores/index.ts`: export `* from './scriptureHistoryStore'`.
- `src/renderer/src/components/settings/sections/AudioSection.tsx` (lines 89–121, 340–532): add `<SettingsRow id="scripture-follow-along-mode" visible={show('scripture-follow-along-mode')}>` with a `<Select>` inside the AI/Suggestions `<SettingsGroup>`.
- `src/renderer/src/components/settings/settingsSearch.ts` (around line 589): register `{ id: 'scripture-follow-along-mode', section: 'ai', label: 'Scripture verse follow-along', keywords: [...] }`.
- `src/renderer/src/components/workspace/OutputPreview.tsx` (lines 420–513): render the 1-click **"Back to `<ref>`"** chip (`data-testid="passage-history-back-chip"`) in a dedicated `shrink-0` bar outside `stageRef` whenever `previousPassage != null`, plus a subtle **"Next verse ready"** badge when `pre-stage` has staged `N+1` in Preview.
- `src/renderer/src/App.tsx` (lines 206–207): mount `useScriptureFollowAlong()` right after `useLiveSuggestions()` and `useTranscriptionContext()`.

#### Existing Callers Checked

- Live slide transitions (`goLiveSequences.ts`, `usePresentLive.ts`, `freezeOutput.ts`, `ScriptureViewer.tsx`, `restoreSession.ts`, `useAppBoot.ts`) require **zero signature changes** because `useScriptureHistoryStore` subscribes directly to `usePresentationStore` `(liveSlides, liveSlideId)`.
- `AppSettings` / `useSettingsStore`: additive optional field, backwards-compatible.

#### Codebase Drift Noted

1. **Settings Hub section split**: Live suggestion & hotword controls live under **`section: 'ai'` ("AI & intelligence")**, not `'audio'`. `scripture-follow-along-mode` must register with `section: 'ai'`.
2. **Preview slides architecture**: `usePresentationStore` uses `transientPreviewSlides` + `selectPreviewSlides(...)` (`src/renderer/src/stores/previewSlides.ts`). Staging `N+1` or restoring a passage to Preview must call `setTransientPreviewSlides(slides)`, `setActiveSlideId(targetSlideId)`, and `clearPreviewSource()`.
3. **`OutputPreview.tsx` layout**: `SuggestionCardStrip` is in `LiveTranscriptPanel`; placing the compact chip in a `shrink-0` bar outside `stageRef` avoids squeezing the 16:9 monitor layout (`computeOutputMonitorLayout`).

### 2. Duplication Check

- Reuse `isScriptureSlide` (`src/shared/scriptureSlide.ts`), `perVerseScriptureSlideId` / `continuousScriptureSlideId` (`src/renderer/src/utils/scriptureSlides.ts`), `buildScriptureSlidesFromCurrentSettings` (`src/renderer/src/hooks/useAlignedScriptureSlides.ts`), `window.api.bible.getVersesByRange`, and `applyDoubleClickSlideLive` (`src/renderer/src/live/goLiveSequences.ts`).
- Keep `normalizeVerseTokens` pure inside `src/shared/liveSuggestions/verseFollowAlong.ts` (mirroring Unicode NFKD + apostrophe normalization without coupling `liveSuggestions` to `lyricTracking`).

### 3. Interface Proposal & Key Architectural Decisions

- **1-click chip placement:** Single always-reachable chip in `OutputPreview.tsx` (`data-testid="passage-history-back-chip"`), visible regardless of which center tab is active (no duplicate chip in `ScriptureViewer.tsx`).
- **Store isolation:** Dedicated `useScriptureHistoryStore` subscribed to `usePresentationStore`, ignoring intermediate states between `setLiveSlides` and `setLiveSlideId` and deduplicating by `(slideId, reference)`.
- **Preview vs Direct Live:** Match `SuggestionCardStrip` (`sendsLive = presentationMode === 'direct-live' && !isFrozen`): take live directly in `direct-live` (not frozen) and swap `A`/`B` for effortless bounce-back; stage into Preview in `preview-live` (or when frozen) without mutating live history until Go Live.
- **Follow-along safety:**
  - Subscribe to `onStabilized` only when `audioCaptureEnabled && scriptureFollowAlongMode !== 'off'`.
  - Capture committed-text baseline offset on `reset(anchor)` + enforce `advanceCooldownMs` (1800ms) and `minDwellAfterAnchorMs` (900ms) so ASR revisions and `VRS-346` hotword rewrites cannot double-advance.
  - **Critical `loop: true` guard:** `usePresentationStore` defaults `loop: true`, so never call `nextSlide()` when `currentIndex === liveSlides.length - 1`; fetch `N+1` via `bible:getVersesByRange` instead.
  - **Critical output-mode guard:** `nextSlide()` only checks `isFrozen` and `setLiveOutputText` exits `clear` mode, so `useScriptureFollowAlong` must gate `'auto-advance'` on `!isFrozen && outputMode === 'live'`.
  - Suppress completely when `!isScriptureSlide(activeLiveSlide)` or active agenda focus is `'song'`.

### 4. Edge Cases & Failure Modes

- Mid-verse 5–30s pauses and commentary digressions (never advance on silence alone).
- Repeated phrases and `provisionalTail` → `committedText` revisions (baseline offset + cooldown).
- Short verses like John 11:35 ("Jesus wept") — adaptive tail window requiring 100% of 2 words in order.
- End of chapter (`getVersesByRange` returns `[]` or fails) — stay on verse `N`, never wrap around, never throw.
- Multi-page verses (`-p1`, `-p2`) and continuous layout (`[21] ... [22] ...` markers stripped; fetch `verseEnd + 1`).
- Dual translations preserved automatically via `buildScriptureSlidesFromCurrentSettings`.
- Interleaved non-scripture slides (`1 Kings 18:22` → Song → `Matthew 5:3` → Back to `1 Kings 18:22`, and `1 Kings 18:22` → Song → Back to `1 Kings 18:22`).
- Bounded stack capacity (`MAX_PASSAGE_HISTORY = 20`).
- Fallback reference parsing when `slide.id` does not follow `scripture-<translation>-<book>-<chapter>-<verse>`.

### 5. Test Plan

- `tests/unit/liveSuggestions/passageHistory.test.ts` (or `src/shared/liveSuggestions/passageHistory.test.ts` matching repo convention) — same-chapter collapse, cross-chapter/cross-book push, bounce-back, 20-entry cap, numbered books, continuous ranges, paginated IDs, non-standard IDs.
- `tests/unit/liveSuggestions/verseFollowAlong.test.ts` — full read-through, mid-verse 5–30s pauses & commentary, short verses (John 11:35), repeated phrases / ASR revisions, `[N]` continuous markers, manual `reset`.
- `tests/unit/stores/scriptureHistoryStore.test.ts` — `usePresentationStore` subscription (`1 Kings 18:21 → 18:22 → Matthew 5:3 → Back`), interleaved non-scripture slides, `direct-live` vs `preview-live` vs `isFrozen`.
- `tests/unit/hooks/useScriptureFollowAlong.test.ts` — `'off'` no-subscribe, `'pre-stage'` Preview-only, `'auto-advance'` multi-slide & single-verse `getVersesByRange` fetch (no `loop: true` wrap-around), end-of-chapter / IPC error safety, `isFrozen`/`blackout`/`logo`/`clear` blocking, `song` mode suppression.
- Component tests for `OutputPreview` ("Back to `<ref>`" chip & "Next verse ready" badge) and `AudioSection` / `settingsSearch` (`scripture-follow-along-mode` under `section: 'ai'`).
- Quality gates: `npm run typecheck`, `npm run lint`, `npm test`.

## Implementation Review — Pass 1

- **Reviewer 1:** `CHANGES_REQUIRED` — `TS2339` (`ProjectSlide.label`), `goBackPassageHistory` stack corruption when returning from non-scripture slide (`currentLiveChapterId === null`), `sliceAfterBaseline` stabilizer-reset handling, `fetchNextVerseInfo` dwell/baseline overwrite, premature `tracker.reset(null)`, `isSongFocusActive` checking Preview `activeId`, `O(session_length)` normalization, missing hook-level tests, dead `resolveBookNumberForFallback`, duplicated mode normalization.
- **Reviewer 2 (Defect-First & Safety):** `CHANGES_REQUIRED` — converged on the same defects plus `SLIDE_ID_SCRIPTURE_RE` failing on hyphenated translation IDs (`KJV-1769`) and stale async `liveSlideId` race in `executeFollowAlongAdvance`.

### Changes Applied Between Pass 1 and Pass 2

- Fixed `goBackPassageHistory` to preserve stack intact when `target.id === top.id` / `currentLiveChapterId === null`.
- Added `VerseFollowAlongTracker.setNextVerseText(...)`, `boundedSpokenTail` (600-char `O(1)` tail), `normalizeScriptureFollowAlongMode`, and stabilizer-reset recovery in `sliceAfterBaseline`.
- Replaced `isSongFocusActive()` with `isLiveSongActive()` (`flow.liveId`), removed `resolveBookNumberForFallback`, added post-await `isAdvanceStillValid(...)` in both `auto-advance` and `pre-stage`, and pre-checked output safety / `fetchedNext` before `tracker.reset(null)`.
- Expanded unit/component tests across all 6 suites (50/50 passing).

## Implementation Review — Pass 2

- **Reviewer 1:** `CHANGES_REQUIRED` — greedy `(.+)` backtracking in `SLIDE_ID_SCRIPTURE_RE` misparsing continuous range IDs (`scripture-KJV-19-23-1-3-continuous`), and invalid `arrangement: 'single'` in 4 test fixtures.
- **Reviewer 2 (Defect-First & Safety):** `CHANGES_REQUIRED` — `TS2339` on `ProjectSlide.sectionLabel`, same continuous range ID regex bug, unhandled promise rejection guard around `buildScriptureSlidesFromCurrentSettings` / `executeFollowAlongAdvance`, missing `renderHook` tests for `useScriptureFollowAlong`, and recommended `suppressRecord` re-entrancy guard in `goBackToPreviousPassage`.

### Changes Applied Between Pass 2 and Pass 3

- Replaced `nextSlide.sectionLabel` with `extractScripturePassageKey(nextSlide)?.referenceLabel`.
- Split `SLIDE_ID_CONTINUOUS_RANGE_RE` (matched first) and `SLIDE_ID_SINGLE_RE` in `passageHistory.ts` with continuous range `translationId`/`bookNumber` assertions.
- Wrapped `buildScriptureSlidesFromCurrentSettings` in `try/catch` and added `.catch(...)` on `executeFollowAlongAdvance(...)`.
- Added `suppressRecord` re-entrancy guard in `scriptureHistoryStore.ts`.
- Fixed `arrangement: 'stacked'` across all 4 test files and added `renderHook(() => useScriptureFollowAlong())` tests.
- Quality gates verified: `npm run typecheck` **PASS** (0 errors), `eslint` on all 19 files **PASS** (0 errors, 0 warnings), Jest 6/6 suites (**52/52 tests**) **PASS**.

## Implementation Review — Pass 3 (3-Pass Cap Reached — Escalated to User)

- **Reviewer 1:** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`; noted 1-line import-path fix in `useScriptureFollowAlong.test.ts:12`).
- **Reviewer 2 (Defect-First & Safety):** **PASS** on all production code and live-service safety; **`CHANGES_REQUIRED`** solely on **Testing** due to 4 TypeScript type-hygiene issues in `tests/unit/hooks/useScriptureFollowAlong.test.ts` (lines 12, 101–111, 217, 222–244: relative path missing `src/`, missing `id`/`bookAbbreviation` on mock `ScriptureVerseInfo`, extra `slides: []` on mock `ProjectItem`, and `revision: 1` cast instead of `emptyStabilizedSnapshot()`).
- Per `.agents/rules/agentic-review.md` §3 (3-pass cap), paused before a 4th fix/review pass and reported to the user for approval.

### Post-Pass-3 Resolution (User Approved Option 1)

- Fixed all 4 test-file TypeScript hygiene issues in `tests/unit/hooks/useScriptureFollowAlong.test.ts` (fixed `../../../src/shared/transcriptStabilization` import, added `id`/`bookAbbreviation` to mock `ScriptureVerseInfo`, removed extra `slides` on mock `ProjectItem`, replaced `revision: 1` cast with `emptyStabilizedSnapshot()`) and aligned `liveSlideId: ''` / `liveId: ''` / `activeId: ''`.
- Re-verified Jest (`useScriptureFollowAlong.test.ts`, `scriptureHistoryStore.test.ts`) and ESLint (0 errors, 0 warnings).

## Completion Summary

Implemented `VRS-347` on branch `vrs-347`:

- Added pure bounded passage history stack (`src/shared/liveSuggestions/passageHistory.ts`) with same-chapter collapsing, 20-entry cap, bounce-back, non-scripture preservation, and slide-ID/reference key extraction supporting paginated, continuous range, hyphenated-translation, and international book references.
- Added pure deterministic `VerseFollowAlongTracker` (`src/shared/liveSuggestions/verseFollowAlong.ts`) with `O(1)` 600-char tail bounding, adaptive short-verse handling, mid-verse pause/commentary rejection, stabilizer-reset recovery, `setNextVerseText` async update without dwell/baseline loss, and double-advance cooldown.
- Added dedicated `useScriptureHistoryStore` (`src/renderer/src/stores/scriptureHistoryStore.ts`) subscribed to `usePresentationStore` `(liveSlides, liveSlideId)` with `suppressRecord` re-entrancy protection and `goBackToPreviousPassage()` respecting `presentationMode` and `isFrozen`.
- Added `useScriptureFollowAlong` (`src/renderer/src/hooks/useScriptureFollowAlong.ts`, mounted in `src/renderer/src/App.tsx`) gating `onStabilized` on `audioCaptureEnabled && scriptureFollowAlongMode !== 'off'`, preventing `loop: true` wrap-around, fetching `N+1` via `bible:getVersesByRange` + `buildScriptureSlidesFromCurrentSettings`, re-validating post-await state, and blocking `'auto-advance'` when frozen, blacked out, logo-only, cleared, or in live song mode.
- Added `scriptureFollowAlongMode` (`'off' | 'pre-stage' | 'auto-advance'`, default `'off'`) to `AppSettings`, `src/main/store.ts`, `settingsStore.ts`, `AudioSection.tsx`, and `settingsSearch.ts` (`section: 'ai'`).
- Added 1-click **"Back to `<ref>`"** chip (`passage-history-back-chip`) and **"Next ready"** badge (`follow-along-prestaged-badge`) in a `shrink-0` bar outside `stageRef` in `OutputPreview.tsx`.
