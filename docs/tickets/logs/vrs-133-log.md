# VRS-133 — Add multi-translation retrieval

**Ticket:** VRS-133
**Epic:** 27 — Scripture Retrieval Platform
**Status:** In review
**Updated:** 2026-08-31

---

## Design Review

**Date:** 2026-08-31
**Tree:** `vrs-133` from latest `main` (post VRS-160 park)
**Verdict:** **Proceed**

### Blocker status

| Ticket  | Status   | Notes                                       |
| ------- | -------- | ------------------------------------------- |
| VRS-131 | Complete | Fusion profile + RRF collapse by canonical  |
| VRS-129 | Complete | Per-translation FTS already multi-id ready  |
| VRS-125 | Complete | Pivot-only semantic; no per-translation vec |

### Blast radius

| Area             | Paths                                                                             | Change                                                                                     |
| ---------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Engine options   | `retrievalEngine.ts`, IPC `retrieval.ts`, preload, `versaiApi.ts`                 | Add `searchTranslationIds` / `displayTranslationId`; keep `translationIds` as search alias |
| Lexical → fusion | `lexicalToSourceHits`, `fusion.ts` `SourceHit`                                    | Preserve `translationId`; multi-lex RRF + agreement cap                                    |
| Profile          | `retrievalProfile.ts`                                                             | `maxSearchTranslations`, `agreementCap`                                                    |
| Corpus resolve   | New `src/shared/retrieval/searchCorpus.ts`                                        | Automatic / current / selected → id list                                                   |
| Settings + UI    | `AppSettings`, settingsStore, ScriptureLibraryBrowser (or compact corpus control) | Persist mode + selected ids                                                                |
| Callers          | `scriptureStore`, `liveSuggestionStore`                                           | Search many; hydrate `displayTranslationId` (primary)                                      |
| Tests            | fusion, engine/store, install FTS-only invariant                                  | AC coverage                                                                                |

### Duplication check

- Do **not** fork FTS or vector index — FTS already accepts `translationIds[]`; vectors stay pivot-only.
- Do **not** embed on install — reuse bibleRepository FTS rebuild only.
- Display pair (VRS-113) stays primary/secondary UI; this ticket owns **search corpus**, not dual-slide layout.
- Collapse-by-canonical already in `fuseSourceHits`; extend evidence, don’t add a second merger.

### Interface proposal

1. `RetrievalSearchOptions.searchTranslationIds?: readonly string[]` (+ `translationIds` alias).
2. `RetrievalSearchOptions.displayTranslationId?: string` (documented; hydration remains renderer-side).
3. `SourceHit.translationId?: string`; fusion keys lexical ranks per `(verse, translationId)` then caps agreement contributions.
4. `RetrievalCandidate.agreementCount?: number` — distinct lexical translation ids that contributed (evidence).
5. `resolveSearchTranslationIds({ mode, selectedIds, displayTranslationId, installedIds, max })`.
6. Settings: `searchCorpusMode: 'automatic' | 'current' | 'selected'`, `searchTranslationIds: string[]`.

### Edge cases

- Empty / unknown selected ids → fall back to display (or display+pivot when automatic).
- Display not installed → still search pivot if present; hydrate may fail gracefully (existing error path).
- Single-translation corpus → agreementCount 0/1; scores match prior RRF behavior for one lex source.
- Cap: at most `agreementCap` lexical translation contributions per verse (best ranks first).
- IPC max 32 ids unchanged; profile `maxSearchTranslations` default 3 for Automatic.

### Test plan

- Unit: two lexical translations → one candidate; score ≥ single-translation; agreementCount ≥ 2.
- Unit: hydrate path uses display id while search used multiple (store mock).
- Unit: install path / invariant — verse FTS rebuild for new translation; vector artifact byte size unchanged (or no chunk/vector rebuild call).
- Existing fusion/lexical tests still pass.
- typecheck / lint / test gates.

### Size

Single concern (multi-translation search corpus + agreement). Proceed without split.

## Implementation Review — Iteration 1

**Date:** 2026-08-31
**Tree:** `vrs-133` vs `main` (committed + working tree)
**Reviewers:** bugbot, security-review, independent seven-dimension agent (did not author the code).

### Overall: **CHANGES_REQUIRED**

