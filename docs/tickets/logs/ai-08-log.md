# AI-08 Implementation Log

## Design Review

### 1. Blast Radius

- `src/main/speakerDiarization/worshipSpanGuard.ts` (new): Extracts active song / choir spans from `service_events` + `service_timeline`, masks active song PCM frames so harmonies never pollute speaker clustering, and labels overlapping turns as `cluster_worship_song`.
- `src/main/speakerDiarization/clusterCentroidStore.ts` (new): Computes L2-normalized speaker centroid vectors, persists run-scoped centroids atomically under `userData/diarization/centroids/`, supports purge on run deletion, and matches centroids across runs (`AI-20` foundation). Stored outside `src/shared/speakerDiarization/` and outside SQLite diarization tables to preserve VRS-276 `FORBIDDEN_IDENTITY_COLUMNS` invariants.
- `src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter.ts` (new): Resolves local `sherpa-onnx` Reverb/Pyannote segmentation + 3D-Speaker embedding models, reads mono 16 kHz PCM16 WAV recordings, masks worship spans, runs `OfflineSpeakerDiarization` + `SpeakerEmbeddingExtractor`, aligns transcript segments to anonymous `speaker_1`, `speaker_2`, ... clusters, computes normalized centroids, and falls back gracefully to `manualBaselineAdapter` when models or readable audio are absent.
- `src/main/speakerDiarization/speakerDiarizationHost.ts`: Wires `loadWorshipSpansForRun`, selects `createSherpaSpeakerDiarizationAdapter` when local diarization models are present (preserving `manualBaselineAdapter` fallback), saves computed cluster centroids after `COMPLETE`, and purges centroid files in `deleteDiarizationForRun`.
- `src/renderer/src/components/serviceReview/` (`speakerClusterColour.ts`, `SpeakerClusterLegend.tsx`, `SpeakerTurnList.tsx`, `SpeakerAssignmentBar.tsx`): Adds shared `formatSpeakerClusterLabel` formatting `cluster_worship_song` → `Worship / Song` and `speaker_N` → `Speaker N` while keeping legacy `'unknown'` / `'speaker_b'` strings unchanged.
- Tests: `tests/unit/speakerDiarization/sherpaSpeakerDiarization.test.ts` (new) + `tests/unit/speakerDiarization/*.test.ts` + `tests/unit/components/serviceReviewSpeakersPanel.test.tsx`.

### 2. Duplication Check

- Reuses `sherpa-onnx-node` (`OfflineSpeakerDiarization`, `SpeakerEmbeddingExtractor`, `SpeakerEmbeddingManager`) already bundled for ASR/VAD instead of introducing a separate native runtime.
- Reuses `findFinalizedRecordingForRun`, `getRecordingsDir`, `diarizationRepository`, `serviceEventRepository.list`, and `serviceTimelineRepository.getCurrentTimeline`.
- Extracts a single shared `formatSpeakerClusterLabel` helper across `SpeakerClusterLegend`, `SpeakerTurnList`, and `SpeakerAssignmentBar`.

### 3. Interface Proposal

- `worshipSpanGuard.ts`: `WorshipTimeSpan`, `WORSHIP_CLUSTER_LABEL`, `WORSHIP_GUARD_NOTE`, `extractActiveSongSpans`, `maskWorshipAudio`, `isSpanGuardedAsWorship`.
- `clusterCentroidStore.ts`: `ClusterCentroidEntry`, `RunClusterCentroidsFile`, `computeNormalizedCentroid`, `cosineSimilarity`, `saveRunClusterCentroids`, `loadRunClusterCentroids`, `purgeRunClusterCentroids`, `matchCentroidAgainstStored`.
- `sherpaSpeakerDiarizationAdapter.ts`: `resolveDiarizationModelPaths`, `readWavMono16k`, `createSherpaSpeakerDiarizationAdapter`.

### 4. Edge Cases & Failure Modes

