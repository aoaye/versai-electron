# VRS-107 — Introduce canonical Bible reference tables

**Ticket:** VRS-107  
**Epic:** 24 — Canonical Scripture Model  
**Branch:** `vrs-107`

## Design Review

**Verdict:** Proceed (scope confirmed; additive migration only)

### Blast radius

| Area                                             | Impact                                                         |
| ------------------------------------------------ | -------------------------------------------------------------- |
| `src/db/schema.ts`                               | Adds `canons`, `books`, `canon_books`, `canonical_verses`      |
| `src/db/migrations/0010_canonical_scripture.sql` | New migration; no changes to existing tables                   |
| `src/db/data/*.json`                             | Checked-in reference dataset (~3.5 MB `canonical-verses.json`) |
| `src/db/seedCanonicalScripture.ts`               | Idempotent post-migration seed (mirrors songs FTS pattern)     |
| `src/db/db.ts`                                   | Calls seed after `migrate()`                                   |
| `src/db/repositories/canonRepository.ts`         | New read API; no callers yet                                   |
| `scripts/generate-canonical-scripture-data.mjs`  | Regenerates dataset from bkuhl verse counts                    |

**Unchanged callers:** `bibleRepository`, `scriptureRepository`, `bibleIO`, renderer scripture UI — all continue using `bible_verses` translation-scoped ids until VRS-108.

### Duplication check

No second canonical book table in TypeScript — `CANONICAL_BOOKS` and `bibleRepository` abbreviation array remain until VRS-111. New tables are the first DB-native canonical identity.

### Interface proposal

- Tables: `canons`, `books`, `canon_books`, `canonical_verses` (readable ids `JHN.3.16`, dense `ordinal`)
- Repository: `getCanons`, `getBooks(canonId)`, `getCanonicalVerse(id)`, `getCanonicalVersesInRange`, `resolveOrdinal`
- Seed guard: skip when `canons` row count > 0

### Edge cases

- Re-run seed / second app start → no-op (count guard)
- DB with installed translations → migration is additive; `bible_verses` untouched
- Catholic/Orthodox-only books (e.g. TOB) → metadata in `books`/`canon_books`; verses not in Protestant spine until VRS-110
- 3 John 1:15 → not in KJV-numbered spine (14 verses in ch.1); additive extension deferred to VRS-110

### Test plan

- Unit: manifest counts, dense ordinals, shared book canon membership, idempotent re-seed, repository lookups, `bible_verses` insert after seed
- No renderer/e2e changes in this ticket

---

## Implementation Summary

Delivered VRS-107 on branch `vrs-107`:

1. **Schema** — four additive tables with indexes on `ordinal` and `(book_id, chapter, verse)`.
2. **Dataset** — `src/db/data/` with manifest (3 canons, 77 books, 216 canon_books rows, 31,102 canonical verses). Protestant verse counts from bkuhl/bible-verse-counts-per-chapter; USFM codes from `CANONICAL_BOOKS`.
3. **Migration** `0010_canonical_scripture.sql` — creates tables only (removed spurious drizzle-kit ALTER drift).
4. **Seed** — `seedCanonicalScripture()` in `initDatabase()` after migrate; chunked inserts, idempotent.
5. **Repository** — `canonRepository.ts` with all ticket query functions.
6. **Tests** — `tests/unit/repositories/canonRepository.test.ts` (10 cases) + `tests/unit/db/testDatabase.ts` helper.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors (1 pre-existing warning in `OutputPreview.tsx`)
- `npm test` — 392/392 passed

### Issues

- `drizzle-kit generate` emitted out-of-order CREATEs and stale ALTERs; migration hand-edited to correct FK order and scope.
- `better-sqlite3` native module required `npm rebuild` for local Node version before tests ran.

### Divergence from plan

- Seed runs post-migrate in TypeScript (like `ensureSongsFtsReady`) rather than inline SQL INSERTs — practical for 31k rows and keeps migration SQL small.
- Catholic deuterocanon appended after Protestant 66 in `canon_books.position`; interleaved Catholic ordering deferred to VRS-111.

### Next in Epic 24

- **VRS-108** — map `bible_verses` onto `canonical_verse_id`, drop denormalised book columns

---

## Implementation Review — Iteration 1

**Date:** 2026-08-17  
**Reviewers:** [Bugbot](d01011ef-7cea-49b7-994e-d6e87e06fe40), [Security Review](25a40c4f-0716-418f-8614-c5fe16d457ea) (generalPurpose fallback — `security-review` subagent could not compute diff), [Implementation Review](b10da632-1b14-4217-b5c1-ada99607a96c)

**Note:** All VRS-107 work is uncommitted on `vrs-107` (zero commits ahead of `main`). `bugbot`/`security-review` subagents failed on `branch changes` diff; retried with `natural language` (bugbot) and generalPurpose security scope.

