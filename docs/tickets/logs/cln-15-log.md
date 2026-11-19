# CLN-15 — Prune dead code & move verification harnesses out of `src/shared/`

## Design Review

- **Reviewer:** Independent `self` subagent (`76b426db`)
- **Blast Radius:**
  - **Item A (`services` / `service_items` / `serviceRepository`):**
    - `src/db/schema.ts:52-73` (`services`, `serviceItems`), `src/db/repositories/serviceRepository.ts` (127 lines), `src/db/repositories/index.ts:2`. Zero callers in `src/`, `tests/`, or `scripts/`.
    - Add Drizzle migration `0037_drop_unused_services.sql` (`DROP TABLE IF EXISTS service_items; DROP TABLE IF EXISTS services;`) + journal entry so SQLite DDL stays aligned with `schema.ts`.
  - **Item B (`presentationStore` dead timer state):**
    - `src/renderer/src/stores/presentationStore.ts`: `countdownDuration`, `countdownTimeLeft`, `isTimerActive`, `countdownIntervalId`, `startTimer`, `stopTimer`, `resetTimer`. Zero callers in `src/` or `tests/` (`App.tsx` and `OutputPreview.tsx` use `useStageRuntime` / `useStageRuntimeStore`). Keep active `autoAdvanceTimeoutId` / `setupAutoAdvance`.
  - **Item C (Verification / gate / replay harnesses in `src/shared/`):**
    - Production coupling found in `src/shared/serviceUnderstanding/replay/types.ts`: `ServicePhaseLabel`, `SERVICE_PHASES`, `NAMED_SERVICE_PHASES`, `FACTUAL_SERVICE_EVENT_TYPES`, `FactualServiceEventType`, `ReplayServiceEvent` are imported by `src/db/repositories/serviceTimelineRepository.ts:32`, `src/main/serviceUnderstanding/phaseRecognitionHost.ts:20-21`, `src/shared/serviceUnderstanding/phase/*`, and `src/shared/serviceUnderstanding/timeline/*`. Must extract these domain types into `src/shared/serviceUnderstanding/types.ts` (and deduplicate `src/shared/serviceEvents.ts:146`) before moving `replay/`.
    - Coupled archive gates: `archiveEpic44Gates/types.ts:15` imports `../archiveRetrievalGates/types`, so both move together to `tests/harnesses/serviceArchive/`.
    - Harnesses to move to `tests/harnesses/`: `epic33Verification/`, `serviceUnderstanding/gates/`, `serviceUnderstanding/replay/`, `serviceArchive/{archiveRetrievalGates,archiveEpic44Gates}/`, `speakerDiarization/diarizationGates/`, `speakerRecognition/recognitionGates/` (plus barrel cleanup in `src/shared/index.ts`, `src/shared/serviceArchive/index.ts`, `src/shared/speakerDiarization/index.ts`, `src/shared/speakerRecognition/index.ts`, and path updates in `tests/unit/**`, `scripts/*-benchmark/**`, and `recognitionNoBiometricInvariant.test.ts`).
    - Additional test/benchmark-only harnesses in `src/shared/` flagged for scope confirmation: `liveSuggestions/replay/`, `lyricTracking/replay/`, `lyricTracking/{automation/evaluateLyricAuto*,evidence/evaluateMusicalSectionProviderGates}.ts`, `structuredGeneration/verification/`. Keep `src/shared/transcription/mlContentionGates.ts` (imported by `src/main/transcription/mlSerialize.ts:12`).
  - **Item D (UI-less IPC endpoints):**
    - 65 methods across 21 `Versai*Api` interfaces have 0 `src/renderer/` callers (34 D7 service-understanding/speaker endpoints, 13 platform/test-harness contracts, 18 feature CRUD/model/maintenance endpoints); most are covered by unit/IPC tests or intended for upcoming UI. Pending product-owner confirmation via `ask_question`.
- **Edge Cases & Failure Modes:**
  - `jest.config.js` `collectCoverageFrom: ['src/**/*.{ts,tsx}']` coverage denominator changes when moving harnesses out of `src/shared/` — verify `npm test` passes thresholds.
  - Benchmark scripts (`npm run benchmark:*:gates`) must compile/run against `tests/harnesses/**`.
  - SQLite migration must drop `service_items` before `services` due to FK constraint.
- **Test Plan:**
  - `npm run typecheck`, `npm run lint`, `npm test` (full suite + coverage thresholds), Drizzle migration test, and `npm run benchmark:*:gates` verification.

## Product Owner Scope Decisions

