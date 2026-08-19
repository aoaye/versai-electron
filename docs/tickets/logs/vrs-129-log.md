# VRS-129 Log

## Design Review

**Verdict:** Proceed as one ticket. One `scripture_fts` table over verse and chunk `search_text`, reuse `buildFtsMatchQuery`, per-translation filter, main-only `LexicalSearchEngine`. No search UI.

**Date:** 2026-08-19

### Decisions locked

- Dual `source` rows (`verse` | `chunk`); UNINDEXED ids; indexed column is `search_text` only.
- Chunk `translation_id` = `chunks.pivot_id`. Filter is the same `translationIds` list.
- One tokenizer: `porter unicode61` (songs precedent). Non-English rows still indexed; quality caveat until a follow-up.
- Sync: batch rebuild / per-translation replace, not content-sync triggers.
- Quoted-phrase tests follow `buildFtsMatchQuery` (prefix-AND; quotes stripped) — not SQLite phrase syntax.
- No renderer IPC / do not replace `searchVerses` LIKE (VRS-132).

### Blast radius

`scriptureFts.ts`, `lexicalSearchEngine.ts`, migration `0017`, `db.ts` ensure, hooks from `migrateVerseText` / `migrateChunks` / `migrateCanonicalVerses`, `bibleRepository` uninstall/reinstall clear. Tests in `tests/unit/retrieval/lexicalSearch.test.ts`.

### Test plan

Fixture search with `canonicalVerseId` + `translationId`; stemming; translation filter; chunk arm; rebuild parity after re-derive; FTS vs LIKE timing on ~31k rows.

## Implementation Review — Iteration 1

**Overall: CHANGES_REQUIRED**

Bugbot + seven-dimension review: force `rederiveVerseText` skipped FTS rebuild when verse count was a multiple of `batchSize` (empty force batch returned complete without `rebuildVerseFtsForTranslation`). Same-count stale tokens would not be healed by `ensureScriptureFtsReady`.

Security: no medium+ issues. MATCH is parameterized; no new IPC.

## Implementation Review — Iteration 2

Force empty-batch path rebuilds; test with two verses and batch size 2. 31k fixture now indexes every verse with a real canonical id.

**Overall: CHANGES_REQUIRED** (Bugbot). `scripture_fts` is not FK-linked: uninstall/reinstall left stale rows; `resetChunkGeneration` left chunk FTS until generation completed.

## Implementation Review — Iteration 3

`deleteScriptureFtsByTranslation` on uninstall/reinstall; `deleteScriptureFtsChunksForPivot` on chunk reset. Tests for both.

**Overall: CHANGES_REQUIRED** (Bugbot, medium). Derivation can complete before canonical backfill assigns `canonical_verse_id`, so the first FTS rebuild indexes nothing and never runs again.

## Implementation Review — Iteration 4

Backfill complete paths call `rebuildVerseFtsForTranslation`. Test: null canonical id, then `backfillTranslation`, then stemmed search hits.

**Overall: PASS**

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

Bugbot: no bugs. Security (iteration 1): no medium+. Gates: `npm run typecheck` 0 errors, `npm run lint` 0 warnings, **127 suites / 790 tests**.
