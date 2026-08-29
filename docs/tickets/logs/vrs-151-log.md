# VRS-151 — Finalize the canonical scripture migration

**Ticket:** VRS-151
**Epic:** 24 — Canonical Scripture Model
**Status:** Complete
**Updated:** 2026-08-29

---

## Design Review

**Verdict:** Proceed as scoped. Blockers VRS-109 / VRS-110 / VRS-112 are Complete. Destructive cleanup is eligible once production readers stop selecting `bible_verses.book_name` / `book_abbreviation` and a guarded preflight proves every installed translation is fully mapped (direct `canonical_verse_id` or VRS-110 alignment).

### Blast radius

| Area                 | Paths                                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Schema / migration   | `src/db/schema.ts`, new `0022_*.sql`, `meta/_journal.json`                                                           |
| Preflight + rebuild  | New `src/db/finalizeCanonicalMigration.ts` (TS guarded step; drizzle SQL alone cannot report blockers)               |
| Verse readers        | `scriptureRepository.ts`, `scriptureAlignmentRepository.ts` — join book display via aliases                          |
| Install writes       | `bibleRepository.ts`, `bibleIO.ts` — stop writing dropped columns; set `canonical_verse_id` (or exception) at insert |
| Retire after cleanup | `migrateCanonicalVerses.ts`, `canonicalBackfillDriver.ts`, canonical IPC, install `scheduleCanonicalBackfill`        |
| Tests / fixtures     | `testDatabase.ts`, canonical/alignment/scripture repository tests, new finalize tests                                |

Favourites still carry `favorite_scriptures.book_name` (VRS-112 segments path); out of this ticket’s AC (only `bible_verses` columns).

### Duplication check

Reuse pending-null detection, `toCanonical` / `verse_alignments` / exception reconcile, and `bookAliasRepository` for DTO `bookName` / `bookAbbreviation`. Do not invent a second identity model or parallel ScriptureVerse type.

### Interface proposal

- `runCanonicalCleanupPreflight()` → `{ ok, blockers[] }` naming translation + verse when blocked
- `assertCanonicalCleanupPreflight()` / `finalizeCanonicalBibleVersesCleanup()` — transactional rebuild; no-op if columns already gone
- Shared verse row → `ScriptureVerseInfo` mapper filling display names from aliases by `bookNumber` + translation `languageTag`

### Edge cases

Incomplete / interrupted backfill; unresolved exceptions; merge/split null direct id with alignment; OFFSET (Psalm); OMITTED (no local row); false NOT NULL on `canonical_verse_id` rejected; partial DDL must not commit; idempotent re-apply; post-cleanup install without backfill driver.

### Test plan

Preflight fail/pass cases; rebuild preserves merge/split; columns gone via `PRAGMA table_info`; idempotent second run; readers/install after drop; existing alignment/scripture suites updated; `typecheck` / `lint` / `test`.

### Sequencing

1. Stop selecting/writing denormalised columns (alias join + install canonical at write).
2. Preflight (+ reconcile unresolved exceptions when alignments explain them).
3. Guarded table rebuild + integrity check.
4. Delete VRS-108 backfill scheduling/modules.

---

## Implementation Review — Iteration 1

**Verdict:** CHANGES_REQUIRED

| Dimension    | Verdict                                                                       |
| ------------ | ----------------------------------------------------------------------------- |
| UX           | CHANGES_REQUIRED — `initDatabase` threw on blockers after backfill retirement |
| Correctness  | PASS (preflight/rebuild ACs)                                                  |
| Edge cases   | CHANGES_REQUIRED — incomplete DBs could not start                             |
| Performance  | PASS                                                                          |
| Testing      | PASS                                                                          |
| Architecture | PASS                                                                          |
| Consistency  | PASS                                                                          |

Security review: no medium+ issues. Bugbot: same startup-throw / half-init findings.

**Fixes applied:** log-and-continue on blockers; legacy-aware install writes + post-install finalize retry; prettier lint clean.

---

## Implementation Review — Iteration 2

**Verdict:** PASS

| Dimension    | Verdict                                                    |
| ------------ | ---------------------------------------------------------- |
| UX           | PASS — refuse cleanup, leave columns, app continues        |
| Correctness  | PASS — ACs verified; lint 0 warnings; typecheck/test green |
| Edge cases   | PASS — legacy install path + finalize retry                |
| Performance  | PASS                                                       |
| Testing      | PASS — `finalizeCanonicalMigration.test.ts` + suite        |
| Architecture | PASS                                                       |
| Consistency  | PASS                                                       |

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 177 suites / 1057 tests passed.

### What shipped

- `finalizeCanonicalMigration.ts` — preflight + guarded rebuild; drizzle `0022` no-op journal
- `mapBibleVerse.ts` / alias display names; readers no longer select denormalised columns
- `resolveCanonicalVerseId.ts` + install-time mapping; VRS-108 async backfill/IPC removed
- Tests for refuse, preserve merge/split, column drop, idempotent re-apply

---

## Completion summary

Merged as [PR #79](https://github.com/aoaye/versai-electron/pull/79) after CI pass.

Delivered the Epic 24 convergence migration: guarded preflight refuses incomplete/unmapped verses (naming translation + row), then rebuilds `bible_verses` without `book_name` / `book_abbreviation` while preserving merge/split rows via VRS-110 mappings. Readers map display names from aliases; installs set `canonical_verse_id` at write time. Async VRS-108 backfill/IPC removed. First review caught startup throw on refused cleanup; fixed to log-and-continue with a legacy-aware install path. Idempotent re-apply verified.
