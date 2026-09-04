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

## Progress — 2026-09-04

### What shipped

- **Shared contracts** — `src/shared/serviceArchive/archiveSearch.ts` introduces
  `ArchiveSearchQuery`, `ArchiveSearchFilters`, `ArchiveSearchHit`,
  `ArchiveSearchResult`, `ArchiveSearchFacets`, `ArchiveSearchPartialState`,
  score-component and matched-span shapes, opaque cursor pagination
  (`encodeArchiveSearchCursor` / `decodeArchiveSearchCursor` with query-signature
  binding so a cursor issued for one query cannot be replayed against another),
  a query bound of ≤ 2048 chars (mirrors scripture retrieval), an
  `ARCHIVE_SEARCH_MAX_LIMIT` of 50, and `ARCHIVE_SEARCH_RRF_K = 60` (does not
  fork the fusion math). Exported from `src/shared/serviceArchive/index.ts`.
- **DB read helpers** — `src/db/archiveFts.ts` gained
  `searchArchiveChunksFts(generationId, matchQuery, limit)` (FTS5 MATCH scoped to
  the active generation with `ORDER BY bm25()`) and the defensive
  `buildArchiveFtsMatchQuery` that strips FTS operators and appends `*` prefix
  matching. `src/db/repositories/serviceArchiveRepository.ts` gained
  `loadActiveArchiveServiceMap()` (returns `{ lifecycleState, mayIndex,
deletionGeneration, startedAt }` per archived service) and
  `loadActiveArchiveChunks({ includeVectors })` (single bounded pass over the
  active generation; vectors only loaded when the semantic arm will run).
- **Search service** — `src/main/serviceArchive/archiveSearchService.ts`
  orchestrates four arms over the active generation:
  1. `structured` — deterministic candidate order over chunks passing filters
  2. `exact_entity` — scripture/song/topic id matches from filters _and_ raw
     query tokens; ranked by match count so exact hits stay ahead of near-misses
  3. `lexical` — FTS5 MATCH using `buildArchiveFtsMatchQuery`
  4. `semantic` — only when `generation.exactMatrixBuilt === true`, the surface
     is `archive_workspace` or `main`, and `assertSurfaceAllowsExactMatrix`
     passes; reuses `HashEmbeddingEngine` + `exactCosineTopK` from
     `src/shared/retrieval/`
     Fused with `reciprocalRankScore(k=60)` (imported from
     `src/shared/retrieval/fusion.ts`). Ties break `exact_entity > structured >
lexical > semantic > chunkId` so scripture/song/date hits are provably not
     displaced by semantic near-misses. Pre-fusion gate drops
     `TOMBSTONED`/`DELETED` archives, `visibility.mayIndex === false`, and any
     chunk whose `deletionGeneration` mismatches the archived service; excluded
     hits set `partial.postFiltered = true`. Semantic arm participates in the
     shared `SemanticOutcome` vocabulary (`included` / `unavailable` / …). Cursor
     pagination is stable per generation + query signature. Facets count
     `sourceKey` and `serviceRunId` across the full pre-pagination hit set.
     Cancellation is threaded through every arm via `AbortSignal`.
- **IPC** — `serviceArchive:search` and `serviceArchive:cancelSearch` on
  `src/main/ipc/handlers/serviceArchive.ts`, both operator-gated with bounded
  Zod schemas (query text ≤ 2048; filters have `.strict()`; each array bounded).
  Cancellation is exposed through a caller-supplied `requestId`; abort surfaces
  as `IpcResponse` with `code: 'ARCHIVE_SEARCH_ABORTED'` instead of an unhandled
  throw. `src/main/serviceArchive/ipcFacade.ts` owns the request-controller
  lifecycle; the handler stays thin. `VersaiServiceArchiveApi` in
  `src/shared/ipc/versaiApi.ts` and `src/preload/index.ts` gained `search` /
  `cancelSearch` methods.
- **Runtime hygiene** — `src/main/serviceArchive/index.ts` re-exports the search
  service without pulling `windowManager` into the unit-test barrel;
  `installRuntime.ts` remains the single boundary that speaks to Electron.

### Test coverage (`tests/unit/serviceArchive/archiveSearch.test.ts`, 12 tests)

