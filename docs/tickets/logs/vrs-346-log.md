# VRS-346 — Add custom church hotwords and cross-backend vocabulary correction

## Design Review

**Reviewed against:** `main` (`b0a2cf1c`, post `VRS-350`–`VRS-356` and `VRS-383`–`VRS-391`)  
**Verdict:** **PASS** (well-scoped as a single ticket; 3 codebase-drift plan adjustments incorporated into `docs/tickets/vrs-346.md`)

### 1. Blast Radius

#### New Files

- `src/shared/transcription/customHotwords.ts` — `CustomHotwordEntry`, `ParsedCustomHotwords`, `parseCustomHotwords`, `serializeCustomHotwords`, `normalizeCustomHotwordsSetting`, `customHotwordCanonicals`, bounds constants (`MAX_CUSTOM_HOTWORDS = 100`, `MAX_HOTWORD_TERM_LENGTH = 64`, `MAX_ALIASES_PER_ENTRY = 10`).
- `src/shared/textDistance.ts` — shared bounded `levenshteinDistance(a, b, maxDistance?)` extracted from `src/shared/lyricTracking/evidence/tokenEvidence.ts`.
- `src/main/transcription/hotwordCorrector.ts` — `HotwordCorrector` class + singleton (`getHotwordCorrector`, `setHotwordCorrectorForTests`) with precompiled exact-alias matcher and bounded phonetic/Levenshtein matcher.

#### Modified Files

- `src/shared/types.ts` (`AppSettings`, lines 460–490): add `customHotwords?: string`.
- `src/main/store.ts` (lines 62–137, 152–207, 218–265): add default `customHotwords: ''` and normalize on read/write via `normalizeCustomHotwordsSetting`.
- `src/renderer/src/stores/settingsStore.ts` (lines 144–153, 557–574): add `customHotwords: string` (default `''`) and hydrate from `settings:get`.
- `src/shared/transcriptionContext.ts` (lines 5–27, 43–105): add `readonly customVocabulary?: readonly string[]` to `TranscriptionContextLayers` and `TranscriptionContext`; suppress in `mode === 'song'`; keep non-evictable without shrinking the 120-token dynamic budget.
- `src/main/transcription/transcriptionContextStack.ts` (lines 15–80): store `private customVocabulary: readonly string[] = []` independently of transient `layers` so it survives `reset()` and `applyLayers(...)`, add `setCustomVocabulary(terms)`, and suppress during `songOverride` (`enterSongContext` / `exitSongContext`).
- `src/main/transcription/hotwords.ts` (lines 13–98): add `CUSTOM_HOTWORD_SCORE = 2.6`; emit `context?.customVocabulary` while keeping single-word `HOMOGRAPH_BOOKS` capped at `HOMOGRAPH_BOOK_SCORE` (`1.5`).
- `src/main/transcription/sherpaZipformerEngine.ts` (lines 459–473 `buildAllowlist`): include `this.activeContext?.customVocabulary ?? []` so `cleanDisplayTranscriptWords` and `reconcileDualPassText` preserve multi-word custom phrases.
- `src/main/transcription/transcriptionHost.ts` (lines 110–134): add `setCustomVocabulary(terms: readonly string[]): Promise<TranscriptionContext>` to forward rebuilt context without stopping/restarting capture.
- `src/main/ipc/handlers/transcription.ts` (lines 122–146): hydrate `TranscriptionHost` and `HotwordCorrector` on startup from `getAppSettings().customHotwords`; run `getHotwordCorrector().correct(hypothesis.text)` before `broadcastHypothesis` and `stabilizer.ingest` when `host.getContext().mode !== 'song'`.
- `src/main/ipc/handlers/settings.ts` (lines 31–35, 103–159): add `maybeApplyCustomHotwords(patch, clearKeys)` to live-update `TranscriptionHost` and `HotwordCorrector` on `settings:update` without restarting capture.
- `src/renderer/src/components/settings/sections/AudioSection.tsx` (lines 83–115, 320–450): add `<SettingsRow id="live-custom-hotwords" visible={show('live-custom-hotwords')}>` in the AI/transcription `SettingsGroup` using existing `Textarea`, `Button`, `SettingsRow`, and `SettingsFieldLabel`.
- `src/renderer/src/components/settings/settingsSearch.ts` (lines 406–450): register `{ id: 'live-custom-hotwords', section: 'ai', label: 'Custom hotwords & vocabulary', keywords: [...] }`.
- `src/shared/lyricTracking/evidence/tokenEvidence.ts` (lines 82–98): replace private `levenshtein` with shared `levenshteinDistance` from `src/shared/textDistance.ts`.

#### Existing Callers Checked

