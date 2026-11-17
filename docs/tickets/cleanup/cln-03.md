### CLN-03 — Fix `SESSION_ONLY` retention race, auto-stop recording & wire Local Service Archive

**Epic:** Consolidation & Clean-up (Wave 1)
**Status:** Not started
**Blocked by:** None
**Blocks:** CLN-14, CLN-15

### Background

1. `serviceEventRepository.endRun` (`serviceEventRepository.ts:272-274`) purges `transcript_segments` for `SESSION_ONLY` runs _before_ `handlers/serviceEvents.ts:199-212` schedules post-service understanding builders, which then see 0 segments and insert unpurged `analysis_runs` afterward (plus a duplicate unawaited purge in `phaseRecognitionHost.ts:241-246`).
2. Ending a service (`App.tsx:622-635`, `handlers/serviceEvents.ts:185-221`) does not stop/finalize an active recording, so `scheduleDiarizationForRun` always skips with `no-finalized-recording`.
3. `upsertArchivedService` and `enqueueArchiveIngest` are never called in production when a service ends, leaving `ArchiveWorkspace` permanently empty.

### Proposal

- Stop and finalize any active recording for `runId` before `serviceEvents:endRun` schedules diarization; wire a "Rerun Speakers" button in `ServiceReviewSpeakersPanel.tsx`.
- Enforce a single `SESSION_ONLY` purge lifecycle after stopping live recognizers without leaking post-purge analysis rows.
- Project ended/updated runs into `archived_services` and call `enqueueArchiveIngest({ serviceRunId: runId, reason: 'service_ended' })`.

### Acceptance criteria

- [ ] Ending a service with an active recording finalizes the recording and runs diarization.
- [ ] Ended services appear in `ArchiveWorkspace` and are searchable.
- [ ] `SESSION_ONLY` runs do not leak unpurged analysis rows or race with `phaseRecognitionHost`.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