- Missing ONNX diarization weights or unreadable WAV file → logs warning and falls back cleanly to `manualBaselineAdapter.run(input)`.
- Open-ended `SONG_STARTED` / active `AGENDA_ITEM_DISPLAYED (itemType: 'song')` without explicit `SONG_ENDED` → closed at next non-song `AGENDA_ITEM_DISPLAYED` or `SERVICE_ENDED`.
- VRS-276 `FORBIDDEN_IDENTITY_COLUMNS` static invariant (`diarizationNoIdentityInvariant.test.ts`) → keep centroid persistence outside `src/shared/speakerDiarization/*` and SQLite diarization tables, and never declare forbidden keys in `speakerDiarizationHost.ts`.
- VRS-275 synthetic gate invariant (`diarizationProfile.test.ts`, `diarizationGates.test.ts`) → leave `SELECTED_DIARIZATION_PROFILE` untouched.

### 5. Test Plan

- `tests/unit/speakerDiarization/sherpaSpeakerDiarization.test.ts`: Multi-speaker shared-mic separation + returning speaker re-association, choir/active-song PCM masking & `cluster_worship_song` labeling, L2 centroid normalization & atomic disk persistence + cross-service cosine match + purge, and `manualBaselineAdapter` fallback on missing models or native error.
- Run `npm run typecheck`, `npm run lint`, `npm run benchmark:diarization`, `tests/unit/speakerDiarization/`, `tests/unit/repositories/diarizationRepository.test.ts`, and `tests/unit/components/serviceReviewSpeakersPanel.test.tsx`.

## Implementation Review — Iteration 1

**Reviewer:** Independent fresh `self` subagent (`44e5cebf-d836-4272-bd7b-6a3ae0433a81`)  
**Verdict:** `CHANGES_REQUIRED`

### Findings

1. **Performance / ML Isolation (High):** `OfflineSpeakerDiarization` and `SpeakerEmbeddingExtractor` ran synchronously in the Electron main process instead of an isolated Electron `utilityProcess` worker serialized through `scheduleMl`, risking main-thread / Live UI stalls and IPC timeouts on long recordings.
2. **WAV Resampling & Validation:** `readWavMono16k` accepted non-PCM (`audioFormat !== 1`) headers and used un-filtered linear interpolation when decimating 48 kHz -> 16 kHz, risking high-frequency aliasing in speaker embeddings.
3. **Electron Sandbox Flag:** `SpeakerEmbeddingExtractor.compute(stream)` omitted `enableExternalBuffer = false`.
4. **Worship Span Guard Edge Cases:** Timeline `song` linked resources fell back to `seg.endServiceUs` when `endServiceUs` was missing, `openLyricStartUs` did not close on `SONG_ENDED` / non-song `AGENDA_ITEM_DISPLAYED` transitions, `isSpanGuardedAsWorship` summed raw unmerged spans (double-counting overlaps), and `maskWorshipAudio` lacked an `inPlace` option for exclusive buffers.
5. **Cluster Pruning & Gap Computation:** `sherpaSpeakerDiarizationAdapter` could retain clusters with `sourceTurnCount === 0`, and combined raw + worship turns without transcript segments did not recompute `gapAfterUs` after sorting.
6. **Host Provenance, Event Pagination & Centroid Purge Gaps:** `loadWorshipSpansForRun` capped events at 5000 without paging, `runDiarizationOnce` ignored custom `options.adapter.profileId`, used baseline `configVersion` for Sherpa runs, did not update `profileId`/`configVersion` on runtime fallback, left `saveRunClusterCentroids` inside the main `try` block after DB completion, and `purgeServiceUnderstandingForRun` / `discardRun` did not clean up centroid files.
7. **UI Label Formatting Consistency:** `SpeakerEditToolbar` and `serviceReviewStore.selectSpeaker` still rendered raw keys (`speaker_1`, `cluster_worship_song`) instead of `formatSpeakerClusterLabel`.

### Remediation Applied (Iteration 2)

- Added isolated utility process worker (`src/main/speakerDiarization/utilityProtocol.ts`, `utilityEntry.ts`, `sherpaSpeakerDiarizationRunner.ts`), wired `diarizationUtility` + `sherpa-onnx-node` externalization in `electron.vite.config.ts`, and routed `createSherpaSpeakerDiarizationAdapter` through `getElectronUtilityFork` + `scheduleMl({ class: 'structured-gen' })` with abort kill and baseline fallback.
- Updated `readWavMono16k` to validate `fmt ` + `audioFormat === 1`, apply a 7.2 kHz 2nd-order Butterworth anti-aliasing low-pass before `downsampleTo16kHz`, and pass `extractor.compute(stream, false)`.
- Updated `worshipSpanGuard.ts` (`res.endServiceUs` strict check, `openLyricStartUs` closing on song/agenda transitions, `mergeSpans` in `isSpanGuardedAsWorship`, and `inPlace` masking option).
- Added zero-turn cluster pruning + sequential renumbering + centroid label remapping and post-sort `gapAfterUs` calculation.
- Updated `diarizationRepository.ts`, `speakerDiarizationHost.ts`, `serviceUnderstandingPurge.ts`, `serviceEventRepository.ts`, `SpeakerEditToolbar.tsx`, and `serviceReviewStore.ts`, plus expanded unit test suites across all paths.

