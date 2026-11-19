# CLN-13 — Move heavy startup/ML work off main thread & fix audio/VAD seams

## Design Review

- **Reviewer:** Independent `self` subagent (`98f75307`)
- **Scope:** Unified execution across the four CLN-13 seams (`startup/DB`, `retrieval/ML utility`, `audio capture/recording`, `VAD -> lyric tracking`) with shared utility framing extraction and explicit cross-boundary guards.
- **Blast radius:**
  - **Seam A (Startup & DB maintenance):** `src/db/db.ts`, `src/db/index.ts`, `src/main/dbMaintenanceDriver.ts`, `src/main/index.ts`, `tests/e2e/window.test.ts`. Preserves zero-arg default behavior (`deferMaintenance: false`) for `src/main/ipc/handlers/app.ts` (`app:importBackup`) and unit tests.
  - **Seam B (Embedding utility & batch yielding):** `src/main/ml/utilityProcessHost.ts`, `src/main/retrieval/utilityProtocol.ts`, `src/main/retrieval/utilityEntry.ts`, `src/main/retrieval/embeddingHost.ts`, `src/main/retrieval/transformersEmbeddingEngine.ts`, `src/main/retrieval/modelManager.ts`, `src/main/retrieval/indexBuildDriver.ts`, `electron.vite.config.ts`, `electron-builder.yml`, `src/main/index.ts` (`before-quit`). Keeps `src/main/transcription/mlSerialize.ts` untouched (preserving VRS-323 `asr` preemption semantics) and keeps `scripts/retrieval-benchmark/src/transformersEngine.ts` working in Node CLI without Electron `utilityProcess`.
  - **Seam C (Audio capture & recording):** `src/renderer/src/audio/audioCaptureService.ts`, `src/renderer/src/stores/serviceRecordingStore.ts`, `src/renderer/src/audio/runLiveAudioCaptureCycle.ts`, `src/renderer/src/hooks/useLiveAudioCapture.ts`, `src/main/ipc/handlers/audio.ts`, `src/main/ipc/handlers/settings.ts`, `tests/unit/hooks/useLiveAudioCapture.test.tsx`.
  - **Seam D (VAD -> LyricTrackingCoordinator):** `src/shared/audioVad.ts`, `src/main/audio/vadPipeline.ts`, `src/shared/lyricTracking/coordinator/lyricTrackingCoordinator.ts`, `src/main/lyricTracking/lyricTrackingHost.ts`, `src/main/ipc/handlers/lyricTracking.ts`, `src/main/ipc/handlers/audio.ts`.
- **Duplication check:**
  - Extract shared utility-process framing (`UtilityChild`, `ForkFn`, `resolveUtilityModulePath` with `app.asar.unpacked`, `getElectronUtilityFork`, `unwrapUtilityMessage`, `getUtilityParentPort`) into `src/main/ml/utilityProcessHost.ts` and reuse across `TranscriptionHost`, `StructuredGenerationHost`, and `EmbeddingHost` (retaining `resolveTranscriptionUtilityPath` / `resolveStructuredGenerationUtilityPath` wrappers).
  - Follow `verseTextDerivationDriver.ts` / `chunkGenerationDriver.ts` batched `setImmediate`-yielding pattern in `src/main/dbMaintenanceDriver.ts`.
  - Share `buildTopologyFromTrack` inside `AudioCaptureService` between `inspectDeviceTopology` and `startSession`.
