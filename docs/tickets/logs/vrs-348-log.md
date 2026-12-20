# VRS-348 — Add context-gated voice navigation cues and fast Pass-1 live action path

## Design Review

**Reviewed against:** `main` (`cfb35b86`, post `VRS-346`, `VRS-347`, `VRS-350`–`VRS-359`, and Epic 52 `VRS-392`–`VRS-407`)  
**Verdict:** **PASS / PROCEED** (well-scoped as a single ticket; 4 codebase-drift adjustments incorporated into `docs/tickets/vrs-348.md`)

### 1. Blast Radius & Codebase Drift

#### New Files

- `src/main/transcription/asrThreads.ts` — shared backend-aware `resolveAsrNumThreads(mode, backendId, cpuCount?)`.
- `src/shared/liveSuggestions/voiceNavigationCues.ts` — pure `detectVoiceNavigationCue` + stateful `VoiceNavigationCueGuard` (per-`utteranceId` dedupe + `1,200 ms` cooldown, negative-context preaching filters, pause/reading gating).
- `src/renderer/src/live/scriptureNavigation.ts` — shared verse lookup & presentation helper (`resolveBookNumber`, `fetchVerseByNumber`, `fetchChapterBoundaryVerse`, `presentSingleVerse`) reused by both `useScriptureFollowAlong` (VRS-347) and `useFastPass1LiveActions` (VRS-348).
- `src/renderer/src/hooks/useFastPass1LiveActions.ts` — fast Pass-1 voice navigation cue listener (`onHypothesis`) + safety-gated action dispatcher + brief non-blocking toast feedback.

#### Modified Files

- `src/main/transcription/packedAsrEngine.ts` (lines 369, 411, 419, 696, 767): use `resolveAsrNumThreads(...)` and tag Pass-1 endpoint (`pass: 'pass1', isPass1Endpoint: true`) and Pass-2 final (`pass: 'pass2'`).
- `src/main/transcription/sherpaZipformerEngine.ts` (lines 369–377, 415, 508–576): use `resolveAsrNumThreads(...)`, emit Pass-1 endpoint (`kind: 'partial', pass: 'pass1', isPass1Endpoint: true`) before deferred async Pass-2 Whisper, serialize Pass-2 with `sessionGeneration` + `flushPending()`, and always emit an empty `final` if Pass-2 cleans to empty so `TranscriptStabilizer` retires `utteranceId`.
- `src/main/transcription/whisperSecondPassFinalizer.ts` (lines 103, 134): accept optional `numThreads` / `performanceMode`, defaulting via `resolveAsrNumThreads`.
- `src/main/transcription/parakeetOfflineDecoder.ts` (lines 10–16): align `dualPassParakeetThreads` with `asrThreads.ts`.
- `src/shared/transcription.ts` (lines 110–125): add optional `pass?: 'pass1' | 'pass2'`, `isPass1Endpoint?: boolean`, `precedingSpeechGapMs?: number` to `TranscriptionHypothesis`.
- `src/main/ipc/handlers/transcription.ts` (lines 144–165): compute `precedingSpeechGapMs` before `broadcastHypothesis` and attach it to the broadcast hypothesis.
- `src/shared/liveSuggestions/scriptureAutomationExecutor.ts` (lines 88–91): add `isHeldOrSnoozed(nowMs)` so voice cues respect VRS-394 hold/snooze without being blocked by the 5 s manual-click window.
- `src/shared/types.ts` (line 533), `src/main/store.ts` (lines 106, 180–186, 257–263), `src/renderer/src/stores/settingsStore.ts` (lines 171, 330, 626): add `voiceNavigationCuesEnabled?: boolean` (default `false`).
- `src/renderer/src/stores/scriptureHistoryStore.ts`: add `lastVerseReadingAtMs: number | null` + `recordVerseReadingActivity(atMs)` so short pause-gated cues can read VRS-347 reading state without duplicating `VerseFollowAlongTracker`.
- `src/renderer/src/hooks/useScriptureFollowAlong.ts`: reuse `scriptureNavigation.ts` and record `lastVerseReadingAtMs` on strong verse-reading progress.
- `src/renderer/src/components/settings/sections/AudioSection.tsx` (lines 108, 584) & `src/renderer/src/components/settings/settingsSearch.ts` (around line 608): add `SettingsToggleRow` `id="voice-navigation-cues"` registered under `section: 'ai'`.
- `src/renderer/src/App.tsx` (line 212): mount `useFastPass1LiveActions(toast)` right after `useScriptureFollowAlong()`.

#### Codebase Drift Noted