## Implementation Review — Iteration 2

**Reviewer:** Independent fresh `self` subagent (`e42cffb1-6b8f-416d-b08c-5fe88bb9fd7a`)  
**Verdict:** `CHANGES_REQUIRED` (UX: `PASS`, Correctness: `PASS`, Edge cases: `PASS`, Performance: `CHANGES_REQUIRED`, Testing: `PASS`, Architecture: `CHANGES_REQUIRED`, Consistency: `CHANGES_REQUIRED`)

### Blocking Finding

- `electron-builder.yml` omitted `- out/main/diarizationUtility.js` from `asarUnpack` (unlike `transcriptionUtility.js`, `structuredGenerationUtility.js`, `embeddingUtility.js`, and `chunks/**`). In packaged Electron builds, `resolveUtilityModulePath(__dirname, 'diarizationUtility.js')` + `getElectronUtilityFork` would throw on `app.asar.unpacked` and silently fall back to synchronous main-process execution.

### Non-Blocking Hardening Also Addressed

- Wrapped `child.postMessage({ type: 'run', ... })` inside `runViaUtilityProcess` (`sherpaSpeakerDiarizationAdapter.ts`) in `try / catch` calling `cleanup(); reject(...)`.
- Rejected malformed `channels <= 0 || channels > 16` in `readWavMono16k` (`sherpaSpeakerDiarizationRunner.ts`) instead of clamping `0` channels up to `1`.

### Remediation Applied (Iteration 3)

- Added `- out/main/diarizationUtility.js` to `asarUnpack` in `electron-builder.yml`.
- Wrapped `child.postMessage` in `sherpaSpeakerDiarizationAdapter.ts` and validated `channels` bounds (`1..16`) in `sherpaSpeakerDiarizationRunner.ts` with a unit test in `sherpaSpeakerDiarization.test.ts`.

## Implementation Review — Iteration 3

