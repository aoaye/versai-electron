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

---

# Epic 44 verification gate (VRS-274)

VRS-274 composes the VRS-268 retrieval harness with the VRS-269–273 end-to-end
soak into a single **Epic 44 verification report**. Every archive capability
gets a versioned PASS / BLOCKED decision tied to the exact corpus + runtime
pins. Packaged Windows / macOS / Linux DEFER **until an operator records the
platform checklist** — never fabricated in CI.

## Epic 44 pins

| Pin                     | Value                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------- |
| Policy                  | `epic44-policy.v1.json` (`policyVersion: v1`)                                          |
| Thresholds              | `epic44-thresholds.v1.json` (`thresholdsVersion: v1`)                                  |
| Capability record       | `src/shared/serviceArchive/archiveEpic44Gates/capabilityRecord.ts`                     |
| Retrieval policy        | `capability-policy.v1.json` (VRS-268)                                                  |
| Retrieval thresholds    | `thresholds.v1.json` (VRS-268)                                                         |
| Corpus                  | `fixtures/synthetic-corpus.v1.json`                                                    |
| Platforms dir           | `epic44-platforms/local/` (gitignored)                                                 |
| Chunk profile version   | `archive-chunks-v1` (VRS-269)                                                          |
| Profile version         | `v1.0.0` (VRS-268 selected profile)                                                    |
| e2e snapshot (optional) | `reports/epic44-e2e.snapshot.v1.json` (written by `archiveEpic44E2E.test.ts` when run) |

## Capability decisions (frozen — VRS-274 v1)

| Capability        | Decision | Safe default     | Notes                                                                |
| ----------------- | -------- | ---------------- | -------------------------------------------------------------------- |
| `ingest`          | PASS     | enabled          | VRS-269 atomic activation + idempotency                              |
| `retrieval`       | PASS     | lexical_fallback | VRS-268 FTS + bounded exact matrix (small/medium)                    |
| `search`          | PASS     | lexical_fallback | VRS-270 RRF fusion + evidence links; semantic optional               |
| `workspace`       | PASS     | enabled          | VRS-271 renderer-safe archive workspace                              |
| `collections`     | PASS     | reference_only   | VRS-272 saved queries + collections + exports; ref-only redacts      |
| `maintenance`     | PASS     | enabled          | VRS-273 audit + resumable rebuild + compact; prior gen stays active  |
| `liveConcurrency` | PASS     | enabled          | Yield archive work under asrBusy; search still returns within budget |
| `review`          | PASS     | enabled          | Canonical Service Review remains usable if archive is BLOCKED        |

## Procedural gates (DEFER / BLOCKED until run)

| Gate                 | Decision | How to complete                                                                                                   |
| -------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `packaged.windows`   | DEFER    | Build packaged installer, run archive-workspace checklist, record with `benchmark:archive-epic44:record-packaged` |
| `packaged.macos`     | DEFER    | Same on macOS                                                                                                     |
| `packaged.linux`     | DEFER    | Same on Linux                                                                                                     |
| `largeArchiveSoak`   | DEFER    | `--include-large` locally; record RSS / latency / rebuild in ticket log                                           |
| `annPackagingSoak`   | DEFER    | Only after an ANN candidate is justified (VRS-268 stub)                                                           |
| `sqliteVecPackaging` | BLOCKED  | Independent packaging ticket required; do not add sqlite-vec                                                      |
| `graphPrivacyGate`   | DEFER    | Graph inputs owned by VRS-283. Epic 44 records `graphInputsPresent=false` and defers.                             |

## Packaged platform recording (operator flow)

CI never fabricates packaged PASS. To promote a packaged OS from DEFER to PASS:

```bash
# 1. Build and install the packaged app for the target OS.

# 2. Manually walk the checklist inside the installed app:
#      - Archive workspace opens
#      - FTS search returns results
#      - Exact matrix works in the workspace surface
#      - Semantic-unavailable path shows lexical fallback (no crash)
#      - Maintenance actions (audit/rebuild/compact) run and complete

# 3. Write a record template:
npm run benchmark:archive-epic44:record-packaged -- \
  --record-packaged linux --operator "operator-handle" \
  --build 1.0.0 --runtime electron-30

# 4. Edit the produced JSON at
#      scripts/archive-retrieval-benchmark/epic44-platforms/local/<os>.record.v1.json
#    Set each checklist boolean based on what you actually verified.
#    Add operator notes.

# 5. Re-run the Epic 44 gates:
npm run benchmark:archive-epic44:gates
```

The gate promotes DEFER → PASS only when every checklist boolean is `true`.
A false checklist becomes BLOCKED and the CLI exits non-zero.

## Commands

```bash
# Compose the Epic 44 report (retrieval + optional e2e snapshot + records)
npm run benchmark:archive-epic44

# Evaluate the Epic 44 gates and exit non-zero on failure
npm run benchmark:archive-epic44:gates

# Point at a Jest-produced e2e snapshot (see archiveEpic44E2E.test.ts)
npm run benchmark:archive-epic44:gates -- \
  --e2e-snapshot reports/epic44-e2e.snapshot.v1.json
```

## Fail-closed / honesty rules (Epic 44)

- Retrieval / search BLOCKED → app must fall back to lexical / structured
  search; canonical Service Review remains usable.
- Sqlite-vec / sidecar ANN never PASS from CI (inherit VRS-268 stub floors).
- Packaged Windows / macOS / Linux never auto-PASS from `process.platform`.
- Private text never appears in the Epic 44 report; the report tracks
  counts and ratios only (`snippetsInReport` must be 0).
- Graph privacy assertion deferred to VRS-283 (Epic 44 records
  `graphInputsPresent=false`).
