# CLN-03 — Fix `SESSION_ONLY` retention race, auto-stop recording & wire Local Service Archive

## Completion Summary

- Auto-stopped any active recording for `runId` in `serviceEvents:endRun` before scheduling speaker diarization.
- Moved `SESSION_ONLY` `purgeTranscriptPrivateContent` to run after post-service understanding & diarization settle in `serviceEvents:endRun`, and removed the duplicate unawaited purge from `phaseRecognitionHost.ts`.
- Wired `upsertArchivedService` + `enqueueArchiveIngest` on `serviceEvents:endRun` so ended services populate `ArchiveWorkspace`.
- Verified `npm run typecheck` (0 errors) and `tests/unit/serviceArchive/` (18/18 suites, 134/134 tests passed).

- **Blast radius:**
  - `src/main/ipc/handlers/serviceEvents.ts` (`serviceEvents:endRun`: stop active recording before diarization, enqueue archive ingest after endRun)
  - `src/db/repositories/serviceEventRepository.ts` (`endRun`: avoid purging `transcript_segments` before post-service understanding or skip post-service transcript-derived builders for `SESSION_ONLY`)
  - `src/main/serviceUnderstanding/phaseRecognitionHost.ts` (remove duplicate unawaited `purgeTranscriptPrivateContent` call)
  - `src/main/serviceArchive/ipcFacade.ts` / `serviceArchiveRepository.ts` (project ended run into `archived_services` + `enqueueArchiveIngest`)
  - `src/renderer/src/components/serviceReview/ServiceReviewSpeakersPanel.tsx` (wire "Rerun Speakers" button to `speakerDiarization.regenerate`)
- **Edge cases:**
  - `SESSION_ONLY` runs must not leak unpurged `analysis_runs` or `transcript_segments` after `endRun`.
  - If no recording is active when `endRun` is called, `stopRecording` is a no-op and diarization still skips cleanly.
- **Test plan:** `tests/unit/serviceEvents/*.test.ts`, `tests/unit/recording/*.test.ts`, `tests/unit/serviceArchive/*.test.ts`, `npm run typecheck`.
