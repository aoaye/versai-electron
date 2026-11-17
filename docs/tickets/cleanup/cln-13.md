### CLN-13 — Move heavy startup/ML work off main thread & fix audio/VAD seams

**Epic:** Consolidation & Clean-up (Wave 4)
**Status:** Not started
**Blocked by:** CLN-04
**Blocks:** None

### Background

1. `initDatabase()` runs synchronous migrations, ~31k-verse seeding, and FTS rebuilds on the main thread before creating the splash window (`main/index.ts:68,140`).
2. `TransformersEmbeddingEngine` embeds ~31k verses on the Electron main process inside a single non-preemptible `scheduleMl` lock (`modelManager.ts:346-352`), starving live ASR.
3. `serviceRecordingStore.startRecording()` opens `getUserMedia` twice (`inspectDeviceTopology` + `start()`) and streams `audio:push-frame` + VAD even when `audioCaptureEnabled` is false.
4. `VadPipeline` silence events are never wired to `LyricTrackingCoordinator` (`INSTRUMENTAL` mode unreachable).

### Proposal

- Show splash before `initDatabase()` and defer non-critical FTS/backfill checks to post-`renderer-ready` drivers.
- Move `TransformersEmbeddingEngine` to a utility process and yield `scheduleMl` per 32-verse batch.
- Avoid double `getUserMedia` in `startRecording()`, gate `audio:push-frame` on `audioCaptureEnabled`, and wire `VadPipeline` silence events to `LyricTrackingCoordinator`.

### Acceptance criteria

- [ ] Embedding build does not block main or starve live ASR.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
