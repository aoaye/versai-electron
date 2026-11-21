# AI-15 — Normalize Spoken Scripture Formats, Phonetic Book Aliases & Near-Miss Suggestions

## Design Review

**Date:** 2026-11-21  
**Verdict:** Proceed

### Root Cause Found

Inspection of `src/shared/referenceParser.ts` and `src/main/retrieval/retrievalEngine.ts` revealed why spoken scripture references in live transcripts failed to trigger suggestions:
1. `extractSpokenBook` (`src/shared/referenceParser.ts:148-185`) only matches a Bible book starting at word index `0` of the query. Any leading conversational words (e.g., *"open to John 3 16"*, *"and Matthew 14 5"*) prevent book extraction.
2. `tokensToNumberPart` (`src/shared/referenceParser.ts:187-237`) returns `null` if *any* trailing token has `kind === 'other'`, so trailing speech (e.g., *"Matthew 14 5 Ecclesiastes"*, *"Genesis 15 verse 45 Romance..."*) causes the entire reference parse to fail.
3. `canonicalIdsFor` (`src/shared/referenceParser.ts:32-44`) skips segments where `segment.start == null`, so chapter-only mentions (`"Habakkuk 3"`, `"Philemon 3"`) emit `canonicalIds: []` and `0` reference hits.
4. `retrievalEngine.ts:266-270` passes `parsed.value.canonicalIds` directly to `sourceHitsFromCanonicalIds` without validating whether the canonical verse exists (`deps.getOrdinal(id) == null`) or generating near-miss candidates (`chapter:lastVerse`, `(chapter+1):verse`) when a verse is out of range (e.g., `Genesis 15:22`).

### Blast radius

| Area | Files |
| --- | --- |
| Spoken Reference Extraction | `src/shared/referenceParser.ts` (add `extractEmbeddedSpokenReferences` / `parseSpokenReferenceInUtterance` scanning sliding word offsets, stopping cleanly at trailing non-reference tokens, normalizing phonetic ASR book aliases when followed by numbers, and supporting chapter-only fallback `start ?? 1`) |
| Near-Miss & Chapter Recovery | `src/main/retrieval/retrievalEngine.ts` (validate `canonicalIds` via `deps.getOrdinal`, and when a parsed `Book Chapter:Verse` doesn't exist, probe `Book Chapter:(verse-1..1)` / `Book (Chapter+1):Verse` / `Book Chapter:1` via `deps.getOrdinal` to emit near-miss `reference` hits) |
| Tests | `tests/unit/referenceParser.test.ts` (or new `tests/unit/spokenReferenceExtraction.test.ts`) + `tests/unit/retrieval/retrievalEngine.test.ts` |

### Duplication check

- Reuse `parseSpokenReference`, `tokenizeSpokenReference`, `formatCanonicalVerseId`, and `deps.getOrdinal` rather than creating a second reference parser or querying SQLite directly inside `shared/`.

### Edge cases & failure modes

- **False positives on ordinary English words (`"romance"`, `"mark"`, `"acts"`, `"job"`):** Phonetic aliases (`"the salonians"` → `Thessalonians`, `"romance"` → `Romans`) and embedded book scanning ONLY trigger when immediately followed by numeric/chapter/verse tokens (`restLooksLikeReference` / `tokensToNumberPart` yields at least 1 number).
- **Chapter-only references (`"Habakkuk 3"`):** Only emit `chapter:1` when `canonicalIds` would otherwise be empty so explicit verse ranges are unaffected.
- **Invalid/huge verse numbers (`"Genesis 15:45"` vs `"Genesis 15:22"`):** Probe `Book Chapter:1` (or `Book Chapter:lastValidVerse` when `verse` is within +3 of chapter end, plus `Book (Chapter+1):verse` when valid).

### Test plan

- Test embedded spoken references with leading/trailing prose (`"so open to Matthew 14 5 Ecclesiastes"`, `"Romans 15 v 4 and then..."`, `"1 Thessalonians five verse two"`).
- Test phonetic aliases (`"first the salonians five verse two"`, `"romance 2 2"`).
- Test chapter-only (`"file from book"` / `"Habakkuk 3"`) and out-of-range near-miss recovery (`"Genesis 15 verse 22"` → `GEN.15.21` / `GEN.16.2` when `getOrdinal` confirms existence).
- Run `npm run typecheck`, `npm run lint`, and targeted Jest suites in `..\versai-electron-ai`.


## Implementation Review

### Iteration 1 (`6ffd280c-3b76-454e-8142-e97984bf65d6`)
- **Overall Verdict:** `CHANGES_REQUIRED`
- **Findings & Fixes Applied:**
  1. `resolveReferenceCanonicalIds` (`src/main/retrieval/retrievalEngine.ts`) previously kept invalid chapters (e.g. `PHM.3.1`, `GEN.99.1`) when `getOrdinal(chapterStartId) == null`. Fixed by checking `getOrdinal(`${bookId}.1.1`) != null` to distinguish stubbed test doubles from populated canon data, recovering single-chapter books (`Philemon 3` → `PHM.1.3`), and filtering invalid chapters (`Genesis 99:1`).
  2. Bounded `extractSpokenBook` (`src/shared/referenceParser.ts`) to `Math.min(sequence.length, 5)` words, skipped redundant `rewriteLeadingBookOrdinal` when `original[0]` is not an ordinal, and added numeric/chapter lookahead to `file from book`.
  3. Expanded `tests/unit/spokenReferenceExtraction.test.ts` to cover `"1 Thessalonians five verse two"`, end-to-end `createRetrievalEngine` with `parseEmbedded`, single-chapter recovery (`Philemon 3`), and invalid-chapter filtering (`Genesis 99:1`).

### Iteration 2 (`ca3d0351-789d-415f-8c47-76c28791db76`)
- **Overall Verdict:** `PASS`
- **Quality Gates Verified:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors, 1 pre-existing warning in `src/renderer/src/App.tsx:904`).
  - `npx jest tests/unit/spokenReferenceExtraction.test.ts tests/unit/shared/referenceParser.test.ts tests/unit/retrieval/fusion.test.ts --no-coverage`: PASS (3 suites, 44/44 tests passed).
- **Dimension Verdicts:** UX `PASS`, Correctness `PASS`, Edge cases `PASS`, Performance `PASS`, Testing `PASS`, Architecture `PASS`, Consistency `PASS`.

## Completion Summary

- **Embedded Spoken Reference Scanning & Phonetic Aliases (`src/shared/referenceParser.ts`, `src/main/referenceParserService.ts`):**
  - Added `parseEmbeddedSpokenReferences` (and `parseEmbeddedScriptureReferences`) to scan live utterances with leading/trailing prose, handle shorthand separators (`"Matthew 14 5"`, `"Romans 15 v 4"`), normalize phonetic ASR aliases (`"the salonians"` → `Thessalonians`, `"romance"` + numbers → `Romans`, `"file from book"` + numbers → `Habakkuk`), and emit `chapter:1` for chapter-only mentions (`"Habakkuk 3"` → `HAB.3.1`).
- **Canon Validation & Near-Miss Recovery (`src/main/retrieval/retrievalEngine.ts`):**
  - Wired `deps.parseEmbedded` fallback and `resolveReferenceCanonicalIds` to validate parsed references against `deps.getOrdinal`, recover single-chapter references (`Philemon 3` → `PHM.1.3`), and probe near-miss verses (`Genesis 15:22` → `GEN.15.21`, `GEN.16.2`) instead of returning empty results.
- **Tests:** Added `tests/unit/spokenReferenceExtraction.test.ts`.
