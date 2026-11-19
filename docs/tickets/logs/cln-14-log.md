# CLN-14 — Unify `ServiceTimeUs` / `clock_mapping_segments` & Archive/Review loaders

## Design Review

- **Reviewer:** Independent `self` subagent (`f0239689`)
- **Scope:**
  1. **Clock mapping / `ServiceTimeUs` / Seek / Timeline gaps:** Wire `clock_mapping_segments` and `serviceTimeOriginUs` into `SpeakerAudioStrip.tsx`, `ServiceReviewSpeakersPanel.tsx`, `speakerIdentity.ts` (`loadReviewBundle`), `manualBaselineAdapter.ts`, `speakerDiarizationHost.ts`, and `serviceTimelineRepository.ts` (`buildServiceTimelineSegments` `clockGapIntervals`).
  2. **Archive / Review loaders:** Extract shared `loadServiceReviewRunData` used by both `serviceReviewStore.ts` and `useArchiveDetailData.ts`, adding stale-run guards without introducing any Live/Preview mutation imports.
  3. **Event-to-occurrence materializers:** Consolidate `segmenter.ts` (`collectFactualResources`), `planActualAlignmentRepository.ts` (`occurrencesFromEvents`), `facts/displayed.ts` (`materializeDisplayedOccurrences`), and `topicDetectionRepository.ts` (`scripturesFromTimeline` / `scripturesFromEvents`) onto one canonical `materializeFactualOccurrences` helper in `src/shared/serviceUnderstanding/`.
- **Blast radius:**
  - **Shared:** `src/shared/serviceClockMapping.ts`, `src/shared/ipc/versaiApi.ts`, `src/shared/speakerDiarization/adapter.ts`, `src/shared/serviceUnderstanding/timeline/segmenter.ts`, `src/shared/serviceUnderstanding/facts/displayed.ts`, new `src/shared/serviceUnderstanding/materializeFactualOccurrences.ts`.
  - **Main & DB:** `src/main/ipc/handlers/speakerIdentity.ts`, `src/main/speakerDiarization/speakerDiarizationHost.ts`, `src/main/speakerDiarization/manualBaselineAdapter.ts`, `src/db/repositories/serviceTimelineRepository.ts`, `src/db/repositories/planActualAlignmentRepository.ts`, `src/db/repositories/topicDetectionRepository.ts`.
  - **Renderer:** `src/renderer/src/stores/loadServiceReviewRunData.ts`, `src/renderer/src/stores/serviceReviewStore.ts`, `src/renderer/src/components/archive/useArchiveDetailData.ts`, `src/renderer/src/components/archive/ArchiveServiceDetail.tsx`, `src/renderer/src/components/serviceReview/ServiceReviewWorkspace.tsx`, `src/renderer/src/components/serviceReview/ServiceReviewSpeakersPanel.tsx`, `src/renderer/src/components/serviceReview/SpeakerAudioStrip.tsx`.
- **Key Edge Cases & Failure Modes Addressed:**
  1. Recording started after `t = 0` (`serviceTimeOriginUs > 0`) and `startServiceUs < serviceTimeOriginUs` (clamped to `>= 0`).
  2. `SpeakerAudioStrip` seeking when `<audio>` has `readyState === 0` (`loadedmetadata`) or when `selectedTurn.startServiceUs` changes.
  3. Multi-source `clock_mapping_segments` gap derivation (`AUDIO_SAMPLES` preferred so auxiliary LTC/MTC dropouts do not punch false gaps into continuous audio).
  4. `manualBaselineAdapter` whole-recording fallback honoring `serviceTimeOriginUs` (defaulting to `0` when omitted).
  5. Stale-run race guards in `serviceReviewStore.loadRun` and `useArchiveDetailData` without violating `liveMutationInvariant.test.ts`.
  6. Preserving exact behavior differences between timeline (`POINT_DISPLAY_DURATION_US = 1`), alignment (`endServiceUs = startUs`), and facts (`AGENDA_ITEM_DISPLAYED` song fallback + `parseReference`) via explicit materializer options and `payload.title ?? payload.textPreview`.
- **Test plan:** Unit tests for `clockGapIntervalsFromMappings`, `resolveAudioSeekSeconds`, `manualBaselineAdapter` (`serviceTimeOriginUs > 0`), `serviceTimelineRepository` clock gaps, `materializeFactualOccurrences` across segmenter/aligner/facts/topics, `SpeakerAudioStrip` seek + clamping + `loadedmetadata`, and `serviceReviewStore` stale-run guard + `liveMutationInvariant.test.ts`; run `npm run typecheck`, `npm run lint`, and targeted Jest suites.

## Implementation Review

