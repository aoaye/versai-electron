# VRS-362 — Support universal Bible import formats (Beblia XML, OSIS/USX milestones, USFX, ThML, CSV/TSV, JSON/FreeShow, VPL TXT/Markdown, and ZIP bundles)

## Design Review

**Reviewed against:** `main` (`178cf173`)
**Verdict:** **READY TO IMPLEMENT**

### 1. Blast Radius

- `src/db/repositories/bookAliasRepository.ts`: add `resolveBookByNumber(bookNumber, languageTag = 'en')` reusing existing `ensureBookCaches()` + `bookNumberToIdCache` + `getBookDisplayNameForNumber()` (fixes numeric book IDs `"1"`..`"66"` across Beblia, Zefania `bnumber`, CSV, and JSON without duplicating book tables).
- `src/main/bibleParsers/` (new modular parsers):
  - `shared.ts`: shared types (`MatchedBook`, `ParsedVerse`, `ParsedBible`), security/size caps, `stripBomAndNormalize`, extended `decodeHtmlEntities`, `matchBook` (numeric + alias), metadata detectors, linear XML attribute/inline cleaner, `dedupeAndSortVerses`.
  - `xmlParsers.ts`: `parseOpenSong`, `parseBeblia`, `parseZefania` (hardened `<NOTE>`/`<STYLE>`/`<BR/>` + `bnumber` fallback), `parseOsis` (container + milestones), `parseUsx` (2.0/3.0 milestones), `parseUsfx`, `parseThml`.
  - `tabularParser.ts`: linear RFC-4180 CSV/TSV parser (4-col & 5-col, headered/headerless, quoted fields).
  - `jsonParser.ts`: JSON / FreeShow `.fsb` (flat arrays, nested `{ books }`, keyed objects).
  - `textParsers.ts`: `parseUsfm`, `parseVpl`, `parseMarkdown`.
  - `zipBundle.ts`: in-memory `adm-zip` multi-file bundle parser (zero disk extraction, strict zip-slip/zip-bomb/nested-zip caps, junk skipping, canonical merge/dedup).
- `src/main/bibleIO.ts`: slim orchestrator/detector registry re-exporting all existing public symbols (`parseBibleFile`, `matchBook`, `decodeHtmlEntities`, types) and adding `parseBibleBuffer(buffer, fileName)`.
- `src/main/ipc/handlers/bible.ts`: expand `bible:install` dialog filter to `['xml', 'usx', 'osis', 'usfm', 'sfm', 'txt', 'csv', 'tsv', 'json', 'fsb', 'md', 'zip']`, check `fs.stat` size cap (`50 MiB`), read `Buffer`, and call `parseBibleBuffer`.

### 2. Security & Edge Cases

