# VRS-131 Log

## Design Review

**Verdict:** Proceed as one ticket with a covering-matrix discipline. Fusion + expansion + IPC land in production modules. Profile selection uses production generators and indexes on a **fixture/smoke corpus in CI** plus VRS-125 neural measurements already recorded — not a Hugging Face download inside `npm test`. Full `npm run benchmark:retrieval` remains the optional neural rerun.

**Date:** 2026-08-19

### Decisions locked

- Reciprocal rank fusion (RRF, `k = 60`) across reference, lexical, and semantic lists. Scores are incomparable (FTS `rank` vs cosine).
- Collapse by **canonical verse id** before display translation (VRS-133).
- Semantic `canonicalTextId` is a content hash; join through `chunks.start_verse_id` / `end_verse_id`.
- Query-time ordinal expansion (window from profile) ships by default; `VERSE_SPAN` precompute stays opt-in, not default.
- Default chunk types remain `FULL_VERSE`. `PHRASE` stays off unless the fixture comparison shows it beating FTS5 on paraphrase/noise enough to justify extra index rows.
- Do not relitigate VRS-125: WEB pivot, no sqlite-vec, int8, Fast/Balanced/Accurate tiers.
- Live vs manual: same engine; live uses a tighter semantic timeout. No second live stack.
- `retrieval.search` reads `V1_*_RETRIEVAL_PROFILE`; callers may override limit/translations only.
- Search UI → VRS-132. Live utterance trigger → VRS-142.

### Blast radius

`src/shared/retrieval/retrievalProfile.ts`, `src/shared/retrieval/fusion.ts`, `src/main/retrieval/retrievalEngine.ts`, IPC/preload/`VersaiRetrievalApi`, tests in `tests/unit/retrieval/`. Optional harness adapter if cheap.

### Duplication

Reuse `parseScriptureReferenceQuery`, `getLexicalSearchEngine`, `IndexService.search`, `embedWithActive`, `quantizeInt8`, `getCanonicalVerse` ordinals, `scoreQuery` / `generateChunks` for profile comparison tests.

### Edge cases

Empty query; parse failure (continue lexical+semantic); missing vector index (partial results); semantic timeout; unknown book; adjacent vs non-adjacent ordinals; span cap.

### Test plan

Unit: reference ranks #1; collapse same verse; expansion window; PHRASE vs FTS fixture; VERSE_SPAN vs expansion on multi-verse fixture. Engine tests inject mocks (no HF). Existing scripture/lexical tests stay green.

### Scope

One ticket if CI never downloads models. Offline neural covering matrix is documented, not required to block the PR.

## Profile selection (v1.0.0)

**Date:** 2026-08-19

### Versioned profiles

Shared constants (`V1_RETRIEVAL_PROFILE_VERSION = v1.0.0`):

| Field                   | Manual            | Live    |
| ----------------------- | ----------------- | ------- |
| `chunkTypes`            | `FULL_VERSE` only | same    |
| `rrfK`                  | 60                | 60      |
| `limit`                 | 20                | 8       |
| `semanticK`             | 20                | 20      |
| `lexicalLimit`          | 50                | 50      |
| `spanWindow`            | 2                 | 2       |
| `maxSpanVerses`         | 8                 | 8       |
| `semanticTimeoutMs`     | 2000              | 250     |
| `defaultTranslationIds` | `[WEB]`           | `[WEB]` |

Fusion is RRF (no linear source weights). Thresholds are the timeouts and list limits above; cosine score thresholds are not applied at fuse time (rank-only).

### Fixture measurements (production generators, 3-verse smoke)

| Generator    | Chunk rows      |
| ------------ | --------------- |
| `FULL_VERSE` | 3               |
| `SENTENCE`   | 2               |
| `PHRASE`     | 5               |
| `VERSE_SPAN` | 1 (ROM.8.38–39) |

- **FTS5 vs paraphrase:** exact fragment `loved the world` ranks `JHN.3.16` #1. Paraphrase `God loved humanity` does **not** hit that gold via FTS5 on the same fixture. `PHRASE` adds rows (3 → 5) without a lexical win on that paraphrase; semantic paraphrase quality remains the VRS-125 neural arm (WEB MiniLM paraphrase R@1 **0.500**, BGE **0.650** — see `vrs-125-log.md`). **Decision: exclude `PHRASE` from the default profile.**
- **`VERSE_SPAN` vs expansion:** precompute adds one adjacent row; query-time expansion with `spanWindow: 1` recovers ROM.8.38–39 from separate lexical hits without storing the span. **Decision: ship expansion; keep `VERSE_SPAN` opt-in.**
- **Hash-semantic FULL_VERSE:** exact quotation of John 3:16 ranks gold under `exactCosineTopK` + `HashEmbeddingEngine` (CI-safe).
- **Latency / vector bytes / FTS bytes at scale:** unchanged from VRS-125 baseline (31k × 384 int8 p95 **12.0 ms**, **11.4 MiB** semantic at 100 translations / 1 pivot; FTS grows with installed translations). No new neural covering matrix was required for this PR.

### Engine behaviour locked by tests

- Typed reference RRF-boosts into top-1 when parse succeeds.
- Lexical + semantic on the same verse collapse to one candidate with summed RRF score.
- Adjacent ordinals within `spanWindow` merge; singleton end verse is removed from the list.
- Missing vector index or semantic timeout → `partial.semantic: true` with lexical/reference still returned.
- `retrieval:search` uses `profileForSurface` defaults (`profileVersion` asserted).

## Implementation Review — Iteration 1

**Date:** 2026-08-19

Reviewers: bugbot, security-review, independent seven-dimension agent.

| Source          | Outcome                                                                                                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------- |
| Security        | No medium+ issues. Cap `translationIds` at 32 added as defense-in-depth.                                              |
| Bugbot          | High: unhandled rejection after semantic timeout. Medium: cross-book ordinal merge; duplicate semantic RRF inflation. |
| Seven-dimension | **CHANGES_REQUIRED** — reference tie-break; JOIN untested; live timeout cancellation/ignore.                          |

### Fixes applied

1. `withTimeout` settles via a guarded then/catch so late embed failures cannot become unhandled rejections; timed-out results stay ignored.
2. Span expansion requires the same `bookId` from `parseCanonicalVerseId`.
3. RRF dedupes to the best rank per `(source, verse)` while retaining all chunk ids.
4. Equal RRF scores prefer candidates with a `reference` source (typed parse wins ties).
5. Tests: reference-vs-lexical tie, cross-book span, duplicate semantic RRF, `mapSemanticHitsToVerses` JOIN, live profile limit.

Re-run full implementation review after quality gates.

## Implementation Review — Iteration 2

**Date:** 2026-08-19

| Source            | Outcome                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Bugbot            | No bugs.                                                                                  |
| Seven-dimension   | **PASS** on UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency. |
| Security (iter 1) | Still clean; `translationIds.max(32)` retained.                                           |

**Overall:** PASS. Residual non-blocking: embed work may finish after timeout but results are ignored; Transformers.js has no AbortSignal on this path.

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 134 passed / 856 tests passed.
