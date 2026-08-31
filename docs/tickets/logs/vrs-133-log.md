# VRS-133 — Add multi-translation retrieval

**Ticket:** VRS-133
**Epic:** 27 — Scripture Retrieval Platform
**Status:** In progress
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