- **Key Edge Cases & Failure Modes Addressed:**
  1. Show splash window and yield macrotask before `initDatabase({ deferMaintenance: true })`, guard `renderer-ready` registration across window reloads/`activate`, and update `tests/e2e/window.test.ts` to use `waitForMainWindow(electronApp)` so splash creation does not race `index.html`.
  2. Do **not** send `ml-lock` from the embedding utility back to main (avoids deadlock with main's `scheduleMl({ class: 'embedding' })`). In `indexBuildDriver.ts`, catch `MlJobCancelledError('asr_priority')` per 32-verse batch and retry after a brief backoff unless aborted/epoch-changed, upserting per batch to `InMemoryVectorIndex`. Include `out/main/embeddingUtility.js` in `electron-builder.yml` `asarUnpack` and dispose `EmbeddingHost` on `before-quit`.
  3. Stop `audioCaptureService` in `serviceRecordingStore.stopRecording()`, error rollback, and orphan `hydrateStatus` cleanup ONLY AFTER `setRecordingEnabled(false)` and `recording.stop()` complete and ONLY when `!audioCaptureEnabled`. Check `audioTopologyStore.deviceId === deviceId && !fallbackToDefault` before reusing cached topology, and sync `liveCaptureEnabled` in `runLiveAudioCaptureCycle` + main-side `audio:push-frame` guard.
  4. Tag synthetic `speechEnd` edges from `VadPipeline.configure({ enabled: false })` and `resetSession()` with `reason: 'disabled' | 'reset'` and ignore them in `LyricTrackingCoordinator.ingestVadEvent()`; only emit `silence_end` on `speechStart` when `mode === 'INSTRUMENTAL'`; use the coordinator's own monotonic `nowMs() - bindWallMs` clock domain rather than `VadEvent.audioTimeMs`.
- **Test plan:** Add/expand unit tests in `tests/unit/db/dbMaintenanceDriver.test.ts`, `tests/unit/retrieval/embeddingHost.test.ts`, `tests/unit/retrieval/indexBuildYield.test.ts`, `tests/unit/audio/audioCaptureService.test.ts`, `tests/unit/hooks/useLiveAudioCapture.test.tsx`, `tests/unit/stores/serviceRecordingStore.test.ts`, `tests/unit/shared/lyricTrackingCoordinator.test.ts`, and `tests/unit/audio/vadPipeline.test.ts`; run `npm run typecheck`, `npm run lint`, targeted/broad Jest suites, and `npm run build`.

## Implementation Review — Iteration 1

- **Reviewers:** Independent `self` subagents (`847a36d0` [7-Dimension] and `0c40c112` [Defect & Boundary])
- **Verdict:** `CHANGES_REQUIRED`
- **Key Findings Addressed:**
  1. Extracted `src/main/ml/utilityEntryPort.ts` (zero `electron` imports) and wired `src/main/ml/utilityProcessHost.ts` + `utilityEntryPort.ts` across all three utility hosts (`TranscriptionHost`, `StructuredGenerationHost`, and `EmbeddingHost`).
  2. Hardened `EmbeddingHost` (`dispose()` flag preventing post-quit respawns, concurrent `loadInChild` deduplication via `loadingByModel`, `child.on('error', ...)` + `postMessage` throw cleanup, fail-closed missing utility entry in Electron, and `dispose()`/`unloadModel()` model cleanup in `utilityEntry.ts` + `transformersEmbeddingEngine.ts`).
  3. Updated `ModelManager` (`scheduleMl({ class: 'model-lifecycle' })`, `unloadModel` on tier switch, `engineEpoch` guard & `scheduleEmbeddingBatchWithRetry` in `src/main/retrieval/batchSchedule.ts` shared with `indexBuildDriver.ts`) and guarded `RetrievalEngine.semanticToSourceHits` against `embedded.modelId !== record.indexKey.modelId` mismatches during mid-switch builds.
  4. Updated `src/db/db.ts` (`initDatabase` keeps `dbInstance`/`sqliteInstance` `null` and closes `sqlite` if `migrate()` throws), `src/main/index.ts` (waits on splash `ready-to-show` with 250 ms fallback and closes splash on DB init error), and `src/main/dbMaintenanceDriver.ts` (runs FTS readiness before batched `migrateSongsCanonicalBatch` and logs budget overrun).
  5. Updated `AudioCaptureService` (non-throwing `tryReadChannelCount`/`tryBuildTopologyFromTrack` in `startSession`, `undefined` deviceId on `fallbackToDefault`, `waitForPendingStart()` for `isOpening` races), `serviceRecordingStore` (`SYSTEM_DEFAULT_AUDIO_DEVICE_ID` on fallback), and `syncAudioCaptureEnabledFromSettings()` across `audio.ts`, `settings.ts`, and `app.ts` (`app:importBackup`).
  6. Added `instrumentalSilenceDelayMs` (default `2000` ms) sustained-silence gating, `applyVadTransition` helper, and `vad` queue telemetry in `LyricTrackingCoordinator`, ignoring `IDLE` `speechEnd` and cancelling pending timers on `speechStart`/transcript/manualAnchor/unbind.
  7. Added unit tests covering `utilityEntry.ts`, `EmbeddingHost` `error`/`dispose`/respawn, `ModelManager.embedWithActive` multi-batch/`engineEpoch`/`asr_priority`, `initDatabase` `migrate()` failure, `audio:push-frame` IPC gating, `isOpening` & `fallbackToDefault` topology, and sustained VAD silence gating.

## Implementation Review — Iteration 2

- **Reviewers:** Fresh independent `self` subagents (`5e71f6be` [Defect & Boundary] and `077ea2ef` [7-Dimension])
- **Verdicts:**
  - `5e71f6be`: **PASS** across all 7 dimensions (`npm run typecheck`, `npm run lint`, `npm run build`, `tests/e2e/window.test.ts` [1 passed, 18.4s], 11/11 targeted Jest suites [73/73 tests]).
  - `077ea2ef`: **PASS** on 6/7 dimensions; `CHANGES_REQUIRED` on `Testing` only because `tests/unit/db/deferredMaintenance.test.ts` hit Jest's default 5000 ms timeout under parallel 19-suite load.
- **Fix Applied:** Added an explicit `15_000` ms timeout to `tests/unit/db/deferredMaintenance.test.ts:101`.

## Implementation Review — Iteration 3

- **Reviewer:** Independent `self` subagent (`077ea2ef`)
- **Verdict:** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Verified Gates (After Final Edit):**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors; 2 pre-existing warnings in untouched `App.tsx` and `useOutputPayloadSync.test.tsx`).
  - Targeted 19-suite Jest run: **19/19 suites, 142/142 tests passed** (`47.283 s`).

