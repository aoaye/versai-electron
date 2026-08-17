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

## Completion Summary

VRS-111 replaces the duplicated hardcoded book tables with a `book_aliases` SQLite table seeded from `src/db/data/book-aliases-en.json` (272 English rows with `DISPLAY_NAME`, `ABBREVIATION`, `ORDINAL_FORM`, and `COMMON_VARIANT` kinds).

- Migration `0014_book_aliases.sql` creates the table with unique `(language_tag, normalised_alias)`.
- `seedBookAliases()` runs after canonical scripture seed on app init and in tests.
- `resolveBookAlias()` and `getBookAbbreviationForNumber()` in `bookAliasRepository.ts` replace `CANONICAL_BOOKS` and `getBookAbbreviation`.
- `bibleIO.ts` importer resolves book tags through the repository; `resolveAliasLanguageTag()` maps `eng` → `en`.
- English fallback when a translation language has no alias rows yet (Bugbot fix).
- Generator script `scripts/generate-book-aliases-seed.mjs` reproduces the seed from legacy data.
- Tests: `bookAliasRepository.test.ts` (legacy parity, uniqueness, cross-language, en fallback); `bibleIO.test.ts` updated to seed DB.

Quality gates: typecheck 0 errors, lint 0 warnings, 440/440 tests pass.
