# Archive retrieval evaluation procedure (VRS-268)

This document is the **procedural** gate checklist. CI automates synthetic small/medium
regression only. Do **not** invent packaged OS PASS numbers, large-archive soak results,
or ANN packaging wins.

## Pins (synthetic regression)

| Pin                  | Value                                                             |
| -------------------- | ----------------------------------------------------------------- |
| Corpus               | `fixtures/synthetic-corpus.v1.json` (small + medium)              |
| Policy               | `capability-policy.v1.json` (`policyVersion: v1`)                 |
| Thresholds           | `thresholds.v1.json` (`thresholdsVersion: v1`)                    |
| Selected profile     | `src/shared/serviceArchive/archiveRetrievalProfile.ts` (`v1.0.0`) |
| Model (CI)           | `hash-32` int8                                                    |
| Runtime              | `nodejs-tsx-offline`                                              |
| Evidence designation | `synthetic-regression-only`                                       |

## Selected profile decision (frozen)

| Profile                | Decision    | Approved sizes | Notes                                                                |
| ---------------------- | ----------- | -------------- | -------------------------------------------------------------------- |
| `fts_lexical`          | **PASS**    | small, medium  | better-sqlite3 FTS5; lexical/structured fallback when semantic fails |
| `exact_bounded_matrix` | **PASS**    | small, medium  | `exactCosineTopK` bounded matrix in main / archive workspace only    |
| `sqlite_vector`        | **BLOCKED** | —              | No sqlite-vec in app; do not add native vector deps for packaging    |
| `sidecar_ann`          | **DEFER**   | —              | Not justified while exact matrix PASSes; packaging soak outstanding  |

**Default small/medium stack:** `fts_lexical` + `exact_bounded_matrix`  
**Semantic unavailable:** fall back to `fts_lexical`  
**Persistence:** vectors rebuildable from text + model hashes; accelerators disposable with `generation` + `checksum` (+ modelId/dimension/quantization/builtAt)  
**Allocation:** never unbounded whole-archive load on renderer or Live critical path

## Commands

```bash
# Fixture byte parity
npm run benchmark:archive-retrieval -- --validate-only

# Synthetic harness + capability gate evaluation
npm run benchmark:archive-retrieval:gates

# Or explicitly:
npm run benchmark:archive-retrieval -- --evaluate-gates

# Optional large corpus (local soak — not a fabricated CI PASS)
npm run benchmark:archive-retrieval -- --evaluate-gates --include-large --out /tmp/archive-retrieval-large
```

## Procedural gates (DEFER / BLOCKED until run)

| Gate                 | Decision | How to complete                                                                 |
| -------------------- | -------- | ------------------------------------------------------------------------------- |
| `packagedWindows`    | DEFER    | Packaged app: archive search FTS + exact matrix; lexical fallback when semantic |
| `packagedMacOS`      | DEFER    | Same checklist on macOS                                                         |
| `packagedLinux`      | DEFER    | Same checklist on Linux                                                         |
| `largeArchiveSoak`   | DEFER    | `--include-large` or consented corpus; record RSS/latency/rebuild in ticket log |
| `annPackagingSoak`   | DEFER    | Only after an ANN candidate is justified; never invent numbers                  |
| `sqliteVecPackaging` | BLOCKED  | Remains blocked until an independent packaging ticket proves safety             |

## Fail-closed / honesty rules

- Unsupported native/runtime combinations report **UNAVAILABLE** / **BLOCKED** and fall back to lexical/structured search — never crash Live/renderer.
- Accelerator corruption cannot lose archive source-of-truth data (rebuild from text + hashes).
- Synthetic PASS ≠ packaged PASS.

## Out of scope here

- Production ingestion → VRS-269
- `ArchiveSearchService` / fusion → VRS-270
- Archive UI → VRS-271
- Cloud vector services → later hosted work