### Iteration 1
- **Reviewer 1 (`f94a4d3e`, 7-Dimension Implementation Reviewer):** **PASS** across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Reviewer 2 (`f1039e19`, Defect & IPC Boundary Reviewer):** **CHANGES_REQUIRED**
  1. `resolveAudioSeekSeconds` (`src/shared/serviceClockMapping.ts`) passed `targetServiceUs` directly into `sourceFromServiceUs` -> `assertServiceTimeUs`, which could throw on negative or fractional `targetServiceUs` when `AUDIO_SAMPLES` segments exist; `serviceTimeOriginUs` also lacked a `Number.isFinite` guard.
  2. `clearReviewableRun` (`src/renderer/src/stores/serviceReviewStore.ts`) did not reset `speakerRecordingOriginUs`, `speakerRecordingSampleRate`, or `speakerClockMappingSegments`.
- **Fixes applied:** Normalized `targetServiceUs` (`Math.max(0, Math.round(targetServiceUs))` + `Number.isSafeInteger` + finite `sampleRate` check) and guarded `serviceTimeOriginUs` with `Number.isFinite` in `src/shared/serviceClockMapping.ts`; reset the 3 speaker clock/recording fields in `clearReviewableRun`; added regression assertions in `tests/unit/serviceClock/serviceClockMapping.test.ts`.

### Iteration 2
- **Reviewer 1 (`8702c377`, 7-Dimension Implementation Reviewer):** **PASS** across all 7 dimensions.
- **Reviewer 2 (`35efcb3d`, Defect & IPC Boundary Reviewer):** **PASS** across all verified checks (IPC/preload boundaries, clock mapping & seek math, `clearReviewableRun` & stale-run guards, diarization origin propagation, timeline gap emission, and `materializeFactualOccurrences` parity).
- **Quality gates verified (Iteration 2):**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **0 errors**.
  - `npm run lint`: **0 errors** (2 pre-existing warnings in untouched `src/renderer/src/App.tsx` and `tests/unit/outputs/useOutputPayloadSync.test.tsx`).
  - Targeted Jest suites: `serviceClockMapping.test.ts`, `materializeFactualOccurrences.test.ts`, `serviceTimelineRepository.test.ts`, `speakerDiarizationHost.test.ts`, `serviceReviewSpeakersPanel.test.tsx`, `serviceReviewSmoke.test.ts` (6/6 suites, 38/38 tests passed) + `liveMutationInvariant.test.ts` (1/1 passed).

## Completion Summary

1. **Clock mapping, audio seek, diarization origin & timeline gaps:**
   - Added `clockGapIntervalsFromMappings` (prioritizing `AUDIO_SAMPLES` when present) and `resolveAudioSeekSeconds` (using `sourceFromServiceUs` for `AUDIO_SAMPLES` with fallback to `(targetServiceUs - origin) / 1_000_000`, clamping `>= 0` and guarding negative/fractional/`NaN` inputs) in `src/shared/serviceClockMapping.ts`.
   - Extended `VersaiSpeakerReviewBundle` (`src/shared/ipc/versaiApi.ts`) and `loadReviewBundle` (`src/main/ipc/handlers/speakerIdentity.ts`) with `recordingOriginUs`, `recordingSampleRate`, and `clockMappingSegments`.
   - Wired `serviceTimeOriginUs` into `DiarizationRecordingInput` (`src/shared/speakerDiarization/adapter.ts`), `speakerDiarizationHost.ts`, and `manualBaselineAdapter.ts` (whole-recording fallback).
   - Wired `clockMappingRepository.listByRun` + `clockGapIntervalsFromMappings` into `serviceTimelineRepository.ts` (`buildSegmentsFromRun`).
   - Updated `SpeakerAudioStrip.tsx`, `ServiceReviewSpeakersPanel.tsx`, `ServiceReviewWorkspace.tsx`, and `ArchiveServiceDetail.tsx` to seek using `resolveAudioSeekSeconds` and handle `onLoadedMetadata`.
2. **Shared Archive / Review run loader:**
   - Extracted `src/renderer/src/stores/loadServiceReviewRunData.ts` (`BOUNDED_PAGE`, `listAllBounded`, `sequenceCursor`, `loadServiceReviewRunData`) and migrated both `serviceReviewStore.ts` and `useArchiveDetailData.ts` to use it with stale-run guards (`selectedRunId !== runId` / `seqRef`) and clean state reset in `clearReviewableRun`.
3. **Consolidated event-to-occurrence materializer:**
   - Extracted `src/shared/serviceUnderstanding/materializeFactualOccurrences.ts` and consolidated `timeline/segmenter.ts`, `planActualAlignmentRepository.ts`, `facts/displayed.ts`, and `topicDetectionRepository.ts` onto it while preserving per-consumer options (`pointDisplayDurationUs`, `emitOrphanSongEnded`, `includeAgendaSongs`, `includeKinds`).
4. **Tests:**
   - Added `tests/unit/serviceUnderstanding/materializeFactualOccurrences.test.ts` and expanded `tests/unit/serviceClock/serviceClockMapping.test.ts`, `tests/unit/speakerDiarization/speakerDiarizationHost.test.ts`, `tests/unit/repositories/serviceTimelineRepository.test.ts`, `tests/unit/components/serviceReviewSpeakersPanel.test.tsx`, and `tests/unit/serviceUnderstanding/review/serviceReviewSmoke.test.ts`.