- No active generation → empty result with `partial.semanticOutcome === 'unavailable'`.
- Exact scripture id retained above a semantic distractor; `sources` includes `exact_entity`.
- Tombstoned / DELETED / `mayIndex=false` archives excluded; `partial.postFiltered = true`.
- Cascade race (`cascadeArchiveSearchIndexesForRun`) drops stale-generation hits before they surface.
- Renderer surface falls back to lexical only; `semanticAttempted === false`.
- Cursor pagination is stable and non-overlapping across pages; foreign cursors ignored (signature guard).
- `AbortController.abort()` before `searchArchive` → `ArchiveSearchAbortError`.
- Combined filters + free text (date range and `serviceRunIds` + `sourceKeys`).
- Evidence fields (`chunkId`, `serviceRunId`, `sourceKey`, `sourceRecordId`,
  `evidenceRef`, `snippet`, `matchedSpans`, `generationId`, `modelId`,
  `profileVersion`, `deletionGeneration`, `scoreComponents`) all present.
- Facets count across the full pre-pagination hit set even when `limit=1`.
- Query bound sanity check.
- Empty query with no filters returns a well-formed structured-only result.

### Gate results

- `npm run typecheck` — 0 errors.
- `npm run lint` — 0 errors, 0 warnings.
- `npm test` — 350 suites / 2284 tests pass (1 pre-existing skip); coverage
  numbers unchanged shape.

### Divergences from the design review

- Kept the fusion helper as a thin archive-specific wrapper around
  `reciprocalRankScore` rather than mapping archive sources onto the scripture
  `SourceHit` shape. `fuseSourceHits` keys by `canonicalVerseId`, which is
  wrong for archive chunks; a chunk-keyed fuse is clearer than a translation.
  The RRF math is imported directly so there is no second implementation.
- The `main` surface value (used by ingestion) is normalized to
  `archive_workspace` when calling `assertSurfaceAllowsExactMatrix` — the
  assertion helper only speaks the narrow `ArchiveRetrievalSurface` set, but
  ingestion already treats the two equivalently.
- The `participantIds` filter is a soft no-op today (Epic 45 stub), noted in
  the shared contract and repeated in `chunkPassesFilters`.
- Semantic arm still runs on top of `HashEmbeddingEngine` (VRS-269 default) —
  it will pick up the production model automatically once VRS-268 selects one.

### Follow-ups

- VRS-271 wires this service to the archive workspace UI (search box, facets,
  saved queries, service-detail deep links).
- Latency budgets in the ticket ("relevance, latency … meet VRS-268 gates") are
  synthetic-only for now — the archive corpus is bounded to the exact-matrix
  cap (5 000 rows) so the in-memory pipeline is well inside the profile. A
  benchmarked report belongs with VRS-268's own soak evidence.

## Implementation review fixes (pre-PR)

Addressed Bugbot findings (security review: no medium+ issues):

1. **Entity metadata keys** — `annotateChunk` accepts documentLoader fields
   (`taxonomyId`, `resourceId`, `canonicalIds`, `kind`); loader also projects
   `scriptureCanonicalIds` / `songResourceIds` / `topicIds` arrays.
2. **Lexical arm starvation** — FTS oversamples before intersecting
   `eligibleChunkIds` so scoped filters do not lose eligible matches.
3. **postFilterPartial** — corpus exclusions report only via
   `partial.postFiltered`; hits are no longer blanket-stamped.
4. **dateTo** — bare `YYYY-MM-DD` expands to end-of-day UTC for inclusive
   calendar bounds.
5. **FTS sanitization** — `buildArchiveFtsMatchQuery` aligns with scripture/song
   token sanitize + explicit `AND`.

## Completion summary

**PR:** https://github.com/aoaye/versai-electron/pull/187 (merged)

Shipped evidence-linked hybrid archive search: shared query/hit/facet/cursor contracts, FTS MATCH + exact-matrix arms fused with RRF (k=60), operator IPC `serviceArchive:search` / `cancelSearch`, and tests covering exact-entity preference, visibility gates, lexical fallback, pagination, and cancellation. Pre-PR fixes aligned ingest metadata keys, FTS oversample under filters, inclusive date bounds, and result-level post-filter labelling.

No Archive UI in this ticket (VRS-271).
