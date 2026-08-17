# VRS-110 — Model versification differences across translations

**Ticket:** VRS-110  
**Epic:** 24 — Canonical Scripture Model  
**Branch:** `vrs-110`

## Design Review

**Verdict:** Proceed (deviation-only alignment table + query API)

### Blast radius

| Area                                          | Impact                                                      |
| --------------------------------------------- | ----------------------------------------------------------- |
| `src/db/schema.ts`                            | `verse_alignments`; `resolved_at` on `verse_map_exceptions` |
| `src/db/migrations/0013_verse_alignments.sql` | New table + column                                          |
| `src/db/data/verse-alignments.json`           | Seed dataset with provenance                                |
| `src/db/seedVerseAlignments.ts`               | Idempotent seed                                             |
| `src/db/repositories/alignmentRepository.ts`  | `resolveInTranslation`, `toCanonical`                       |
| `src/db/reconcileVerseMapExceptions.ts`       | Mark explained exceptions; list unresolved                  |

**Unchanged:** `getVersesByRange`, renderer scripture UI (until VRS-112).

### Interface proposal

- `verse_alignments.kind`: `MERGED`, `SPLIT`, `OMITTED`, `OFFSET` (ONE_TO_ONE implied via `bible_verses.canonical_verse_id`)
- `resolveInTranslation(canonicalVerseId, translationId)` → discriminated union including `{ kind: 'OMITTED' }`
- `toCanonical(translationId, localAddress)` → inverse for ONE_TO_ONE, MERGED, SPLIT, OFFSET
- `listUnresolvedVerseMapExceptions()` diagnostic query

### Test plan

- Fixture DB: ONE_TO_ONE, OMITTED, MERGED, OFFSET psalm; inverse tests; unresolved exception listing

---

## Implementation Summary

Delivered VRS-110 on branch `vrs-110`:

1. **Schema** — `verse_alignments` table; `resolved_at` on `verse_map_exceptions`.
2. **Seed** — `src/db/data/verse-alignments.json` with Mark 16:9–20, John 7:53–8:11, shorter interpolations, Psalm superscription OFFSET; `seedVerseAlignments()` in init.
3. **Repository** — `alignmentRepository.ts` with `resolveInTranslation`, `toCanonical`, `listUnresolvedVerseMapExceptions`, `reconcileVerseMapExceptions`.
4. **Tests** — 7 cases in `alignmentRepository.test.ts`.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 436/436 passed

### Next in Epic 24

- **VRS-112** — express verse selections as canonical references
- **VRS-116** — dual-translation rendering using alignments