## Completion Summary

- **Startup & DB Maintenance:** Moved splash window creation (`ready-to-show` with 250 ms fallback) before `initDatabase({ deferMaintenance: true })` in `src/main/index.ts`, added atomic rollback if `migrate()` fails in `src/db/db.ts`, and deferred canonical cleanup, FTS readiness checks, and batched `migrateSongsCanonicalBatch` to `src/main/dbMaintenanceDriver.ts` triggered post-`renderer-ready` (updating `tests/e2e/window.test.ts` to use `waitForMainWindow`).
- **Embedding Utility & Batch Scheduling:** Extracted shared utility-process framing (`src/main/ml/utilityProcessHost.ts`, `src/main/ml/utilityEntryPort.ts`) across Transcription, StructuredGeneration, and Embedding hosts; moved `TransformersEmbeddingEngine` inference into `src/main/retrieval/utilityEntry.ts` (`embeddingUtility.js`, unpacked in `electron-builder.yml`) managed by `EmbeddingHost` (`src/main/retrieval/embeddingHost.ts`); and chunked `indexBuildDriver.ts` and `ModelManager.embedWithActive` into 32-item `scheduleMl` batches via `src/main/retrieval/batchSchedule.ts` with `asr_priority` retry, `engineEpoch` checks, model-id mismatch guard in `RetrievalEngine`, and `before-quit` cleanup.
- **Audio Capture & Service Recording:** Eliminated double `getUserMedia` in `serviceRecordingStore.startRecording()` by opening/reusing capture first (awaiting `waitForPendingStart()` when `isOpening`) and deriving topology via `AudioCaptureService.getActiveTopology()`, gated `audio:push-frame` + VAD on `audioCaptureEnabled` across both renderer (`audioCaptureService.ts`, `runLiveAudioCaptureCycle.ts`, `useLiveAudioCapture.ts`) and main (`ipc/handlers/{audio,settings,app}.ts`), and closed capture on `stopRecording()`/rollback when `!audioCaptureEnabled`.
- **VAD -> Lyric Tracking:** Tagged synthetic `disabled`/`reset` `speechEnd` edges in `VadPipeline` (`src/shared/audioVad.ts`, `src/main/audio/vadPipeline.ts`), bridged `VadPipeline` events via `src/main/lyricTracking/lyricTrackingHost.ts` into `LyricTrackingCoordinator.ingestVadEvent()`, and gated `TRACKING`/`AD_LIB` -> `INSTRUMENTAL` on sustained silence (`instrumentalSilenceDelayMs`, default `2000` ms) with `speechStart` -> `REACQUIRING` recovery.
