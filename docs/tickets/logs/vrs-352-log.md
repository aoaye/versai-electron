# VRS-352 Implementation Log

**Ticket:** VRS-352 — Add worship auto-follow: rolling Parakeet lyric evidence, global recovery scope and cross-section hysteresis  
**Branch:** `vrs-352`

---

## Design Review (2026-12-14)

- **Reviewer:** `50da70b8` (`research`, `Model: 'pro'`)
- **Scope Verdict:** **Keep as one cohesive ticket** (do not split; matcher, tracker hysteresis, coordinator, `WorshipFollowFeed`, and song context swap are verified together end-to-end).

### 1. Blast Radius & Scope Audit

- **Shared Lyric Tracking (`src/shared/lyricTracking/`):**
  - `evidence/types.ts`, `evidence/slideBagEvidence.ts` (new), `evidence/lexicalEvidenceMatcher.ts`, `evidence/index.ts`.
  - `tracker/policy.ts`, `tracker/types.ts`, `tracker/adaptiveLyricTracker.ts` (keep `LYRIC_TRACKER_POLICY_VERSION = 1`).
  - `coordinator/lyricTrackingCoordinator.ts` (`ingestTranscriptWindow`, shared `evaluateTranscriptWindow`, `onSongBound`/`onSongUnbound`, `localScopeMinConfidence`).
  - **Audit finding:** `lyricTrackingCoordinator.ts:663–668` and `adaptiveLyricTrackerAdapter.ts:108–113` already pass `anchorLineId`, NOT `{ currentLineId, currentOccurrenceId }`. However, they unconditionally try `mode: 'local'` first even in `IDLE`/`UNCERTAIN`/`REACQUIRING`/`AD_LIB`/`INSTRUMENTAL`, and `local` can score `>= 0.25` on shared Chorus/Bridge words and trap recovery; fixed by gating `local` on `mode === 'TRACKING' && confidence >= localScopeMinConfidence`.
  - **Long-song posting shortlist fix:** `recoveryCandidates` (`lexicalEvidenceMatcher.ts:151–191`) uses exact tokens + `tokens.slice(-12)`; when `slideBagEnabled` is true, also index phonetic keys and full window tokens so >64-line songs don't drop phonetic/long-window matches before scoring.
- **Main Transcription & Host (`src/main/`, `src/shared/`):**
  - `src/main/transcription/worshipFollowFeed.ts` (new): rolling 5 s / 2.5 s `ParakeetOfflineDecoder` feed consuming `VadPipeline.subscribeRawPcm` (reusing `pcm16ToFloat32` from `src/shared/audioPcm.ts`, skipping busy hops with `inFlight`, never queuing, aborting stale decodes on `stop`/`reset`).
  - `src/main/lyricTracking/lyricTrackingHost.ts`: lifecycle wiring for `WorshipFollowFeed`, pausing `TranscriptionHost` regular ASR capture while `WorshipFollowFeed` is active (resolved design decision below), and calling `TranscriptionHost.enterSongContext` / `exitSongContext` on song bind/unbind.
  - `src/shared/transcriptionContext.ts`, `src/main/transcription/transcriptionContextStack.ts`, `src/main/transcription/transcriptionHost.ts`, `src/main/transcription/sherpaZipformerEngine.ts`: add `mode?: TranscriptionModeId` on `TranscriptionContext`, `enterSongContext`/`exitSongContext` preserving base `layers` underneath `songOverride`, and fix `SherpaZipformerEngine` lines `351`/`395`/`456` so `context?.mode === 'song'` suppresses `DEFAULT_BOOK_NAMES` from `hotwords.txt` and `allowlist`.
- **Scripts & Tests:**
  - `scripts/lyric-field-benchmark/replayWorshipParakeet.ts` (new private-corpus replay lane), plus unit & integration tests under `tests/unit/shared/`, `tests/unit/transcription/`, and `tests/unit/lyricTracking/`.

### 2. Resolved Pre-Implementation Decisions

