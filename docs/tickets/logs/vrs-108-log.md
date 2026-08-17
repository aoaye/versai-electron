# VRS-108 — Migrate Bible text onto canonical verse identity

**Ticket:** VRS-108  
**Epic:** 24 — Canonical Scripture Model  
**Branch:** `vrs-108`

## Design Review

**Verdict:** Proceed (additive phase-one migration; backfill outside startup path)

### Blast radius

| Area                                                   | Impact                                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------------------- |
| `src/db/schema.ts`                                     | Nullable `canonical_verse_id` on `bible_verses`; new `verse_map_exceptions` |
| `src/db/migrations/0011_bible_verses_canonical_id.sql` | ALTER + new table + indexes                                                 |
| `src/db/migrateCanonicalVerses.ts`                     | Batch backfill + status API                                                 |
| `src/main/canonicalBackfillDriver.ts`                  | Post-`renderer-ready` background loop                                       |
| `src/main/index.ts`                                    | Starts backfill driver after window interactive                             |
| `src/main/ipcHandlers.ts`                              | `canonical:getBackfillStatus`, progress events                              |
| `src/preload/index.ts`, `src/shared/types.ts`          | Canonical backfill IPC surface                                              |

**Unchanged callers:** `scriptureRepository` read paths, `bibleRepository` install shape, renderer scripture UI — all continue using translation-scoped ids and denormalised book columns until VRS-151.

### Duplication check

Book-number → USFM code resolution reuses `getBooks('PROTESTANT')` from `canonRepository` (seeded `canon_books.position`), not row `book_name`. No second mapping table.

### Interface proposal

- `backfillTranslation(translationId, batchSize)` → `{ processed, mapped, exceptions, complete }` per batch
- `getBackfillStatus()` → per-translation `{ translationId, status, lastRowid, mapped, exceptions, pending }`
- Settings key: `canonical_backfill:<translationId>` (JSON progress blob)
- Exception reasons: `unknown_book_number`, `no_such_canonical_verse`, `ambiguous_match`
- IPC: `canonical:getBackfillStatus`, event `canonical:backfill-progress`

### Edge cases

- Crash mid-batch → transaction rolls back; progress marker not advanced beyond committed batch
- Row already mapped → skipped via `canonical_verse_id IS NOT NULL`
- Row in exceptions → excluded via `NOT IN verse_map_exceptions`
- Unknown `book_number` (>66 or missing from PROTESTANT canon) → quarantined, not deleted
- New translation installed while app running → backfill driver picks up on next loop iteration after install completes
- Empty translation (0 verses) → status `complete` immediately

### Test plan

- Unit: full backfill maps fixture verses; interrupted/resumed matches uninterrupted; unmappable verse retained + one exception; scripture reads unchanged; `db.ts` does not invoke backfill
- No renderer UI in this ticket (status IPC only)

## Implementation Review (iteration 1)

**Overall verdict:** CHANGES_REQUIRED

### Quality gates (verified)

| Gate                | Result | Evidence                      |
| ------------------- | ------ | ----------------------------- |
| `npm run typecheck` | PASS   | Exit 0 — node + web tsc clean |
| `npm run lint`      | PASS   | Exit 0 — 0 warnings           |
| `npm test`          | PASS   | 76 suites, 412 tests, exit 0  |

### Acceptance criteria evidence

| Criterion                       | Status               | Evidence                                                                                                                                                                                                                                                 |
| ------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every row mapped or quarantined | Met (implementation) | `backfillTranslation` maps or inserts exception per row (`src/db/migrateCanonicalVerses.ts:197-242`); unique index prevents duplicate exceptions (`0011_bible_verses_canonical_id.sql:18`)                                                               |
| Interrupt/resume test           | Met                  | `resumes interrupted backfill without duplicating exceptions` (`tests/unit/db/migrateCanonicalVerses.test.ts:158`)                                                                                                                                       |
| Unmappable verse retained       | Met                  | `quarantines unmappable verses without deleting them` (`tests/unit/db/migrateCanonicalVerses.test.ts:131`)                                                                                                                                               |
| Startup unchanged               | Met                  | `initDatabase` runs migrations only (`src/db/db.ts:106-111`); backfill starts on `renderer-ready` (`src/main/index.ts:22-29`); static guard test (`tests/unit/db/migrateCanonicalVerses.test.ts:178`)                                                    |
| IPC progress observable         | Partial              | Handler + event wired (`src/main/ipcHandlers.ts:1505-1516`, `canonicalBackfillDriver.ts:16-20`, `preload/index.ts:187-196`); **progress payload overwrites cumulative `mapped`/`exceptions` with per-batch counts** (`canonicalBackfillDriver.ts:40,50`) |
| Scripture reads unchanged       | Partial              | Explicit column projection preserves `ScriptureVerseInfo` shape (`scriptureRepository.ts:119-129`, `146-155`); only `getVersesByRange` tested (`migrateCanonicalVerses.test.ts:170`); `searchVerses` unchanged behaviour not tested                      |
| typecheck / lint / test         | Met                  | See quality gates                                                                                                                                                                                                                                        |

