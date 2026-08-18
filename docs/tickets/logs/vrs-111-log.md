# VRS-111 — Add data-driven localized book aliases

## Design Review

**Blast radius:** `src/db/schema.ts`, new migration `0014`, `src/db/data/book-aliases-en.json`, `src/db/seedBookAliases.ts`, `src/db/repositories/bookAliasRepository.ts`, `src/shared/bookAliasNormalization.ts`, `src/main/bibleIO.ts` (delete `CANONICAL_BOOKS`), `src/db/repositories/bibleRepository.ts` (delete inline abbreviation array), `src/db/db.ts`, `tests/unit/db/testDatabase.ts`, new unit tests.

**Duplication check:** Reuses `getBooks('PROTESTANT')` from `canonRepository` for book-number resolution; seed pattern matches `seedVerseAlignments`.

**Interface proposal:** `book_aliases` table; `normalizeBookAlias`, `resolveBookAlias`, `getBookAbbreviationForNumber`; `MatchedBook` replaces `CanonicalBook` in importer.

**Edge cases:** DB not initialized (importer throws via `getDb`); duplicate normalised aliases blocked by unique index; cross-language same alias allowed; importer defaults to `en` language tag.

**Test plan:** Unit tests for alias resolution regression, uniqueness constraint, cross-language aliases, and existing `bibleIO` parser tests with seeded DB.

**Verdict:** Proceed with implementation.

## Implementation Review — Iteration 1

**Bugbot:** CHANGES_REQUIRED — non-English `languageTag` broke English book-code resolution because only `en` seed exists.

**Fix:** `resolveBookAlias` falls back to `en` when the requested language has no matching row.

**Verdict:** PASS after fallback fix.

## Implementation Review — Iteration 2

Triggered by user request to run full review loop without cutting corners.

| Reviewer               | Verdict          | Notes                                                             |
| ---------------------- | ---------------- | ----------------------------------------------------------------- |
| Bugbot                 | PASS             | No bugs found                                                     |
| Security               | PASS             | Parameterized SELECT only; FK + unique index; no medium+ findings |
| General (7 dimensions) | CHANGES_REQUIRED | Per-verse abbreviation SQL on import; missing tests               |

**Fixes applied:**

- Cached abbreviations per language in `getBookAbbreviationForNumber()` (one query per language, not per verse).
- Added tests: `bookAliasNormalization.test.ts`, `nm` collision, empty input, abbreviation fallback, `bibleRepository.test.ts` install path.
- Documented `nm` first-wins in seed generator.

**Verdict:** Re-review required (iteration 3).

## Implementation Review — Iteration 3

| Reviewer               | Verdict          | Notes                                                  |
| ---------------------- | ---------------- | ------------------------------------------------------ |
| Bugbot                 | CHANGES_REQUIRED | Empty-language abbreviation cache re-queried per verse |
| Security               | PASS             | No new issues from cache                               |
| General (7 dimensions) | PASS             | 448/448 tests; all dimensions pass                     |

**Fix applied:** Track loaded abbreviation languages in a `Set` even when a language has zero rows, so unseeded languages query once then fall back to English.

## Implementation Review — Iteration 4

| Reviewer | Verdict                                           |
| -------- | ------------------------------------------------- |
| Bugbot   | **PASS** — empty-language cache sentinel verified |

**Overall implementation review verdict: PASS**

## Completion Summary

VRS-111 replaces the duplicated hardcoded book tables with a `book_aliases` SQLite table seeded from `src/db/data/book-aliases-en.json` (272 English rows with `DISPLAY_NAME`, `ABBREVIATION`, `ORDINAL_FORM`, and `COMMON_VARIANT` kinds).

- Migration `0014_book_aliases.sql` creates the table with unique `(language_tag, normalised_alias)`.
- `seedBookAliases()` runs after canonical scripture seed on app init and in tests.
- `resolveBookAlias()` and `getBookAbbreviationForNumber()` in `bookAliasRepository.ts` replace `CANONICAL_BOOKS` and `getBookAbbreviation`.
- `bibleIO.ts` importer resolves book tags through the repository; `resolveAliasLanguageTag()` maps `eng` → `en`.
- English fallback when a translation language has no alias rows yet.
- Abbreviation cache loads once per language (including empty languages) to avoid per-verse SQL on import.
- Generator script `scripts/generate-book-aliases-seed.mjs` reproduces the seed from legacy data.
- Tests: `bookAliasRepository.test.ts`, `bookAliasNormalization.test.ts`, `bibleRepository.test.ts`, updated `bibleIO.test.ts`.

Quality gates: typecheck 0 errors, lint 0 warnings, **448/448** tests pass.
