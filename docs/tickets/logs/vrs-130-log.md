# VRS-130 Log

## Design Review

**Verdict:** Proceed as one ticket. Deterministic typed + English spoken parser; reuse VRS-104 `parseReference` grammar; aliases injected via `BookResolver`. No fusion ranking. IPC `bible:parseReference` is in-scope as a thin main wrapper.

**Date:** 2026-08-19

### Decisions locked

- Do **not** fork a second typed grammar. `parseTypedReference` wraps `parseReference` and returns structured errors with spans instead of `null`.
- Spoken English normalizes to the typed grammar (`chapter`/`verse`/`through`/`from`, cardinals and ordinals, hyphenated compounds like twenty-eight).
- `BookResolver` stays injected. Main IPC uses `resolveBookAlias` (exact normalised alias, English fallback). Tests inject fixtures.
- Parser output: `VerseSegment[]` plus `canonicalIds` when `bookId` is available and the segment has verse bounds. Whole-chapter segments do not invent verse counts.
- Auto mode: try typed, then spoken if typed fails. Fusion wiring → VRS-131.
- Multilingual spoken numbers and French/Spanish keywords → VRS-149.
- Do not wait for VRS-112. Do not replace `ScriptureLibraryBrowser` catalog prefix matching (operator typing UX).

### Blast radius

| Area                                                          | Impact                                                     |
| ------------------------------------------------------------- | ---------------------------------------------------------- |
| `src/shared/spokenNumbers.ts`                                 | English number/keyword tables                              |
| `src/shared/referenceParser.ts`                               | `parseTypedReference` / `parseSpokenReference` / auto      |
| `src/shared/scriptureReference.ts`                            | Optional `bookId` on `BookResolver`; keep `parseReference` |
| `src/main/referenceParserService.ts`                          | Alias-backed parse for IPC and live                        |
| `src/main/ipc/handlers/bible.ts` + preload + `VersaiBibleApi` | `bible:parseReference`                                     |
| `tests/unit/shared/referenceParser.test.ts`                   | Named typed/spoken/error cases                             |
| Existing `scriptureReference.test.ts`                         | Unmodified behaviour                                       |

### Duplication

Reuse `parseReference`, `splitBookAndNumbers`, `normalizeSegments`, `formatCanonicalVerseId`, `resolveBookAlias`, `wrapHandler`.

### Edge cases

Empty input; unknown book (span on book part, not a silent other book); `John` vs `1 John`; `nm` → Numbers not Nahum; malformed `John 3:`; spoken `twenty eight` vs `twenty-eight`; mixed `Romans 8:28 through 31`.

### Test plan

Named tests from design-doc examples and VRS-104 round-trips. Alias-backed tests via `createTestDatabase`. IPC unit-test the service, not Electron. Existing `scriptureReference.test.ts` must stay green.

### Scope

One ticket. No fusion, no multilingual spoken numbers, no library-browser rewrite.

## Implementation Review — Iteration 1

**Overall: CHANGES_REQUIRED**

Auto preferred typed `unknown_book` for incomplete spoken input (`John chapter`). Spoken book-only `Romans` reported `unknown_book`.

## Implementation Review — Iteration 2

Prefer spoken `malformed` in auto; allow empty rest after known book → `malformed`. Tests added.

**Overall: CHANGES_REQUIRED** (Bugbot): `John verse sixteen` became whole-chapter 16.

## Implementation Review — Iteration 3

Verse keyword before chapter → `malformed`. Also: missing book `3:16` → `malformed`; ordinal rewrite keeps original spans; irregular spacing via `spanForWords`; successive spoken verses insert commas (`16,17` not `1617`); spoken verse-only → `malformed`.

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

Bugbot: no high/medium remaining after fixes (final low fixed). Security: no medium+. Gates: typecheck 0, lint 0, **132 suites / 837+ tests**.