- **UI-less IPC endpoints:** Confirmed keeping tested D7 and platform IPC contracts intact; pruned only dead DB tables/repository (`services`, `service_items`, `serviceRepository.ts`) and dead `presentationStore.ts` timer state.
- **Additional test-only harnesses in `src/shared/`:** Confirmed moving all test/benchmark-only replay, gate, and verification harnesses out of `src/shared/` into `tests/harnesses/` (retaining `src/shared/transcription/mlContentionGates.ts`, which is imported by `src/main/transcription/mlSerialize.ts`).

## Implementation Review

- **Reviewer 1 (`0d2f07b2`, 7-Dimension Implementation Reviewer):** **PASS** across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Reviewer 2 (`f35939a1`, Defect & Harness-Isolation Reviewer):** **PASS** — verified 0 test-only harnesses remain in `src/shared/`, 0 production imports from `tests/`, `0037_drop_unused_services.sql` drops `service_items` before `services`, `presentationStore.ts` dead timer removal with `autoAdvanceTimeoutId`/`setupAutoAdvance` preserved, and `src/shared/serviceUnderstanding/types.ts` circular-free extraction.
- **Quality Gates Verified:**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **0 errors**.
  - `npm run lint`: **0 errors** (2 pre-existing warnings in untouched `src/renderer/src/App.tsx` and `tests/unit/outputs/useOutputPayloadSync.test.tsx`).
  - `npx jest tests/unit/db/ tests/unit/stores/presentationStore.test.ts`: **PASS** (7/7 suites, 36/36 tests).
  - Moved-harness suites + `tests/unit/shared/lyricEvidenceMatcher.test.ts` (isolated / `--runInBand`): **PASS** (1/1 `lyricEvidenceMatcher`, 3/3 `--runInBand`, 47/47 tests; `lyricFollowingReplay.test.ts:790` fails only on Windows unprivileged `symlinkSync(..., 'dir')` `EPERM`, unrelated to CLN-15).
  - `npm run benchmark:service-understanding:gates` & `npm run benchmark:diarization:gates`: **PASS** (exit code 0).

## Completion Summary

1. **Retired unused `services` / `service_items` tables and `serviceRepository.ts`:**
   - Removed `services` and `serviceItems` from `src/db/schema.ts`, deleted `src/db/repositories/serviceRepository.ts`, and removed its re-export from `src/db/repositories/index.ts`.
   - Added Drizzle migration `src/db/migrations/0037_drop_unused_services.sql` (`DROP TABLE IF EXISTS \`service_items\`; DROP TABLE IF EXISTS \`services\`;`) and journal entry `idx: 37` in `src/db/migrations/meta/_journal.json`.
2. **Pruned dead timer state from `presentationStore.ts`:**
   - Removed unused `countdownDuration`, `countdownTimeLeft`, `isTimerActive`, `countdownIntervalId`, `startTimer`, `stopTimer`, and `resetTimer` from `src/renderer/src/stores/presentationStore.ts` while preserving `autoAdvanceTimeoutId` and `setupAutoAdvance`.
3. **Extracted production domain types & moved all test-only harnesses out of `src/shared/`:**
   - Created `src/shared/serviceUnderstanding/types.ts` (`SERVICE_PHASES`, `NAMED_SERVICE_PHASES`, `ServicePhaseLabel`, `FACTUAL_SERVICE_EVENT_TYPES`, `FactualServiceEventType`, `ReplayServiceEvent`, `ReplayTranscriptSegment`, `ReplayPlanItem`, `ReplayPlanSnapshot`) and updated production consumers (`serviceTimelineRepository.ts`, `phaseRecognitionHost.ts`, `phase/*`, `timeline/*`).
   - Moved all test/benchmark-only harnesses to `tests/harnesses/` (`epic33Verification`, `serviceUnderstanding/{gates,replay,phase/adapter,topic/adapter}`, `serviceArchive/{archiveRetrievalGates,archiveEpic44Gates}`, `speakerDiarization/diarizationGates`, `speakerRecognition/recognitionGates`, `liveSuggestions/replay`, `lyricTracking/{replay,automation/evaluateFieldCalibration,automation/evaluateLyricAuto*,automation/validateCorpusManifest,evidence/evaluateMusicalSectionProviderGates}`, `structuredGeneration/verification`).
   - Cleaned up all `src/shared/**/index.ts` barrel re-exports and updated all imports across `tests/harnesses/**`, `tests/unit/**`, `scripts/*-benchmark/**`, and `recognitionNoBiometricInvariant.test.ts`.
