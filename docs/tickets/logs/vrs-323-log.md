## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area      | Files                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Scheduler | `src/main/transcription/mlSerialize.ts` → priority queue                                                                         |
| Callers   | `moonshineTransformersEngine.ts`, `transcriptionHost.ts`, `modelManager.ts`, `indexBuildDriver.ts`, structured-gen host/governor |
| Gates     | `scripts/live-ml-contention/thresholds.v1.json`                                                                                  |
| Tests     | `mlSerialize.test.ts`, host lock regression                                                                                      |

### Interface proposal

- `scheduleMl({ class, supersedeKey?, signal? }, fn)` with mutual exclusion
- Priorities: ASR > model-lifecycle > structured-gen > embedding
- ASR enqueue cancels queued embeddings; matching `supersedeKey` cancels older queued embeds
- Bounded embed queue; ASR never overflow-dropped
- `withMlLock(fn, options?)` compatibility wrapper
- Diagnostics: depth, wait/run, cancel reason, active job

### Test plan

Priority ordering, stale cancel, overflow, failure release, gate schema, host still blocks embeds during ASR hold.

## Implementation notes

- Packaged hardware concurrent evidence remains manual/opt-in; frozen gates record `onGateFail: disable_semantic_enrichment`.
- CI covers synthetic scheduler behaviour + threshold schema only.