**Reviewer:** Independent fresh `self` subagent (`4fdaf091-74d4-4dcc-be15-9fdf38f5d14d`)  
**Verdict:** `PASS` across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`)

### Verified Evidence

- **`npm run typecheck`:** Exited `0` (`tsconfig.node.json` + `tsconfig.web.json`, 0 errors).
- **`npm run lint`:** Exited `0` (0 errors; 1 pre-existing warning in `src/renderer/src/App.tsx:997:5`).
- **`npm run build`:** Exited `0`; emitted `out/main/index.js`, `out/main/diarizationUtility.js` (1,909 B), and `out/main/chunks/sherpaSpeakerDiarizationRunner-DHrIGalr.js` (30,613 B), matching `electron-builder.yml` `asarUnpack`.
- **`npm run benchmark:diarization`:** Exited `0` (`Fixture valid: synthetic-corpus.v1.json (sessions=12)`, `selectedProfile: "manual_baseline"`, `liveDiarizationAllowed: false`).
- **Jest targeted suites:** `15 passed, 15 total` suites, `125 passed, 125 total` tests (`sherpaSpeakerDiarization.test.ts` 9, `sherpaHostAndPurge.test.ts` 4, `speakerDiarizationHost.test.ts` 10, `manualBaselineAdapter.test.ts` 6, `diarizationNoIdentityInvariant.test.ts` 9, `diarizationAdapters.test.ts` 7, `diarizationGates.test.ts` 7, `diarizationProfile.test.ts` 7, `diarizationPrivacy.test.ts` 3, `diarizationScoring.test.ts` 1, `diarizationRepository.test.ts` 10, `serviceEventRepository.test.ts` 11, `speakerIdentityRepository.test.ts` 30, `serviceReviewSpeakersPanel.test.tsx` 9, `serviceReviewWorkspace.test.tsx` 2).

## Completion Summary

### What Was Implemented

1. **Sanctuary `sherpa-onnx` Speaker Diarization & ML Utility Worker Isolation:**
   - Added `src/main/speakerDiarization/utilityProtocol.ts`, `src/main/speakerDiarization/utilityEntry.ts`, and `src/main/speakerDiarization/sherpaSpeakerDiarizationRunner.ts`, plus registered `diarizationUtility` / `sherpa-onnx-node` externalization in `electron.vite.config.ts` and `out/main/diarizationUtility.js` unpacking in `electron-builder.yml`.
   - `src/main/speakerDiarization/sherpaSpeakerDiarizationAdapter.ts` routes production execution through `getElectronUtilityFork` + `scheduleMl({ class: 'structured-gen' })` with abort child termination and clean fallback to `manualBaselineAdapter` when local ONNX weights or valid audio are unavailable.
   - `readWavMono16k` validates WAV `fmt ` headers (`audioFormat === 1`, `1 <= channels <= 16`, `bitsPerSample === 16`), applies a 7.2 kHz 2nd-order Butterworth anti-aliasing low-pass filter before `downsampleTo16kHz`, prunes zero-turn clusters with sequential `speaker_N` renumbering, and computes post-sort `gapAfterUs` across interleaved turns.
2. **Active Song / Choir Worship Span Guard:**
   - Added `src/main/speakerDiarization/worshipSpanGuard.ts` to extract and merge active song spans from paginated `service_events` (`SONG_STARTED`, `SONG_ENDED`, `AGENDA_ITEM_DISPLAYED`, `LYRIC_TRACKER_STATE_CHANGED`, `SERVICE_ENDED`) and `service_timeline` song resources, mask overlapping PCM audio before diarization, filter overlapping clusters, and label guarded turns `cluster_worship_song` (`Worship / Song`).
3. **Centroid Voiceprint Persistence & Purge Safety:**
   - Added `src/main/speakerDiarization/clusterCentroidStore.ts` to extract L2-normalized per-cluster centroids via `SpeakerEmbeddingExtractor.compute(stream, false)` (mapped to surviving cluster labels), persist atomically under `userData/diarization/centroids/<diarizationRunId>.json`, and expose `cosineSimilarity` / `matchCentroidAgainstStored` for `AI-20`.
   - Wired centroid persistence (non-fatal after SQLite commit) and provenance tracking in `speakerDiarizationHost.ts` and `diarizationRepository.ts`, and wired centroid file cleanup across `deleteDiarizationForRun`, `purgeServiceUnderstandingForRun`, and `discardRun` (`serviceEventRepository.ts`).
4. **Service Review Operator Labels:**
   - Added shared `formatSpeakerClusterLabel` in `src/renderer/src/components/serviceReview/speakerClusterColour.ts` and applied it across `SpeakerClusterLegend.tsx`, `SpeakerTurnList.tsx`, `SpeakerAssignmentBar.tsx`, `SpeakerEditToolbar.tsx`, and `serviceReviewStore.ts`.

### Issues Resolved During Review

- **Iteration 1 -> Iteration 2:** Moved `sherpa-onnx-node` execution out of Electron main into `utilityProcess` serialized via `scheduleMl`, added 7.2 kHz Butterworth anti-aliasing and `audioFormat === 1` checks, passed `enableExternalBuffer = false` to `SpeakerEmbeddingExtractor.compute`, fixed `worshipSpanGuard` edge cases (open lyric closing, unmerged overlap inflation, missing timeline resource `endServiceUs`), added zero-turn cluster pruning + post-sort `gapAfterUs`, wired `purgeRunClusterCentroids` into `purgeServiceUnderstandingForRun` / `discardRun`, recorded accurate `profileId` / `configVersion` (and fallback updates) in `speakerDiarizationHost.ts` + `diarizationRepository.ts`, and formatted labels in `SpeakerEditToolbar.tsx` + `serviceReviewStore.ts`.
- **Iteration 2 -> Iteration 3:** Unpacked `out/main/diarizationUtility.js` in `electron-builder.yml` `asarUnpack`, wrapped `child.postMessage` in `try/catch` cleanup, and rejected corrupt `channels <= 0 || channels > 16` WAV headers.