| Dimension    | Verdict          | Notes                                                                                                                                   |
| ------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS             | Scripture library “Search in” corpus control (Automatic / Current / Selected) wired to settings; live inherits the same corpus resolve. |
| Correctness  | CHANGES_REQUIRED | Shared FTS `LIMIT` across the corpus can starve non-dominant translations and suppress agreement boost (see Bugbot).                    |
| Edge cases   | CHANGES_REQUIRED | Same starvation under Selected (≤3 ids) + `lexicalLimit: 50`; empty `installedBibles` treats filter as allow-all until load.            |
| Performance  | PASS             | Still one lexical FTS query + pivot-only semantic; agreement cap is O(hits).                                                            |
| Testing      | CHANGES_REQUIRED | Missing store test that search uses multiple ids while hydrate uses display only (design-review test plan).                             |
| Architecture | PASS             | Corpus resolve in shared module; fusion agreement on canonical; hydrate stays renderer-side; semantic unchanged.                        |
| Consistency  | PASS             | Matches existing retrieval/settings/store patterns; `translationIds` alias retained.                                                    |

### Independent reviewer outcomes

| Source          | Outcome                                                                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bugbot          | **High:** `retrievalEngine.ts` / `lexicalSearchEngine.ts` — multi-id FTS uses one global `lexicalLimit`; a stronger translation can consume the budget so peers contribute zero hits and agreement never fires. |
| Security-review | No medium+ issues. Zod caps (32 ids), parameterized FTS `IN (?)`, renderer filters installed ids. `displayTranslationId` unused in main (documented).                                                           |

### Acceptance criteria evidence

| AC                                                            | Status                                             | Evidence                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Multi-translation lexical without extra semantic index     | Met (path exists; fairness gap under shared LIMIT) | Lexical: `retrievalEngine.ts:206` + `lexicalToSourceHits` (`:51–74`) passes `searchTranslationIds`. Semantic: `semanticToSourceHits` (`:117–137`) takes no translation list — pivot `IndexService` only. Corpus: `searchCorpus.ts:23–66`.                                                                           |
| 2. Dedupe by canonical; display text from display translation | Met                                                | Collapse: `fusion.ts:113–189` keys `byVerse` on `canonicalVerseId`. Hydrate display: `scriptureStore.ts:772–773`, `liveSuggestionStore.ts:101–102` use primary/`translationId`, not the search corpus list.                                                                                                         |
| 3. Install updates FTS only, not vector size (test)           | Met (call-site boundary)                           | Install: `bibleRepository.ts:189` `rebuildVerseFtsForTranslation` only. Test: `multiTranslationInstallBoundary.test.ts:9–19` asserts FTS rebuild present and no `generateChunks` / `IndexService` / `rebuildChunkFtsForPivot`. (Static source boundary, not byte-size measurement — allowed by design-review “or”.) |
| 4. typecheck                                                  | Met                                                | `npm run typecheck` exit 0 (node + web `tsc --noEmit`).                                                                                                                                                                                                                                                             |
| 5. lint                                                       | Met                                                | `npm run lint` exit 0 (`eslint --cache .`).                                                                                                                                                                                                                                                                         |
| 6. test                                                       | Met                                                | `npm test`: 205 passed, 1 skipped suites; 1368 passed, 1 skipped tests.                                                                                                                                                                                                                                             |

### Quality gates (this review)

```
npm run typecheck  → 0 errors (exit 0)
npm run lint       → 0 warnings (exit 0)
npm test           → 205/206 suites passed (1 skipped); 1368/1369 tests passed (1 skipped)
```

### Top fixes required before re-review

1. **Per-translation lexical budget** — Query each corpus translation with its own limit (or equivalent UNION / fair share) before fusion so agreement boost is reachable when multiple translations are selected. Cite: `lexicalSearchEngine.ts:35–52`, `retrievalEngine.ts:206`.
2. **Store coverage for multi-corpus + display hydrate** — Unit test with ≥2 installed translations and Automatic/Selected mode asserting `searchTranslationIds` length ≥ 2 while `hydrateCanonicalRefs` is called with the display/primary id only (design-review test plan item). Current store tests only exercise single-id corpora (`scriptureStore.test.ts:1095–1102`, `liveSuggestionStore.test.ts:148–157`).
3. **(Secondary)** Align `buildFusionDebug` with `agreementCap` so diagnostics match fused scores (`fusion.ts:193–248` vs `:113–151`).

Do **not** mark Complete or open a PR until Iteration 2 returns overall PASS.
