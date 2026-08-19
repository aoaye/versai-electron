# VRS-126 — Generate chunks with canonical text deduplication

**Ticket:** VRS-126
**Epic:** 27 — Scripture Retrieval Platform
**Branch:** `vrs-126`

## Design Review

**Verdict:** Proceed as one ticket. One concern: production chunk generation with five selectable types, pivot-only persist, and a VRS-125 harness hook. Embedding, FTS5, and profile selection stay out.

### Blast radius

| Area                                                                                        | Impact                                                                                       |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/shared/retrieval/types.ts`                                                             | Extend `ChunkType`; add profile constants, segment indexes, content hash on `RetrievalChunk` |
| `src/main/retrieval/chunkGenerator.ts`                                                      | New pure generators for all five types                                                       |
| `src/main/retrieval/fullVerseSource.ts`                                                     | Thin wrapper over `generateChunks` so FULL_VERSE is not a second implementation              |
| `src/main/retrieval/benchmark/harness.ts`                                                   | Optional `chunks` / `chunkTypes` so the benchmark can select generators independently        |
| `src/db/schema.ts`, `src/db/migrations/0015_retrieval_chunks.sql`                           | `canonical_texts` + `chunks`                                                                 |
| `src/db/migrateChunks.ts`                                                                   | Batched, resumable persist for the designated WEB pivot                                      |
| `src/main/chunkGenerationDriver.ts`                                                         | Background loop after UI ready (after derivation has text to consume)                        |
| `src/main/index.ts`                                                                         | Start the driver; still no live-path search                                                  |
| IPC: `retrieval:getChunkGenerationStatus`, `retrieval:startChunkGeneration`, progress event | Status only — no operator chrome                                                             |
| `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts`, `src/shared/types.ts`                | Typed bridge                                                                                 |
| `tests/unit/retrieval/chunks.test.ts`                                                       | Dedup, Eph 1:3–14 span, phrases, adjacent spans, default profile                             |

**Unchanged:** renderer UI, vector bytes (VRS-128), FTS5 (VRS-129), model manager (VRS-127), `src/ai/index.ts`.

**Existing callers of `buildFullVerseChunks` / harness:** VRS-125 CLI and `tests/unit/retrieval/benchmark.test.ts`. Default remains FULL_VERSE.

### Duplication check

- Do not copy `segmentSentences` / `normalizeVerseText`. Generators import VRS-109.
- Do not keep a second FULL_VERSE builder: `buildFullVerseChunks` delegates to `generateChunks`.
- Resume/progress follows `migrateVerseText` / `settings` keys, not a new progress table.
- IPC follows `canonical:getBackfillStatus` (status + optional start), not a settings screen.

### Interface proposal

- `ChunkType = 'FULL_VERSE' \| 'SENTENCE' \| 'PHRASE' \| 'PHRASE_SPAN' \| 'VERSE_SPAN'`
- `DEFAULT_CHUNK_PROFILE = ['FULL_VERSE']` — SENTENCE and the three opt-in types are selectable, not default (VRS-131 chooses).
- `DESIGNATED_PIVOT_ID = 'WEB'`
- `generateChunks(verses, { types })` → `RetrievalChunk[]` with `canonicalVerseIds`, start/end verse ids, optional segment indexes, `contentHash`.
- `canonical_texts(id=content_hash, normalized_text, search_text, content_hash)`
- `chunks(id, canonical_text_id, chunk_type, pivot_id, start_verse_id, end_verse_id, start_segment_index, end_segment_index)`
- Unique occurrence: `(pivot_id, chunk_type, start_verse_id, end_verse_id, ifnull(start_segment_index,-1), ifnull(end_segment_index,-1))`
- Phrase boundary: clause split on `,;:` inside a verse after sentence segmentation (no non-contiguous A+C). PHRASE_SPAN = adjacent pair in the same verse. VERSE_SPAN = adjacent verses in the same book (canonical order). SENTENCE may span verses by concatenating a book’s verses and mapping offsets.

### Edge cases

- Empty / missing normalized text: skip.
- Verses without `canonical_verse_id`: skip persist.
- WEB not installed: status `pending`, zero rows.
- Identical sentence in two verses: two chunk rows, one `canonical_texts` row.
- Cross-verse sentence (Eph 1:3–14 fixture): one SENTENCE chunk, start/end verse ids differ.
- Resume after interrupt: progress key `chunk_generation:${pivotId}`; book-at-a-time batches.
- Default profile must not persist PHRASE / PHRASE_SPAN / VERSE_SPAN.

### Test plan

- **Unit:** generators (all five types independently); default profile is FULL_VERSE only; identical text → one canonical_texts; Eph joined sentence spans verse ids; adjacent phrase pair provenance; adjacent verse pair; persist+resume; harness accepts `chunkTypes`.
- **No e2e / no model download.**

### Scope check

Not too large if persist is pivot-only and embeddings stay VRS-128.

## Implementation Review

### Iteration 1 — 2026-08-18 — CHANGES_REQUIRED

Independent [seven-dimension review](73a6d793-d495-4720-ab41-02d399b65287). Bugbot/security interrupted; re-run with fixes.

| Reviewer         | Result                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seven dimensions | **CHANGES_REQUIRED** on Correctness/Consistency: sticky `complete` when WEB verses lack `canonicalVerseId`; bible install did not schedule chunk generation; backfill end did not re-queue. |

Fixes: stay `pending` when unmapped verses remain; `scheduleChunkGeneration` after bible install and after canonical backfill loop; tests for WEB-absent, unmapped sticky-complete, empty text.

### Iteration 2 — 2026-08-18 — CHANGES_REQUIRED → fixed

Independent [Bugbot](de126f04-11fe-46ff-9c2b-f6550314fc57) (stale-verse findings were VRS-106 noise from a polluted branch base; branch was reset to `origin/main`), [Security Review](a5aa06d7-4c52-45bf-92f9-117f32ca813b), and [seven-dimension review](01deb234-585d-4835-b68b-39dc08b6ef7d).

| Reviewer         | Result                                                                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security         | No medium+ issues.                                                                                                                                  |
| Seven dimensions | **CHANGES_REQUIRED**: mixed mapped/unmapped books still sticky-completed at end-of-batch (`countPendingBooks === 0` without `countUnmappedVerses`). |

Fix: end-of-batch also stays `pending` while unmapped verses remain; test `stays pending when some books are mapped and others are unmapped-only`. Branch rebased onto clean `origin/main` (no VRS-106 commits).

### Iteration 3 — 2026-08-18 — PASS (after Bugbot highs)

Independent [Bugbot](da15abed-1e00-45b7-aae5-d005b6b06066) and [seven-dimension review](f2f46787-d95c-49a5-a844-9ffd660cc777).

| Reviewer         | Result                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Seven dimensions | **PASS** on residual sticky-complete.                                                                                        |
| Bugbot           | High: monotonic `lastBookNumber` skipped books mapped later by backfill. Medium: harness scored only `canonicalVerseIds[0]`. |

Fixes: pending restart resets the book cursor (safe with `onConflictDoNothing`); `RankedHit.canonicalVerseIds` + metrics match any span member; rescan + multi-verse harness tests.

## Completion Summary

VRS-126 adds production chunk generation for all five §8 types behind a selectable profile. Default persist is **FULL_VERSE only** on the designated **WEB** pivot. `SENTENCE`, `PHRASE`, `PHRASE_SPAN`, and `VERSE_SPAN` exist for the VRS-125 harness / VRS-131 measurement but are not enabled by default.

`canonical_texts` + `chunks` (migration `0015`) dedupe by content hash. Cross-verse sentences (Eph fixture) span start/end verse ids. Background generation resumes book-at-a-time, stays `pending` while canonical ids are missing, rescans after backfill, and is scheduled from bible install and backfill completion. IPC: `retrieval:getChunkGenerationStatus` / `startChunkGeneration` (no operator chrome).

`buildFullVerseChunks` delegates to `generateChunks`. Harness accepts `chunkTypes` and scores multi-verse spans via `canonicalVerseIds`.
