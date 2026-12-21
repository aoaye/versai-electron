# VRS-361 — Add context-gated voice cues to switch Bible versions and return to previous translation

## Design Review

**Reviewed against:** `main` (`87bd0e97`)
**Verdict:** **READY TO IMPLEMENT**

### 1. Blast Radius

- `src/shared/liveSuggestions/translationMentions.ts`: expand into the single canonical `KNOWN_BIBLE_TRANSLATIONS` catalog and export `InstalledTranslationInfo`, `TranslationMatchResult`, and `matchInstalledTranslation(query, installedBibles)` while preserving `detectMentionedTranslation` backwards compatibility.
- `src/shared/liveSuggestions/voiceNavigationCues.ts`: add `switch_translation` (`{ type: 'switch_translation'; targetTranslationQuery: string }`) and `prev_translation` (`{ type: 'prev_translation' }`) to `VoiceNavigationIntent`, add strict Tier-1 cue grammars (endpoint/final-gated for `switch_translation`), and validate `targetTranslationQuery` via `matchInstalledTranslation` so unrecognized words return `null` without consuming `VoiceNavigationCueGuard` cooldown or `utteranceId`.
- `src/shared/types.ts`: add `StageNotice` (`{ text: string; tone?: 'info' | 'warning' }`) and optional `stageNotice?: StageNotice | null` on `StagePayload`.
- `src/renderer/src/hooks/useAlignedScriptureSlides.ts`: add optional `primaryTranslationIdOverride?: string` to `buildScriptureSlidesFromCurrentSettings` and suppress `secondaryTranslationId` when it equals the override (avoiding duplicate e.g. `NIV + NIV` dual slides).
- `src/renderer/src/live/scriptureNavigation.ts`: add range-aware `fetchVersesRangeForTranslation` and `presentFetchedVersesIfValid` respecting `presentationMode` (`direct-live` vs `preview-live`) and `isLiveNavigationStillValid`.
- `src/renderer/src/stores/scriptureHistoryStore.ts`: track `previousTranslationId: string | null` + `setPreviousTranslationId` (cleared in `reset()`).
- `src/renderer/src/hooks/useFastPass1LiveActions.ts`: handle `switch_translation` and `prev_translation`, emit operator toasts (`Voice cue: Switched to NIV` / `Voice cue: Back to KJV` / warning for uninstalled or missing verse), and trigger `useOutputStore.getState().showStageNotice(...)` on missing translations.
- `src/renderer/src/stores/outputStore.ts`, `src/renderer/src/outputs/useOutputPayloadSync.ts`, `src/renderer/src/outputs/syncOutputPayloads.ts`, `src/renderer/src/utils/outputPayloads.ts`, `src/renderer/src/StageApp.tsx`: wire ephemeral auto-clearing `stageNotice` pill onto `StagePayload` and `StageApp` (hidden on blackout/logo, zero interference with operator manual Stage Notes, zero new IPC handlers).

### 2. Duplication Check

- Reuse `translationMentions.ts` as the single Bible translation/alias catalog instead of duplicating lists in `voiceNavigationCues.ts`.
- Reuse `VoiceNavigationCueGuard`, VRS-348's live gates (`isFrozen`, `outputMode`, `isLiveSongActive`, hold/snooze suppression), and `scriptureNavigation.ts` helpers.
- Do **not** write missing-translation notices to `stageRuntimeStore.message` (reserved for operator manual Stage Notes); use dedicated ephemeral `stageNotice` on `useOutputStore` → `StagePayload`.

### 3. Edge Cases & Failure Modes

1. **Already on target translation:** No-op; do not overwrite `previousTranslationId` with current translation.
2. **A → B → C → `"previous version"` → `"previous version"`:** Swap/toggle semantics (`C → B`, setting `previousTranslationId = C`, then `B → C`).
3. **Uninstalled recognized translation vs unrecognized words:** Recognized-but-uninstalled (e.g. Douay-Rheims, MSG, AMP) keeps audience output intact and shows non-blocking operator warning toast + auto-clearing stage monitor pill; unrecognized English words return `null` with zero toast, zero pill, and zero cooldown.
4. **Missing verse in target translation (e.g. Acts 8:37 in NIV):** Empty `getVersesByRange` leaves live output and `previousTranslationId` intact and shows a warning toast.
5. **Multi-verse live slides:** Preserve `[key.verseStart, key.verseEnd]` range via `getVersesByRange`.
6. **Stale async IPC race:** Re-check `isLiveNavigationStillValid(liveSlideId)` after every `await` before mutating Live/Preview or `previousTranslationId`.
7. **`preview-live` vs `direct-live`:** `direct-live` takes live and updates `previousTranslationId`; `preview-live` stages in Preview without mutating live output.

### 4. Test Plan

- `tests/unit/spokenTranslationMentions.test.ts`: `matchInstalledTranslation` (exact ID, spaced letters `"n i v"`, full names, custom installed Bibles, recognized-but-uninstalled, unrecognized phrases) + existing `detectMentionedTranslation` non-regression.
- `tests/unit/liveSuggestions/voiceNavigationCues.test.ts`: `switch_translation` & `prev_translation` phrases, endpoint/final gating, adversarial preaching negatives not consuming cooldown, Pass-1/Pass-2 deduplication, context gates.
- `tests/unit/hooks/useFastPass1LiveActions.test.ts`: end-to-end KJV → NIV → KJV, A→B→C bounce-back, already-on-target no-op, uninstalled fallback (toast + stage pill + operator Stage Note untouched), missing verse fallback, `preview-live` staging, stale async race, dual-translation dedup.
- Stage payload / `StageApp` test: `stageNotice` forwarding and rendering without affecting manual Stage Notes.