1. **4-tier `SystemPerformanceMode` (`basic | standard | high | ultra`)**: Replaces legacy `'low-power' | 'balanced' | 'quality'`.
2. **2026-12-13 Nemotron 2-thread optimum**: On `<= 8` logical cores, `nemotron-en` / `nemotron-multi` stay at `2` threads (RTF 0.457 vs 0.595 at 4 threads); scaling is backend-aware (`qwen-mixed` up to 6 on 12+ cores, `whisper-second-pass` / `parakeet-tdt-en` up to 4).
3. **Existing VRS-355 / VRS-347 / `UtteranceAssembler` fast-paths**: `TranscriptStabilizer` already supports `partial` → `final` per `utteranceId`, `PackedAsrEngine.finalizeOnline` already emits Pass-1 `partial` before async Parakeet Pass-2, `UtteranceAssembler` already bypasses `throttleMs: 800` on `PROVISIONAL_REFERENCE_CUE_RE`, and `useScriptureFollowAlong` already consumes `onStabilized`.
4. **VRS-394 hold/snooze + `section: 'ai'`**: Voice cues respect `isHeldOrSnoozed(nowMs)` and register under `section: 'ai'` in `settingsSearch.ts`.

### 2. Duplication Check

- Reuse `parseEnglishNumberAt` (`src/shared/spokenNumbers.ts`) for spoken verse numbers (`"fourteen"`, `"twenty-three"`, `"14"`).
- Reuse `isScriptureSlide`, `extractScripturePassageKey`, `useScriptureHistoryStore.goBackToPreviousPassage()`, `buildScriptureSlidesFromCurrentSettings`, `applyDoubleClickSlideLive`, `window.api.bible.getVersesCount`, `window.api.bible.getVersesByRange`, and `precedingSpeechGapMs`.
- Extract shared `src/renderer/src/live/scriptureNavigation.ts` between VRS-347 and VRS-348.

### 3. Interface Proposal

- **`VoiceNavigationIntent`**: `next_verse | prev_verse | go_back | jump_to_verse(verse) | chapter_start | chapter_end | prev_chapter_start | prev_chapter_end`.
- **Two-tier grammar + negative-context guards**:
  - Tier 1 (explicit): `"next verse"`, `"previous verse"`, `"go back"`, `"jump/look/go/turn to verse <N>"`, `"beginning/start/first verse of the chapter"`, `"end/last verse of the chapter"`, `"first/last verse of the previous chapter"`.
  - Tier 2 (pause/reading-gated): `"next"`, `"move on"`, `"keep going"` require `<= 4` words, zero trailing words, and `precedingSpeechGapMs >= 600` OR `recentlyReadLiveVerse === true`.
  - Gate `jump_to_verse` on `isPass1Endpoint || kind === 'final'` so `"jump to verse twenty"` does not fire before `"twenty-three"` finishes.
- **`resolveAsrNumThreads(mode, backendId, cpuCount)`**: backend-aware thread sizing honoring the 2026-12-13 Nemotron benchmark.
- **Fast Pass-1 in `SherpaZipformerEngine`**: emit `kind: 'partial', pass: 'pass1', isPass1Endpoint: true` before deferred async Pass-2 Whisper `final` (`pass: 'pass2'`) with same `utteranceId` and `sessionGeneration` cancellation.

### 4. Edge Cases & Failure Modes

- Mid-sentence preaching false triggers (`"next week"`, `"the next verse of the song"`, `"go back to your seats"`, `"Romans 8 verse 1"`).
- Spoken number partial truncation (`"verse twenty"` → `"verse twenty-three"`).
- Out-of-range verse jumps (`verse > count` or `<= 0` or `> 176`).
- Chapter 1 `"previous chapter"` and single-chapter books (`chapter - 1 < 1` → graceful no-op).
- Triple arrival (`Pass-1 partial` → `Pass-1 endpoint` → `Pass-2 final`) deduplicated by `utteranceId` + `1,200 ms` cooldown.
- Empty Pass-2 result after Pass-1 endpoint still emits empty `final` so `TranscriptStabilizer` never stalls `utteranceQueue`.
- Output safety (`isFrozen`, `outputMode !== 'live'`, `isLiveSongActive()`, `isHeldOrSnoozed`), continuous-layout `verseStart`/`verseEnd`, and post-await `liveSlideId` race re-verification.

### 5. Test Plan

- `tests/unit/transcription/asrThreads.test.ts`: 2/4/8/12/16-core × 4-tier × all backends matrix (asserting Nemotron stays at 2 on `<= 8` cores).
- `tests/unit/liveSuggestions/voiceNavigationCues.test.ts`: all 8 intent types, spoken numbers, pause/reading gating, adversarial preaching sentences (zero false positives), `VoiceNavigationCueGuard` dedupe/cooldown, and `jump_to_verse` endpoint gating.
- `tests/unit/transcription/sherpaZipformerEngine.test.ts` + `transcriptStabilizer.test.ts`: mocked 1,500 ms Pass-2 delay proving `< 50 ms` Pass-1 endpoint emission, no double commit, empty Pass-2 queue retirement, and `stop()` cancellation.
- `tests/unit/hooks/useFastPass1LiveActions.test.ts`: `< 500 ms` dispatch under 1,500 ms Pass-2 delay, zero double-fire on Pass-2 arrival, out-of-range / chapter-1 / frozen / blackout / song / VRS-394 snooze / async race guards, and `AudioSection` / `settingsSearch` (`section: 'ai'`) coverage.
- Quality gates: `npm run typecheck`, `npm run lint`, `npm test`.

## Implementation Review — Pass 1

