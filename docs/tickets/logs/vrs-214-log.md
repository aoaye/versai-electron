## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area     | Files                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared   | `taxonomy/registry.ts`, `deterministicTaxonomySuggestions.ts`, `taxonomyReviewTypes.ts`, `applyTaxonomySuggestions.ts`, `taxonomySuggestion.ts` |
| DB       | migration `0026`, `songTaxonomyReviewRepository.ts`                                                                                             |
| Main/IPC | `handlers/songs.ts`, `versaiApi.ts`, preload                                                                                                    |
| Renderer | `useTaxonomySuggestion.ts`, `TaxonomySuggestionReviewDialog.tsx`, `SongEditor.tsx`                                                              |
| Tests    | `deterministicTaxonomySuggestions.test.ts`, `applyTaxonomySuggestions.test.ts`, `structuredGeneration.test.ts`                                  |

### Interface proposal

- Versioned static `REGISTERED_TAXONOMY` with bounded IDs → tag name mapping
- Deterministic alias/keyword suggestions before SLM; `taxonomy-suggestion` only fills gaps
- `song_taxonomy_review_decisions` suppresses dismissed suggestions until source hash changes
- Accept → undoable `set_tags`; Dismiss → metadata only; Edit → swap allowed taxonomy ID in review state
- Media theme suggestions expose local `media.search` results only — no generate/download/apply

### Test plan

Validator rejects unknown taxonomy IDs and forbidden inference fields; deterministic + apply tests; dismiss suppression; undo set_tags.

## Implementation review

**Date:** 2026-09-02  
**Verdict:** PASS (quality gates)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 286 suites passed (1901 tests)

## Completion summary

Added **Suggest themes** in Song Editor with bounded taxonomy registry, deterministic alias matching before SLM, reviewed Accept/Dismiss/Edit flow, and undoable `set_tags` apply.

**Shared:** `taxonomy/registry.ts`, `deterministicTaxonomySuggestions.ts`, `taxonomyReviewTypes.ts`, `applyTaxonomySuggestions.ts`, hardened `taxonomySuggestion` validator.

**DB/IPC:** migration `0026`, review decision persistence, `songs:scanTaxonomySuggestions` + `songs:recordTaxonomyReview`.

**Renderer:** `useTaxonomySuggestion`, `TaxonomySuggestionReviewDialog` with taxonomy Edit chips and local media search (reference only — no apply/generate).

**Note:** Taxonomy registry is static v1; administrator CRUD deferred. Unknown concepts cannot enter taxonomy without manual tag editing outside the suggestion flow.