## Implementation Review Log

### Pass 1

- **Reviewer 1 (7-dimension):** `CHANGES_REQUIRED`
- **Reviewer 2 (defect-first & security):** `CHANGES_REQUIRED`
- **Findings fixed after Pass 1:**
  - `src/shared/liveSuggestions/translationMentions.ts`: verified `requireSuffix: true` on `MSG` so ambiguous `"the message"` returns `unrecognized` while `"MSG"` / `"the message bible"` / `"message version"` match cleanly.
  - `tests/unit/hooks/useFastPass1LiveActions.test.ts`: removed duplicate `alignSecondaryForPrimaryVerses` key in the `window.api.bible` mock.
  - `src/renderer/src/live/scriptureNavigation.ts` & `src/renderer/src/hooks/useFastPass1LiveActions.ts`: fixed mid-IPC `presentationMode` downgrade (`direct-live` → `preview-live`) so `presentFetchedVersesIfValid` stages to Preview and `previousTranslationId` is only updated when the slide actually goes live.
  - `tests/unit/liveSuggestions/voiceNavigationCues.test.ts`: added duplicate Pass-2 final `utteranceId` deduplication check for `switch_translation`.

### Pass 2

- **Reviewer 1 (7-dimension):** **`PASS`** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Reviewer 2 (defect-first & security):** **`PASS`** (0 blocking defects, security issues, or regressions).
- **Additional polish applied:** gated ambiguous bare aliases (`good news`, `passion`, `net`, `the message`) behind `requireSuffix: true` in `translationMentions.ts` and made `installedBibles.find` case-insensitive in `useAlignedScriptureSlides.ts`.

### Pass 3 (Final Allowed Pass)

- **Reviewer 1 (7-dimension):** `CHANGES_REQUIRED` (`UX`, `Performance`, `Testing`, `Architecture`, `Consistency`: `PASS`; `Correctness`, `Edge cases`: `CHANGES_REQUIRED`).
  - **Remaining item:** Bare `'net'` still matches `entry.code === 'NET'` because `matchesCode` (`translationMentions.ts:274-275`) doesn't check `entry.requireSuffix` for `NET`.
- **Reviewer 2 (defect-first & security):** **`PASS`** (0 blocking defects, security issues, or regressions).
- **Cycle broken per `.agents/rules/agentic-review.md` §3.** Awaiting user decision before starting a 4th fix/review pass.

### Pass 4 (User-Approved — Option 1)

- **Fix applied:** Updated `matchesCode` in `src/shared/liveSuggestions/translationMentions.ts:275-277` to require `!entry.requireSuffix || hasExplicitSuffix || entry.aliases.includes(entryCode)` so bare `'net'` returns `'unrecognized'` while `'NET Bible'`, `'MSG'`, `'GNT'`, and `'TPT'` behave accurately. Added assertions for `'good news'`, `'passion'`, `'net'`, and `'NET Bible'` in `tests/unit/spokenTranslationMentions.test.ts`.
- **Reviewer (7-dimension):** **`PASS`** (0 regressions, Pass 3 blocker cleanly resolved).

## Completion Summary

- Expanded `src/shared/liveSuggestions/translationMentions.ts` into a single canonical `KNOWN_BIBLE_TRANSLATIONS` catalog with `matchInstalledTranslation(query, installedBibles)` (exact IDs, spaced spoken acronyms like `"n i v"`, full names, custom installed Bibles, recognized-but-uninstalled versions, and `requireSuffix` protection on ambiguous words like `"the message"`).
- Added `switch_translation` (endpoint/final-gated) and `prev_translation` (prioritized before `go_back`) to `src/shared/liveSuggestions/voiceNavigationCues.ts` and updated `NEGATIVE_TRAILING_RE` lookahead.
- Added `previousTranslationId` tracking on `useScriptureHistoryStore`, `primaryTranslationIdOverride` + duplicate secondary suppression in `useAlignedScriptureSlides.ts`, range-aware `fetchVersesRangeForTranslation` / `presentFetchedVersesIfValid` in `scriptureNavigation.ts`, and `executeVoiceNavigationIntentWithFeedback` in `useFastPass1LiveActions.ts`.
- Wired ephemeral, auto-clearing (6 s) `stageNotice` pill across `src/shared/types.ts`, `outputStore.ts`, `useOutputPayloadSync.ts`, `syncOutputPayloads.ts`, `outputPayloads.ts`, and `StageApp.tsx` (hidden on blackout/logo, isolated from operator manual Stage Notes, zero new IPC handlers).
- Verified with Prettier + ESLint (exit 0 on all 15 touched files), `typecheck:node` (0 errors), and Jest (`spokenTranslationMentions.test.ts`, `voiceNavigationCues.test.ts`, `useFastPass1LiveActions.test.ts`: 3 suites, 15/15 passed).