### Bugbot

| Severity | Location                               | Finding                                                                                                                                   |
| -------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| High     | `src/db/seedCanonicalScripture.ts:3-7` | Static import of `canonical-verses.json` (~31k rows) loads full verse array into main-process heap on every launch, even when seed no-ops |

**Bugbot verdict:** 1 finding

### Security Review

**Verdict:** PASS — no Critical/High findings. Low items: range span cap before IPC (VRS-108+), seed failure visibility, pin generator fetch to commit SHA, optional UNIQUE on `ordinal` / `(book_id, chapter, verse)`.

### Implementation Review (7 dimensions)

| Dimension    | Verdict          |
| ------------ | ---------------- |
| UX           | PASS             |
| Correctness  | CHANGES_REQUIRED |
| Edge cases   | CHANGES_REQUIRED |
| Performance  | PASS             |
| Testing      | CHANGES_REQUIRED |
| Architecture | PASS             |
| Consistency  | CHANGES_REQUIRED |

**Overall:** CHANGES_REQUIRED

**Must address before PASS:**

1. **AC #5** — Add regression test: pre-seed `bible_translations` + `bible_verses`, run migrate + seed, assert `scriptureRepository` read paths unchanged.
2. **AC #4** — Add explicit double-`migrate()` test or document that Drizzle journal + re-seed satisfies AC.
3. **AC lint 0 warnings** — Pre-existing `OutputPreview.tsx:101` warning fails ticket AC.
4. **PR hygiene** — Remove unrelated `docs/tickets/vrs-096.md` change; commit all untracked VRS-107 files.
5. **Bugbot** — Lazy-load verse JSON only on first seed (addresses memory finding).

**Quality gates (reviewer-executed):**

- `npm run typecheck` — PASS (0 errors)
- `npm run lint` — 0 errors, 1 warning (`OutputPreview.tsx:101`, pre-existing on `main`)
- `npm test` — PASS (392/392)

---

## Implementation Review — Iteration 2

**Date:** 2026-08-18  
**Reviewers:** [Bugbot](7757974e-b0b1-467f-bfb9-7027c67263a5), [Security Review](f257d598-2f30-48ae-ac38-f73893f68b9f), [Implementation Review](dddad1e1-ac9b-4e8b-b7db-1168a73af9db)

**Changes since iteration 1:**

- Merged `main` (includes VRS-097 output compositor work).
- Synced ticket from mainline (`vrs-107.md` — global reference-spine ordinal AC).
- Lazy JSON load via `readFileSync` only on first seed (Bugbot fix).
- Scripture read-path regression tests with pre-existing translation.
- Double-`migrate()` idempotency test.
- Canon order/omit test for TOB across canons.
- Range span cap (`CANONICAL_VERSE_RANGE_MAX_SPAN = 500`).
- Packaged `db-data` in `electron-builder.yml`.
- Removed unrelated `vrs-096.md` edit; fixed `OutputPreview.tsx` lint warning.

### Bugbot

**Verdict:** No bugs found.

### Security Review

**Verdict:** PASS — no medium-or-higher findings.

### Implementation Review (7 dimensions)

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Overall:** PASS

**Quality gates (reviewer-executed):**

- `npm run typecheck` — PASS (0 errors)
- `npm run lint` — PASS (0 warnings)
- `npm test` — PASS (407/407)

**Commit:** `d2962a4` on branch `vrs-107`

### CI fix (post-PR)

- `electron-builder install-app-deps` rebuilds `better-sqlite3` for Electron ABI (140), but Jest uses system Node (137 on CI). Added `scripts/ensure-better-sqlite3-for-node.mjs` as `pretest` hook and explicit `npm rebuild better-sqlite3` in CI workflow.
- Hardened test teardown via `closeActiveTestDatabase()` to avoid cascading failures when DB init fails.

---

## Completion Summary

VRS-107 delivers translation-independent scripture structure as additive SQLite tables seeded from a checked-in reference dataset:

- **Schema:** `canons`, `books`, `canon_books`, `canonical_verses` with indexes on `ordinal` and `(book_id, chapter, verse)`.
- **Data:** 3 canons, 77 books, 216 canon memberships, 31,102 reference-spine verses (`JHN.3.16` ids, dense global ordinals).
- **Migration:** `0010_canonical_scripture.sql` — no changes to existing `bible_verses`.
- **Seed:** Idempotent post-migrate hook; JSON loaded from disk only on first seed (~300 ms one-time).
- **Repository:** `canonRepository.ts` with all five query functions and a 500-verse range cap.
- **Tests:** 10 unit tests including scripture read-path regression and double-migrate idempotency.

Existing scripture read paths (`scriptureRepository`) are unchanged. `CANONICAL_BOOKS` hardcoding remains until VRS-111.

**Next:** VRS-108 — map `bible_verses` onto `canonical_verse_id`.