- `buildHotwordsContent` (`sherpaZipformerEngine.ts:356,400`, `tests/unit/transcription/hotwords.test.ts`) — backwards-compatible via optional `context?.customVocabulary`.
- `TranscriptionContextStack` (`transcriptionHost.ts:40,51,103,107`, `tests/unit/transcription/transcriptionContextStack.test.ts`) — backwards-compatible.
- `TranscriptionContext` / `buildTranscriptionContext` (`transcriptionContextStack.ts`, `hotwords.ts`, `sherpaZipformerEngine.ts`, `moonshineTransformersEngine.ts`, `utilityProtocol.ts`, `useTranscriptionContext.ts`) — plain `string[]` `customVocabulary` structured-clones cleanly across utility IPC.
- `getTranscriptionHost` (`ipc/handlers/audio.ts`, `settings.ts`, `transcription.ts`, `lyricTrackingHost.ts`, `serviceArchive/installRuntime.ts`, `transcriptPersistService.ts`) — no breaking changes.

#### Codebase Drift Noted (Since `vrs-346.md` Was Drafted)

1. **4-tier quality routing (`VRS-353`)**: Modes are now `'basic' | 'standard' | 'high' | 'ultra'`, and backends include `parakeet-tdt-en` (`High` standalone & `Ultra` second-pass) alongside `zipformer-en`, `nemotron-en`, `nemotron-multi`, `qwen-mixed`, and legacy `moonshine-base` / `whisper-tiny-en`.
2. **Settings Hub section split**: `SettingsHub.tsx` splits `AudioSection` across `audio` and `ai` using `SETTINGS_SEARCH_INDEX`. Transcription controls live in **`section: 'ai'`**, so `live-custom-hotwords` must register under `section: 'ai'`.
3. **Worship / song mode isolation (`VRS-352`)**: `TranscriptionContextStack` has `enterSongContext` / `exitSongContext`, and `WorshipFollowFeed` bypasses `TranscriptionHost` when Parakeet is installed. Custom hotwords must be suppressed in both `TranscriptionContextStack` and `HotwordCorrector` whenever `mode === 'song'`.
4. **`TranscriptDisplayPolisher`**: Gated independently by `settings.transcriptDisplayPolish === true` rather than `quality` mode.

### 2. Duplication Check

- **Levenshtein distance**: Already implemented privately in `src/shared/lyricTracking/evidence/tokenEvidence.ts:82–98` → extract shared `levenshteinDistance` into `src/shared/textDistance.ts` and import in both places.
- **`nonWordGuard.ts`**: Focused on BPE cleanup; keep separate from `HotwordCorrector` (which preserves user canonical casing).
- **Bible book protection**: Reuse existing Bible book display name list as `protectedWords` in `HotwordCorrector` rather than maintaining a second copy.
- **UI primitives**: Reuse existing `Textarea`, `Button`, `SettingsRow`, `SettingsFieldLabel` from `src/renderer/src/components/ui/index.ts`.

### 3. Interface Proposal

- **`src/shared/transcription/customHotwords.ts`**: `CustomHotwordEntry`, `ParsedCustomHotwords`, `parseCustomHotwords(raw)`, `serializeCustomHotwords(entries)`, `normalizeCustomHotwordsSetting(raw)`, `customHotwordCanonicals(entries)`.
- **`src/shared/transcriptionContext.ts` & `TranscriptionContextStack`**: Optional `customVocabulary?: readonly string[]`; `setCustomVocabulary(terms)`; non-evictable and automatically omitted when `mode === 'song'` / `songOverride !== null`.
- **`src/main/transcription/hotwordCorrector.ts`**: `HotwordCorrector` (`setEntries`, `getEntries`, `correct`) + singleton (`getHotwordCorrector`, `setHotwordCorrectorForTests`).
  - Placement: `registerTranscriptionHandlers` before `broadcastHypothesis` and `stabilizer.ingest` (bypassed when `host.getContext().mode === 'song'`), giving uniform coverage across Zipformer, Nemotron, Parakeet TDT, Qwen, Whisper, and Moonshine.
  - Pass 1: Precompiled longest-first escaped alias regex with Unicode word boundaries (`(?<![\p{L}\p{N}])...(?![\p{L}\p{N}])`).
  - Pass 2: Conservative phonetic key + bounded Levenshtein (`<= 1` for len 5–8, `<= 2` for len >= 9, min token len 5, `protectedWords` guard for Bible books & common short words, plus 2-word-to-1-canonical join check for splits like `"living stone"` → `"Livingstone"`).
- **Settings & IPC**: Persist `AppSettings.customHotwords?: string` via existing `settings:get` / `settings:update` (no new IPC channels).

### 4. Edge Cases & Failure Modes