1. **CPU `<= 0.40 RTF` & avoiding dual Parakeet RAM:** While `WorshipFollowFeed` is active for a live Song (`parakeet-tdt-en` installed & Song bound), `TranscriptionHost.setCapturePaused(true)` pauses feeding raw/VAD PCM into the regular ASR engine (eliminating overlapping `Zipformer`/`Nemotron`/2nd-`Parakeet` CPU and keeping total worship CPU at Parakeet's ~0.36 RTF), and `setCapturePaused(false)` resumes immediately on song unbind. Decoder instantiation is deferred lazily to the first `pushFloat32` audio frame so `bindLiveSong` UI/IPC never stalls.
2. **Gating:** `WorshipFollowFeed` activates whenever a Song is bound live with audio capture active (including `'suggestions_only'`), without altering VRS-171/216/318/320/321 capability gates.
3. **Default-off backward compatibility:** `slideBagEnabled: false` and `crossSectionConfirmWindows: 1` by default; `localScopeMinConfidence` defaults to `0` unless configured for worship auto-follow, so all existing tracker/matcher tests pass unmodified.

---

## Private-Corpus Replay (`scripts/lyric-field-benchmark/replayWorshipParakeet.ts`)

- **Recording:** `C:\Users\aoaye\versai-corpora\blw-ireland-audio\raw\Other (Choir) - 2026-07-12 14-56-06.m4a` (_Praises from My Heart_ choir + band)
- **Primary 6 min 15 s (`375 s`) 4-slide deck (`[Verse 1]`, `[Verse 1b]`, `[Chorus]`, `[Bridge]`):**
  - `audioDurationSec`: `375 s` | `wallDecodeSec`: `127.38 s`
  - **`rtf`: `0.34`** (`<= 0.40` target met)
  - **`trackingLockPct`: `75.6%`** (`>= 70%` target met)
  - **`uniqueSlidesReached`: `4/4`** (Verse 1 `17.5 s`, Verse 1b `22.5 s`, Chorus `70.0 s`, Bridge `110.0 s`, `windowsDecoded`: `150`, `windowsSkippedBusy`: `0`, `slideTransitions`: `20`)
- **Full 25-min service file (`1514.2 s`):** `wallDecodeSec: 544.46 s`, **`rtf: 0.36`**, `windowsDecoded: 605`, `windowsSkippedBusy: 0`.
- **Plan divergence note:** Adding a second annotated corpus song (Implementation Plan step 6) is deferred to ongoing calibration (`VRS-331`).

---

## Implementation Review (2026-12-14)

### Iteration 1 — `CHANGES_REQUIRED`

- **Reviewer 1 (`07110041`, All 7 Dimensions):** UX / Performance / Architecture / Consistency **PASS**; Correctness / Edge cases / Testing **CHANGES_REQUIRED**.
- **Reviewer 2 (`4c2776f7`, Defect-First + Security):** Security / Performance / Architecture / Consistency **PASS**; Correctness / Edge cases / Testing **CHANGES_REQUIRED**.
- **Findings addressed:**
  1. **Direct Song A → Song B switch (`WorshipFollowFeed.start`, `LyricTrackingCoordinator.bindLiveSong`):** Re-entrant `start()` now calls `this.reset()` (incrementing `generation`, aborting `activeAbort`, and clearing `ring`), and `bindLiveSong` error catch invokes `onSongUnbound('bind_error')` so stale decodes and `setCapturePaused(true)` never leak across songs.
  2. **Incomplete pack / lazy-init fallback (`lyricTrackingHost.ts`, `WorshipFollowFeed.ts`):** `hasParakeetPackFiles()` now checks all 4 required files (`encoder.int8.onnx`, `decoder.int8.onnx`, `joiner.int8.onnx`, `tokens.txt`), and lazy `ensureDecoder()` failure calls `stop()` + `onUnavailable()` to unpause `TranscriptionHost` and fall back cleanly to regular ASR.
  3. **`pendingCrossSection` reset (`adaptiveLyricTracker.ts`):** Cleared `pendingCrossSection: null` in `handleManualAnchor`, manual-anchor hold, and `dwellMs < minDwellMs` hold.
  4. **SlideBag & Phonetic polish (`slideBagEvidence.ts`, `lexicalEvidenceMatcher.ts`):** Stripped plural `-s` before `-our → -or` (`honours` → `honor`), removed unused `extractSlideBagFromText`, and keyed `slideBagIndex` by `{ document, sourceRevision }`.
  5. **Expanded tests:** Added `manual_anchor` hysteresis reset test (`adaptiveLyricTracker.test.ts`), `pushPcm16` / `reset()` / `dispose()` / re-entrant `start()` / `onError` / `onUnavailable` tests (`worshipFollowFeed.test.ts`), `VadPipeline` → `WorshipFollowFeed` + song-switch abort + missing-pack fallback tests (`worshipFollowHost.test.ts`), and `setCapturePaused` test (`transcriptionHost.test.ts`).

### Iteration 2 — `CHANGES_REQUIRED` (Reviewer 1) / **PASS** (Reviewer 2)

- **Reviewer 2 (`11cd1b40`, Defect-First + Security):** **PASS** (verified Song A → Song B re-entrant `start()` abort, `bindLiveSong` error cleanup, 4-file `hasParakeetPackFiles()`, lazy `onUnavailable`, `pendingCrossSection` resets, `phoneticKey('honours')`, `SherpaZipformerEngine` `'song'` hotword suppression, IPC/path safety, and VRS-171/216 gates; 7/7 suites, 76/76 tests passed).
- **Reviewer 1 (`0af1afb7`, All 7 Dimensions):** UX / Edge cases / Performance / Testing / Architecture / Consistency **PASS**; Correctness **CHANGES_REQUIRED** pending 375 s 4-slide replay metrics in `vrs-352-log.md`.
- **Action taken:** Added `--start-sec` / `--duration-sec` to `replayWorshipParakeet.ts` and ran the 375 s 4-slide _Praises from My Heart_ replay (`0.34 RTF`, `75.6%` lock, `4/4` slides), recording results above.

### Iteration 3 — `CHANGES_REQUIRED` (Reviewer 1)

- **Reviewer 1 (`2a19c95f`, All 7 Dimensions):** UX / Edge cases / Performance / Testing / Architecture / Consistency **PASS**; Correctness **CHANGES_REQUIRED** for:
  1. `scripts/lyric-field-benchmark/replayWorshipParakeet.ts:78, 103`: `s.definitionId` does not exist on `LyricTrackingSlide` (must resolve via `occurrencesById[slide.occurrenceId]?.definitionId`).
  2. Missing Iteration 2 entry in `docs/tickets/logs/vrs-352-log.md`.
  3. Optional polish in `WorshipFollowFeed.ts`: reset `decoder = null` / `decoderResolved = false` on lazy unavailability so a repaired pack works without restart.
- **Fixes applied:** Updated `replayWorshipParakeet.ts` to resolve `definitionId` via `occurrencesById`, reset `decoder` / `decoderResolved` in `WorshipFollowFeed.ts`, and logged Iterations 2–3 here.

### Iteration 4 — **PASS** (Dual Independent Reviewers Complete)

- **Reviewer 1 (`0309a20d`, All 7 Dimensions):** **PASS** (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency — all PASS).
- **Reviewer 2 (`11cd1b40`, Defect-First + Security):** **PASS** (verified in Iteration 2; only `replayWorshipParakeet.ts`, `WorshipFollowFeed.ts` retry reset, and `vrs-352-log.md` changed since).

---

## Quality Gates

- `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (exit 0, 0 errors).
- `npx eslint --max-warnings=0` on all 23 VRS-352 source, script, and test files: **PASS** (exit 0, 0 warnings).
- `npx jest --maxWorkers=2` on all 9 affected suites (`lyricEvidenceMatcher.test.ts`, `adaptiveLyricTracker.test.ts`, `lyricTrackingCoordinator.test.ts`, `worshipFollowFeed.test.ts`, `worshipFollowHost.test.ts`, `transcriptionContextStack.test.ts`, `sherpaZipformerEngine.test.ts`, `transcriptionHost.test.ts`, `transcriptionHandlers.test.ts`): **PASS** (`Test Suites: 9 passed, 9 total`; `Tests: 85 passed, 85 total`).
- _(Note: repo-wide `npm run lint` and full `npm test` run in CI on the PR.)_

---

## Completion Summary

1. **Order-Insensitive Slide-Bag + Phonetic Evidence (`slideBagEvidence.ts`, `lexicalEvidenceMatcher.ts`, `evidence/types.ts`):**
   - Added default-off `slideBagEnabled` scoring combining `DEFAULT_WORSHIP_STOP_WORDS`, `phoneticKey` normalization (`honour`/`honours`/`honor`, `saviour`/`savior`, plural/`-ing`/`-ed` stems), slide-level `Math.max(baseScore, slideBag)`, and phonetic/full-window `recoveryCandidates` indexing for >64-line songs.
2. **Global Recovery Scope & Cross-Section Hysteresis (`lyricTrackingCoordinator.ts`, `adaptiveLyricTracker.ts`, `policy.ts`):**
   - Fixed unconditional `local` first-pass in `LyricTrackingCoordinator` so `IDLE`/`UNCERTAIN`/`REACQUIRING`/`AD_LIB`/`INSTRUMENTAL` and low-confidence `TRACKING` windows query `{ mode: 'global', maxCandidates: 64 }` directly; added `ingestTranscriptWindow` sharing `evaluateTranscriptWindow`.
   - Added default-off `crossSectionConfirmWindows` + `crossSectionFastConfidence` (`0.72`) in `AdaptiveLyricTracker`, clearing `pendingCrossSection` on `manual_anchor`, holds, and transitions.
3. **Rolling Parakeet Feed & Mode-Scoped Song Context (`worshipFollowFeed.ts`, `lyricTrackingHost.ts`, `transcriptionContextStack.ts`, `transcriptionHost.ts`, `sherpaZipformerEngine.ts`, `transcriptionContext.ts`):**
   - Built `WorshipFollowFeed` (5 s / 2.5 s raw-PCM ring buffer, busy-hop skip, re-entrant `start()` abort, lazy `ParakeetOfflineDecoder` init + `onUnavailable` fallback).
   - Wired `onSongBound` / `onSongUnbound` in `lyricTrackingHost.ts` to pause regular ASR capture (`setCapturePaused(true)` for `0.34 RTF`), enter/exit `TranscriptionContextStack` song override, and suppress Bible-book hotwords in `SherpaZipformerEngine` during songs.
4. **Private-Corpus Replay (`scripts/lyric-field-benchmark/replayWorshipParakeet.ts`):**
   - Verified `375 s` 4-slide _Praises from My Heart_ replay at **`0.34 RTF`**, **`75.6%` `TRACKING` lock**, and **`4/4` slides reached**.
