# VRS-270 Log — Implement evidence-linked hybrid cross-service search

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area             | Files / modules                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| Shared contracts | `src/shared/serviceArchive/archiveSearch.ts` (+ Zod); export from `serviceArchive/index.ts`                           |
| FTS read         | `src/db/archiveFts.ts` — `searchArchiveChunksFts` MATCH over active generation                                        |
| Repository       | `serviceArchiveRepository.ts` — load active matrix rows, structured filter helpers, hit assembly                      |
| Search host      | `src/main/serviceArchive/archiveSearchService.ts` (+ lexical/exact arms); reuse RRF from `shared/retrieval/fusion.ts` |
| Profile          | Reuse `archiveRetrievalProfile.ts` / gates — exact matrix only on `archive_workspace`/`main`                          |
| IPC              | `serviceArchive:search` (+ cancel by requestId); preload; `VersaiServiceArchiveApi`                                   |
| Tests            | `tests/unit/serviceArchive/archiveSearch.test.ts`                                                                     |

### Duplication check

- Mirror `retrievalEngine.ts` pipeline (reference/exact → lexical → semantic → fuse → limit) but archive-specific sources: `structured` \| `exact_entity` \| `lexical` \| `semantic`.
- Reuse `reciprocalRankScore` / RRF K=60; do not invent a second fusion math.
- Do not add sqlite-vec/ANN (VRS-268 decision).
- No Archive UI (VRS-271); no generated answers.

### Interface proposal

- `ArchiveSearchQuery` / `ArchiveSearchFilters` / `ArchiveSearchHit` / `ArchiveSearchResult` / facets / opaque cursor pagination.
- Hits always carry `serviceRunId`, `sourceKey`, `sourceRecordId`, evidence ref, snippet, score components, `generationId`, `modelId`, `profileVersion`, `deletionGeneration`.
- `partial.semantic` / `postFiltered` labelling when matrix absent or post-filter trims.
- Operator-gated IPC; bounded query length and hit payload.

### Edge cases

- Query **active generation only**; exclude `TOMBSTONED`/`DELETED`; require `visibility.mayIndex`.
- Stale `deletionGeneration` hits dropped; cascade/purge → empty searchable set.
- Exact scripture/song/entity ranks must not be displaced by semantic near-misses (prefer exact_entity on ties / dedicated arm).
- Lexical+structured remain useful when `exactMatrixBuilt === false` or surface forbids matrix.
- Cancellation via AbortSignal (main) + optional IPC cancel; empty/adversarial filters → empty hits, not errors.
- Participant filters soft-no-op when Epic 45 refs absent.

### Test plan

- Exact scripture hit retained over semantic distractor
- Deleted/tombstoned/mayIndex=false excluded
- Lexical fallback when matrix missing
- Cursor pagination stable for fixed generation
- Cancel mid-search
- typecheck / lint / npm test

### Scope cuts

- Archive workspace UI → VRS-271
- Graph traversal → Epic 46
- Generated answers → Epic 47
- ANN / sqlite-vec