- Malformed `canonical = alias` lines (`= foo`, `foo =`, multiple `=`, trailing commas, duplicate canonicals).
- Regex metacharacters in aliases (`St. John's (North)`, `C++`, `$mith`) — all literals escaped before regex compilation.
- Overlapping/nested aliases (`living stone church` vs `living stone`) — longest-first matching, no chained re-rewrites on already-replaced spans.
- Punctuation, possessives (`living stone's` → `Livingstone's`), curly apostrophes (`’`), accented Unicode, and hyphens.
- False-positive protection for `< 5` char words and all 66 Bible book names; Zipformer `HOMOGRAPH_BOOKS` capped at `1.5`.
- Live updates while audio capture is active (updates `HotwordCorrector` immediately and queues `TranscriptionHost` context rebuild on next utterance boundary without restarting capture).
- Empty input fast path (`if (this.isEmpty) return text`), `> 100` entries cap with UI truncation notice, `clearKeys: ['customHotwords']`, and non-string corrupt persisted value coercion.
- Song/worship mode suppression (`enterSongContext` / `exitSongContext`).
- `< 1 ms` per hypothesis performance budget (all regexes and phonetic buckets precompiled in `setEntries()` only).

### 5. Test Plan

- **Unit (`tests/unit/transcription/customHotwords.test.ts`)**: plain newline/comma entries, `canonical = alias1, alias2`, malformed lines, dedupe + alias merge, 100-entry / 64-char caps, round-trip serialization, non-string coercion.
- **Unit (`tests/unit/transcription/hotwordCorrector.test.ts`)**: explicit aliases, punctuation/possessives, regex special chars, longest-first overlap, no chained rewrites, phonetic + bounded Levenshtein across simulated Zipformer/Nemotron/Parakeet/Qwen/Whisper/Moonshine outputs (including 2-word split `"living stone"` → `"Livingstone"`), zero false positives on common English words and all 66 Bible book names, Unicode/apostrophes/hyphens, empty fast path, `< 1 ms` per hypothesis benchmark (100 entries × 100 hypotheses).
- **Unit (`tests/unit/transcription/hotwords.test.ts`)**: `CUSTOM_HOTWORD_SCORE` (`2.6`) emission and `HOMOGRAPH_BOOKS` (`1.5`) cap.
- **Unit (`tests/unit/transcription/transcriptionContextStack.test.ts`)**: non-eviction past 120 tokens, persistence across `reset()`, suppression during `enterSongContext` and restoration on `exitSongContext`.
- **Unit (`tests/unit/transcription/sherpaZipformerEngine.test.ts`)**: `buildAllowlist` protects multi-word `customVocabulary`; live `updateContext` queues rebuild without stopping capture.
- **Unit (`tests/unit/ipc/transcriptionHandlers.test.ts`)**: `HotwordCorrector` runs before `broadcastHypothesis` / `stabilizer.ingest`, bypassed in `song` mode, and `settings:update` live-updates both `TranscriptionHost` and `HotwordCorrector`.
- **Component (`tests/unit/components/AudioSection.test.tsx`)**: renders `live-custom-hotwords` in `ai` section, saves via `updateSettings`, shows `N / 100` counter + truncation warning, Clear button resets to `''`, `settingsSearch.ts` indexes `live-custom-hotwords` under `section: 'ai'`.
- **Quality gates**: `npm run typecheck`, `npm run lint`, `npm test`.

## Implementation Review — Pass 1

- **Reviewer 1 (UX / Correctness / Edge cases / Performance / Testing / Architecture / Consistency):** `CHANGES_REQUIRED`
  - Quality gates: `npm run typecheck` PASS; `npm run lint` FAIL (2 errors: `no-control-regex` in `customHotwords.ts`, `react-hooks/set-state-in-effect` in `AudioSection.tsx`; 10 Prettier warnings); targeted tests 5/5 suites, 37/37 passed.
  - Required fixes: remove `useEffect` `setState` in `AudioSection.tsx`, replace control-char regex in `customHotwords.ts`, fix Prettier warnings, remove dead `AliasRule` type, add missing wiring tests (`applyHypothesisHotwordCorrection` song-mode bypass).
- **Reviewer 2 (Defect-First & Security):** `CHANGES_REQUIRED`
  - Required fixes: preserve possessive suffix in `matchMultiWord`, allow curly apostrophe in Pass 1 `aliasRegex`, fix `AudioSection.tsx` `onBlur` vs Save/Clear race, check `matchSingleWord` exact-match against `base`/`compact`, call `applyCanonicalCase` on suffix-stripped base, tighten `allProtected` in `matchMultiWord`, add `.catch(...)` on `setCustomVocabulary(...)`, and bound raw input size in `parseCustomHotwords`.

