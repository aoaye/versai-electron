# VRS-328 — Preserve the live transcript timeline and gate the English baseline

## Design Review

Not recorded in `docs/tickets/logs` prior to merge (retroactive closure log created 2026-12-21 from git history).

## Implementation Review

Merged to `main` via PR #288 (`7255c15c`, 2026-12-10). Automated review transcript was not persisted in the repo log at merge time.

## Completion Summary

- **Merge commit:** `7255c15c` (PR #288, 2026-12-10)
- **Commit subject:** Merge pull request #288 from aoaye/vrs-328
- **Files touched (summary from `git show --stat`):**
  - `.github/workflows/ci.yml                           |   5 +`
  - `docs/tickets/vrs-328.md                            |  76 ++++`
  - `scripts/live-transcription-benchmark/README.md     |  35 ++`
  - `scripts/live-transcription-benchmark/corpus.ts     | 383 +++++++++++++++++++++`
  - `scripts/transcribe-spike/src/wer.ts                |   8 +-`
  - `src/main/audio/audioCaptureGateway.ts              |   8 +-`
  - `src/main/audio/vadPipeline.ts                      |  55 ++-`
  - `src/main/ipc/handlers/audio.ts                     |   8 +-`
  - `src/main/ipc/handlers/transcription.ts             |  48 ++-`
  - `.../transcription/hostedTranscriptionEngine.ts     | 102 ++++++`
  - `src/main/transcription/sherpaZipformerEngine.ts    |  62 +++-`
  - `.../transcription/transcriptDisplayPolisher.ts     |   6 +-`
