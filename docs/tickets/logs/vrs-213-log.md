## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area     | Files                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared   | `detectSongAnomalies.ts`, `detectVersionCandidates.ts`, `anomalyReviewTypes.ts`, `anomalyClassification.ts`, `buildSourceDocumentFromEditor.ts` |
| DB       | `schema.ts` migration `0025`, `songAnomalyReviewRepository.ts`                                                                                  |
| Main     | `handlers/songs.ts` (scan + record review IPC)                                                                                                  |
| Renderer | `useAnomalyReview.ts`, `AnomalyReviewDialog.tsx`, `VersionComparePanel.tsx`, `SongEditor.tsx`                                                   |
| Tests    | `detectSongAnomalies.test.ts`, `songAnomalyReviewRepository.test.ts`, `structuredGeneration.test.ts`                                            |

### Interface proposal

- `detectSongAnomalies(structure, songId)` — deterministic long-line, duplicate-section, label-consistency, section-variant signals with line/section evidence spans
- `detectVersionCandidates` in main — cross-song fingerprint + FTS near-duplicates for “compare as alternate version”
- `song_anomaly_review_decisions` table — `{ findingKey, sourceHash, decision: dismissed|intentional }` suppresses until source hash changes
- SLM `anomaly-classification` only for `ambiguous: true` findings after deterministic pass
- Review UI: Dismiss / Mark intentional / Open comparison — **no** structure mutation commands

### Test plan

Unit tests for each deterministic signal, suppression after dismiss until hash change, forbidden auto-merge paths, SLM gating for ambiguous-only, repository CRUD.

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 285 suites passed (1895 tests)

## Completion summary

Added **Check anomalies** in Song Editor: deterministic scan first (`detectSongAnomalies`, cross-song `detectVersionCandidates`), optional SLM refinement for ambiguous findings only, review dialog with Dismiss / Mark intentional / Open comparison, and persisted suppression via `song_anomaly_review_decisions`.

**Shared:** `anomalyReviewTypes`, `detectSongAnomalies`, `detectVersionCandidates`, hardened `anomalyClassification` validator (forbidden mutation fields).

**DB/IPC:** migration `0025`, `songAnomalyReviewRepository`, `songAnomalyScan`, `songs:scanAnomalies` + `songs:recordAnomalyReview`.

**Renderer:** `useAnomalyReview`, `AnomalyReviewDialog`, `VersionComparePanel` side-by-side flat lyric diff.

**Note:** VRS-073 semantic retrieval not wired; cross-song candidates use library fingerprint scan (cap 100). No auto-merge/edit commands — advisory metadata only.