### Dimension verdicts

| Dimension    | Verdict          | Notes                                                                                                                                                       |
| ------------ | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | CHANGES_REQUIRED | No UI required (in scope), but IPC progress payload reports incorrect cumulative totals when batch fields overwrite status                                  |
| Correctness  | CHANGES_REQUIRED | Core backfill logic correct; IPC progress merge bug; `searchVerses` read-path parity unverified                                                             |
| Edge cases   | CHANGES_REQUIRED | `unknown_book_number` and `no_such_canonical_verse` tested; `ambiguous_match` path (`migrateCanonicalVerses.ts:90-91`) untested                             |
| Performance  | PASS             | Backfill off startup path; batched transactions; `setImmediate` yield between batches; per-row spine lookup acceptable for background work                  |
| Testing      | CHANGES_REQUIRED | Five unit tests cover core backfill; missing IPC wiring test, `searchVerses` regression test, `ambiguous_match` case, explicit all-rows invariant assertion |
| Architecture | PASS             | Clean separation: migration module, background driver, IPC surface; reuses `getBooks('PROTESTANT')`; progress in settings per translation                   |
| Consistency  | PASS             | Matches existing IPC/preload patterns; schema/index conventions; explicit selects align with `ScriptureVerseInfo`                                           |

### Required changes before PASS

1. Fix `emitBackfillProgress` merge so cumulative `mapped`/`exceptions`/`pending` from `getBackfillStatus()` are not overwritten by per-batch counts from `BackfillBatchResult` (e.g. spread only `processed` and `complete` from the batch result).
2. Add a test asserting `searchVerses` output is unchanged after backfill (or broaden the read-path test to cover all verse-returning repository functions).
3. (Recommended) Add a unit test for the `ambiguous_match` exception reason.

### Tests covering new behaviour

- `maps every mappable verse onto canonical_verse_id`
- `quarantines unmappable verses without deleting them`
- `resumes interrupted backfill without duplicating exceptions`
- `leaves scripture read paths unchanged after backfill`
- `does not run canonical backfill from initDatabase`

---

## Implementation Review (iteration 2)

**Overall verdict:** PASS

### Fixes applied

1. **Stale progress after reinstall** — `resetTranslationBackfillProgress()` on bible install/uninstall; `backfillTranslation` checks `countPendingRows` before early exit; resets `lastRowid` when cursor is ahead of remaining rows.
2. **IPC progress payload** — `emitBackfillProgress` keeps cumulative totals from `getBackfillStatus()`; only `processed` and `complete` come from the batch result.
3. **`searchVerses` regression** — added to read-path parity test.
4. **Stale cursor recovery test** — `recovers from stale progress when new verse rows appear`.

### Reviewer verdicts

| Reviewer                            | Verdict                    |
| ----------------------------------- | -------------------------- |
| Bugbot (iteration 1)                | 2 findings — addressed     |
| Security Review                     | PASS — no medium+ findings |
| Implementation Review (iteration 2) | PASS — all 7 dimensions    |

### Quality gates (final)

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 413/413 passed

---

## Implementation Summary

Delivered VRS-108 on branch `vrs-108`:

1. **Schema** — nullable `canonical_verse_id` FK on `bible_verses`; `verse_map_exceptions` with unique `bible_verse_id`.
2. **Migration** `0011_bible_verses_canonical_id.sql`.
3. **Backfill module** — `migrateCanonicalVerses.ts` with batched/resumable `backfillTranslation`, `getBackfillStatus`, progress in `settings`.
4. **Driver** — `canonicalBackfillDriver.ts` runs after `renderer-ready`; schedules after bible install.
5. **IPC** — `canonical:getBackfillStatus`, `canonical:backfill-progress` event; preload + `VersaiAPI` types.
6. **Read-path preservation** — `getVersesByRange` and `searchVerses` use explicit column selects (no `canonicalVerseId` in API responses).
7. **Tests** — six cases in `migrateCanonicalVerses.test.ts`.

### Handoff to VRS-151

- `book_name` / `book_abbreviation` remain on `bible_verses`.
- `canonical_verse_id` stays nullable until exceptions are resolved (VRS-110) and readers migrate (VRS-109, VRS-112).
- Per-translation completion visible via `getBackfillStatus()` / `canonical:getBackfillStatus`.

### Next in Epic 24

- **VRS-109** — normalised and search text derivation
- **VRS-110** — versification mappings from `verse_map_exceptions`
