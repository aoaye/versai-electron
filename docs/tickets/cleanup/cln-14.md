### CLN-14 — Unify `ServiceTimeUs` / `clock_mapping_segments` & Archive/Review loaders

**Epic:** Consolidation & Clean-up (Wave 5)
**Status:** Not started
**Blocked by:** CLN-03
**Blocks:** None

### Background

`clock_mapping_segments` are written by 3 producers (`AUDIO_SAMPLES`, `LTC`, `MTC`) and read by zero production consumers: `SpeakerAudioStrip.tsx:31-35` seeks to `startServiceUs` without subtracting `serviceTimeOriginUs`, `manualBaselineAdapter.ts` ignores `serviceTimeOriginUs`, and `serviceTimelineRepository.ts:304-317` never passes `clockGapIntervals` into `buildServiceTimelineSegments`. Additionally, `useArchiveDetailData.ts` duplicates ~130 lines of `serviceReviewStore.ts`, and 3 separate event-to-occurrence materializers exist.

### Proposal

- Use `clock_mapping_segments` / `serviceTimeOriginUs` in `SpeakerAudioStrip.tsx` and `manualBaselineAdapter.ts`, and pass clock gaps into `buildServiceTimelineSegments`.
- Share one loader between `serviceReviewStore` and `useArchiveDetailData`, and consolidate the 3 event-to-occurrence materializers.

### Acceptance criteria

- [ ] Speaker audio seek lands on the exact spoken phrase even when recording started after `t = 0`.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