### Changes Applied Between Pass 1 and Pass 2

- `src/shared/transcription/customHotwords.ts`: replaced `CONTROL_CHARS_RE` with `stripControlChars` char-code helper and added `MAX_RAW_CUSTOM_HOTWORDS_CHARS = 32_768`.
- `src/main/transcription/hotwordCorrector.ts`: removed dead `AliasRule`, allowed `['’]` in Pass 1 `aliasRegex`, preserved possessive suffixes in `matchMultiWord`, skipped `k` tokens on exact multi-word match, disallowed phonetic rewrites on all-protected multi-word spans, matched `matchSingleWord` exact-match against `base`/`compact`, passed suffix-stripped base to `applyCanonicalCase`, and exported Electron-free `applyHypothesisHotwordCorrection`.
- `src/main/ipc/handlers/settings.ts` & `src/main/ipc/handlers/transcription.ts`: attached `.catch(...)` to `setCustomVocabulary(...)` and used `applyHypothesisHotwordCorrection` inside `host.onHypothesis`.
- `src/renderer/src/components/settings/sections/AudioSection.tsx`: switched to `hotwordsDraftOverride` (no `useEffect` `setState`), added `onMouseDown={(e) => e.preventDefault()}` on Save/Clear buttons, and disabled Save when unchanged.
- Tests expanded in `customHotwords.test.ts`, `hotwordCorrector.test.ts` (including 100×10 alias benchmark and `applyHypothesisHotwordCorrection` song-mode bypass), and `AudioSection.test.tsx` (blur + truncation warning).
- `.agents/rules/agentic-review.md`: added the 3-pass review cap rule requested by the user in the same turn.

## Implementation Review — Pass 2

- **Reviewer 1:** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Reviewer 2:** **PASS** across all 7 dimensions + Security (no blocking defects or vulnerabilities; 5 minor non-blocking notes recorded).
- **Quality gates verified:**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (exit 0, 0 errors)
  - `npm run lint` (`eslint --cache .`): **PASS** (exit 0, 0 errors, 0 warnings)
  - Targeted Jest suites (`customHotwords.test.ts`, `hotwordCorrector.test.ts`, `hotwords.test.ts`, `transcriptionContextStack.test.ts`, `AudioSection.test.tsx`): **PASS** (5/5 suites, **41/41 tests passed**)
  - Full `npm test`: run in CI upon PR (not re-run locally in review pass).

## Completion Summary

Implemented `VRS-346` on branch `vrs-346`:

- Added shared `levenshteinDistance` (`src/shared/textDistance.ts`, reused by `tokenEvidence.ts`) and `src/shared/transcription/customHotwords.ts` (parser, serializer, caps, control-char stripping).
- Added `AppSettings.customHotwords`, persisted/normalized in `src/main/store.ts` and hydrated in `src/renderer/src/stores/settingsStore.ts`.
- Extended `TranscriptionContextLayers` / `TranscriptionContext` and `TranscriptionContextStack` with a permanent, non-evictable `customVocabulary` base layer (survives `reset()` and `>120` dynamic tokens, suppressed during `mode === 'song'`).
- Updated `buildHotwordsContent` (`CUSTOM_HOTWORD_SCORE = 2.6`, single-word `HOMOGRAPH_BOOKS` capped at `1.5`) and `SherpaZipformerEngine.buildAllowlist`.
- Implemented deterministic, cross-backend `HotwordCorrector` and `applyHypothesisHotwordCorrection` in `src/main/transcription/hotwordCorrector.ts`, wired into `transcription.ts` (startup hydration + pre-broadcast/pre-stabilizer correction bypassed in song mode) and `settings.ts` (live update on `settings:update` and `clearKeys` without restarting capture).
- Added **Custom hotwords & vocabulary** editor (`id="live-custom-hotwords"`) in `AudioSection.tsx` and indexed it under `section: 'ai'` in `settingsSearch.ts`.
- Also updated `.agents/rules/agentic-review.md` to cap the fix/review loop at 3 passes and break to report to the user if errors remain after pass 3.

### Issues Encountered & Resolved

- `hotwordCorrector.test.ts` initially failed on curly-apostrophe possessives (`Living stone’s`) because `s` altered the phonetic key; resolved via `splitPossessive` suffix preservation.
- `AudioSection.test.tsx` Clear test initially did not trigger `updateSettings` because the mock store stayed `''`; updated the test to seed `customHotwords` before Clear.
- Pass 1 caught `no-control-regex`, `react-hooks/set-state-in-effect`, multi-word possessives, curly apostrophes in Pass 1 `aliasRegex`, and `onBlur` vs Save/Clear race — all fixed and verified in Pass 2.