- **Raw size cap:** `50 MiB` enforced via `fs.stat` before `fs.readFile` and inside `parseBibleBuffer`/`parseBibleFile`.
- **ZIP-slip & ZIP-bomb caps:** in-memory only (`entry.getData()`), reject `..` / leading `/` or `\` / Windows drive prefix / NUL / Unix symlinks, `MAX_ZIP_ENTRIES = 256`, `MAX_ZIP_ENTRY_BYTES = 25 MiB` (pre- & post-decompression), `MAX_ZIP_TOTAL_BYTES = 100 MiB` (pre- & post-decompression), reject nested `.zip`.
- **Primary-key safety:** deduplicate `(bookNumber, chapter, verse)` and canonically sort before returning so `bibleRepository.ts:81` never throws `SQLITE_CONSTRAINT_PRIMARYKEY`.
- **ReDoS safety:** linear tag scanners for XML and character state machine for CSV/TSV.
- **UTF-8 BOM & CRLF:** stripped/normalized uniformly.

### 3. Test Plan

- Non-regression: keep all existing tests in `tests/unit/utils/bibleIO.test.ts` and `tests/unit/db/migrateVerseText.test.ts` passing unmodified.
- New unit tests (`tests/unit/utils/bibleParsers.test.ts`): Beblia NLT/TLB, OSIS/USX milestones, Zefania `<NOTE>`/`<STYLE>`/`<BR/>` + `bnumber`, USFX, ThML, CSV/TSV, JSON/FreeShow `.fsb`, VPL `.txt`, Markdown `.md`, multi-file `.zip` bundles, UTF-8 BOM/CRLF, and security/DoS caps (zip-slip, nested zip, oversized/entry-cap zip bomb, corrupt/0-verse inputs).

## Implementation Reviews

### Pass 1

- **Reviewer 1 (7 dimensions):** `CHANGES_REQUIRED` — `UX`, `Performance`, `Architecture`, `Consistency` PASS; `Correctness`, `Edge cases`, `Testing` CHANGES_REQUIRED.
  - `looksLikeTabular` in `src/main/bibleIO.ts` could steal VPL `.txt`/`.md` files with prose commas.
  - `isHeaderRow` in `src/main/bibleParsers/tabularParser.ts` matched `"book"` in verse 1:1 on headerless CSV/TSV.
  - `<bible` metadata regex in `src/main/bibleParsers/shared.ts` matched `<BIBLEBOOK bname="Genesis">`.
  - `decodeHtmlEntities` decoded `&amp;` before other entities (double-unescaping risk).
  - `parseUsfx` omitted XML comment skipping.
  - Requested regression tests for those paths + invalid JSON/empty/0-verse errors.
- **Reviewer 2 (Defect-First & Security):** `CHANGES_REQUIRED` — 0 HIGH, 3 MEDIUM, 4 LOW.
  - Same `tabularParser.ts` header false positive.
  - `zipBundle.ts` used `allVerses.push(...parsed.verses)` (stack overflow risk on large entry).
  - `parseOpenSong` and `parseZefania` used nested `[\s\S]*?` regexes (O(N²) on unclosed tags + comment blindspot).
  - `parseUsfx` missing comment skip; XML metadata scan unbounded; `bible.ts` missing `stats.isFile()` and `translationId` length cap; `ensureDisplayNameCache` lacked loaded-language set.
- **Fixes applied:** Resolved all findings across `shared.ts`, `tabularParser.ts`, `zipBundle.ts`, `xmlParsers.ts`, `bibleIO.ts`, `bible.ts`, and `bookAliasRepository.ts`, and added targeted regression tests in `tests/unit/utils/bibleParsers.test.ts`. Verified Prettier, ESLint (0 warnings), `typecheck:node` (0 errors), and Jest (3/3 suites, 21/21 tests).

### Pass 2

- **Reviewer 1 (7 dimensions):** `CHANGES_REQUIRED` — only `Correctness` flagged.
  - `parseOpenSong` in `src/main/bibleParsers/xmlParsers.ts:65-76` dropped inline closing tags inside `<v>`, truncating trailing verse text after `<note>...</note>`.
- **Reviewer 2 (Defect-First & Security):** `CHANGES_REQUIRED` — 0 HIGH security issues, 1 MEDIUM correctness bug.
  - `zipBundle.ts:132-138` adopted the first entry's filename stem (e.g. `01-GEN`) instead of the archive filename (e.g. `KJV`) when entries lack embedded metadata.
- **Fixes applied:** Preserved inline closing tags inside `<v>` in `parseOpenSong`, filtered out entry filename stems in `parseBibleZip`, and added regression tests for both in `tests/unit/utils/bibleParsers.test.ts`. Verified Prettier, ESLint (0 warnings), `typecheck:node` (0 errors), and Jest (3/3 suites, 21/21 tests).

### Pass 3 (Final)

- **Reviewer 1 (7 dimensions):** **PASS** (all 7 dimensions PASS).
- **Reviewer 2 (Defect-First & Security):** **PASS** (0 defects, 0 HIGH/MEDIUM security issues).

## Completion Summary

Expanded VersAI's Bible importer (`src/main/bibleIO.ts`, `src/main/bibleParsers/*`, `src/main/ipc/handlers/bible.ts`, and `src/db/repositories/bookAliasRepository.ts`) into a universal, security-hardened importer supporting:

- **XML:** Beblia / Holy-Bible-XML (`<book>/<chapter>/<verse>` with numeric resolution), hardened Zefania XML (`<NOTE>`/`<STYLE>`/`<BR/>` + `bnumber` fallback), OpenSong (`<b>/<c>/<v>`), OSIS (container + milestones), USX 2.0/3.0 (container + milestones), USFX, and ThML — all using linear, comment-safe tag scanners.
- **Tabular:** RFC-4180 CSV/TSV (4-col & 5-col, headered/headerless, quoted fields) with strict per-cell header detection.
- **JSON / FreeShow:** `.json` / `.fsb` flat arrays, nested `{ books }`, and `Object.hasOwn`-guarded keyed maps.
- **Text / Markdown:** USFM/SFM, Verse-Per-Line `.txt` (checked before loose tabular detection), and Markdown `.md`.
- **ZIP Bundles:** In-memory `adm-zip` multi-file bundle parsing (never extracts to disk) enforcing zip-slip, symlink, nested-ZIP (extension + magic bytes), entry-count (`256`), per-entry (`25 MiB`), and total-size (`100 MiB`) caps, iterative array push, and archive-name fallback when entries lack embedded metadata.
- **IPC & Dialog:** Expanded `bible:install` file picker to all 12 extensions (`BIBLE_INSTALL_EXTENSIONS`), added `stats.isFile()` and `50 MiB` size cap checks before reading `Buffer`, and capped sanitized `translationId` to 32 characters.
- **Book Resolution:** Added `resolveBookByNumber` and `loadedDisplayNameLanguages` tracking in `src/db/repositories/bookAliasRepository.ts`.

### Notes & Deviations

- Ref reference note: `docs/tickets/vrs-362.md` originally referenced `src/shared/bible/bookAliasResolver.ts`, which does not exist; reused `src/db/repositories/bookAliasRepository.ts` instead.
- `npm run typecheck:web` fails on an unrelated pre-existing error (`LocalControlSection.tsx`: missing `qrcode.react` module); not touched on this branch.
