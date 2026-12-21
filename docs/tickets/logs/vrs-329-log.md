# VRS-329 — Isolate live transcription utterances

## Design Review

Not recorded in `docs/tickets/logs` prior to merge (retroactive closure log created 2026-12-21 from git history).

## Implementation Review

Merged to `main` via PR #289 (`e07a4810`, 2026-12-10). Automated review transcript was not persisted in the repo log at merge time.

## Completion Summary

- **Merge commit:** `e07a4810` (PR #289, 2026-12-10)
- **Commit subject:** Merge pull request #289 from aoaye/vrs-329
- **Files touched (summary from `git show --stat`):**
  - `docs/tickets/vrs-150.md                            |  21 ++++----`
  - `docs/tickets/vrs-208.md                            |   2 +-`
  - `docs/tickets/vrs-329.md                            |  14 ++++++`
  - `docs/tickets/vrs-330.md                            |  29 +++++++++++`
  - `docs/tickets/vrs-331.md                            |  16 ++++++`
  - `docs/tickets/vrs-master                            |  18 ++++++-`
  - `.../fixtures/speech/clip-order/README.md           |  11 ++++`
  - `.../fixtures/speech/clip-order/concord.wav         | Bin 0 -> 112238 bytes`
  - `.../fixtures/speech/clip-order/hawkeye.wav         | Bin 0 -> 250798 bytes`
  - `src/main/transcription/sherpaZipformerEngine.ts    |  22 +++++---`
  - `.../transcription/liveTranscriptionReplay.test.ts  |  56 +++++++++++++++++----`
  - `.../transcription/sherpaZipformerEngine.test.ts    |   8 +--`