- **Reviewer 1:** `CHANGES_REQUIRED` — `"go back to the previous passage"` blocked by `NEGATIVE_TRAILING_RE` (`to\s+the`), `lastVerseReadingAtMs` dead when Follow-Along is `'off'` (tooltip mismatch), uncaught throw in deferred Pass-2 `finalizer.transcribe` leaving `utteranceId` stuck in `TranscriptStabilizer`, and in-deck `jump_to_verse` awaiting `resolveBookNumber` unnecessarily.
- **Reviewer 2 (Defect-First & Safety):** `CHANGES_REQUIRED` — same `finalizer.transcribe` `try/catch` deadlock guard, `go_back` `isScriptureSlide` defense-in-depth inside `executeVoiceNavigationIntent`, `NEGATIVE_TRAILING_RE` evaluated against `trimmedAll` instead of `lastClause`, and `TS2345` (`ToastType`).

### Changes Applied Between Pass 1 and Pass 2

- `src/shared/liveSuggestions/voiceNavigationCues.ts`: exempted `to the previous passage` in `NEGATIVE_TRAILING_RE`, scoped guard to `lastClause`, and removed duplicate `go back to the previous passage` branch.
- `src/main/transcription/sherpaZipformerEngine.ts`: wrapped `finalizer.transcribe` in `try/catch` inside `setImmediate` so Pass-1 fallback `final` always emits and retires `utteranceId`.
- `src/renderer/src/hooks/useFastPass1LiveActions.ts`: imported `ToastType` (fixes `TS2345`), moved `isScriptureSlide(currentSlide)` guard above `go_back`, and checked in-deck `liveSlides` for `jump_to_verse` before `resolveBookNumber`.
- `src/renderer/src/components/settings/sections/AudioSection.tsx`: clarified tooltip that reading-activity gating applies when Follow-Along is enabled.
- Tests updated in `voiceNavigationCues.test.ts` (`"go back to the previous passage"`, `"return to the previous passage"`, prior-clause isolation), `sherpaZipformerEngine.test.ts` (`finalizer.transcribe` throw fallback + `30_000` ms timeout matching `< 2.0` RTF assertion on `jfk.wav`), and `useFastPass1LiveActions.test.ts` (`ToastType` call assertion).

## Implementation Review — Pass 2

- **Reviewer 1:** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Reviewer 2 (Defect-First & Safety):** **PASS** across all areas (no blocking defects, regressions, or live-service safety issues).
- **Quality gates verified:**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (exit 0, 0 errors)
  - `eslint` on all 24 `VRS-348` files: **PASS** (exit 0, 0 errors, 0 warnings)
  - Targeted Jest suites (`asrThreads`, `voiceNavigationCues`, `useFastPass1LiveActions`, `useScriptureFollowAlong`, `AudioSection`, `packedAsrEngine`, `sherpaZipformerEngine`): **7/7 suites PASS** (67/67 tests passing across latest runs).

## Completion Summary

Implemented `VRS-348` on branch `vrs-348`:

- Added backend-aware `resolveAsrNumThreads` (`src/main/transcription/asrThreads.ts`) honoring 4-tier `SystemPerformanceMode` (`basic | standard | high | ultra`) and keeping Nemotron at 2 threads on `<= 8` logical cores per the 2026-12-13 i7-8565U benchmark; wired into `PackedAsrEngine`, `SherpaZipformerEngine`, `WhisperSecondPassFinalizer`, and `parakeetOfflineDecoder`.
- Extended `TranscriptionHypothesis` (`src/shared/transcription.ts`) with `pass`, `isPass1Endpoint`, and `precedingSpeechGapMs`, attached `precedingSpeechGapMs` before `broadcastHypothesis` (`src/main/ipc/handlers/transcription.ts`), tagged `PackedAsrEngine.finalizeOnline`, and updated `SherpaZipformerEngine.finalizeSegment` to emit Pass-1 endpoint immediately before deferred async Pass-2 Whisper (with `try/catch` fallback, `allowEmpty` queue retirement, `flushPending()`, and `sessionGeneration` cancellation).
- Implemented `detectVoiceNavigationCue` and `VoiceNavigationCueGuard` (`src/shared/liveSuggestions/voiceNavigationCues.ts`) for all 8 intents (`next_verse`, `prev_verse`, `go_back`, `jump_to_verse`, `chapter_start`, `chapter_end`, `prev_chapter_start`, `prev_chapter_end`), reusing `parseEnglishNumberAt`, pause/reading gating on short cues, negative-context preaching filters, endpoint gating on `jump_to_verse`, and `utteranceId` dedupe + `1,200 ms` cooldown.
- Added `voiceNavigationCuesEnabled` (default `false`) across `AppSettings`, `src/main/store.ts`, `settingsStore.ts`, `AudioSection.tsx`, and `settingsSearch.ts` (`section: 'ai'`), and `isHeldOrSnoozed(nowMs)` on `ScriptureAutomationSuppression`.
- Extracted shared `src/renderer/src/live/scriptureNavigation.ts` between `useScriptureFollowAlong` and `useFastPass1LiveActions` (mounted in `src/renderer/src/App.tsx`) with brief toast feedback, full safety gates, and post-await `liveSlideId` re-verification.
