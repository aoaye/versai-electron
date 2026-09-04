# VRS-268 Log — Select the cross-service indexing and retrieval profile

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)

### Blast radius

| Area                   | Files / modules                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Harness                | `scripts/archive-retrieval-benchmark/` — CLI, synthetic corpus, FTS / exact-matrix adapters, optional sqlite-vec/ANN stubs |
| Policy                 | `capability-policy.v1.json`, `thresholds.v1.json`, `EVALUATION.md`                                                         |
| Shared (optional thin) | Profile id enums / selected-profile record under `src/shared/serviceArchive/` or harness-only if no runtime consumer yet   |
| Tests                  | Unit tests for adapters + gate evaluate on synthetic                                                                       |
| Docs                   | Ticket/log/master decision table                                                                                           |

### Duplication check

- Reuse scripture retrieval exact cosine / in-memory matrix patterns (`src/shared/retrieval/`, `scripts/retrieval-benchmark/`).
- Mirror VRS-227 honesty: synthetic CI PASS; packaged/large/ANN soak = DEFER/BLOCKED until measured.
- No VRS-269 ingestion or VRS-270 ArchiveSearchService.

### Interface proposal

- Profiles: `fts_lexical`, `exact_bounded_matrix`, `sqlite_vector` (viable?), `sidecar_ann` (viable?)
- Selected default for small/medium: FTS + exact bounded matrix; semantic unavailable → lexical/structured fallback
- sqlite-vec / ANN: BLOCKED or DEFER unless harness proves packaging-safe win without new native Electron risk
- Canonical vectors remain rebuildable from text/model hashes; sidecar disposable with generation/checksum metadata (contract fields even if not persisted yet)

### Edge cases

- Unsupported native/runtime → honest fallback, never crash Live/renderer
- Unbounded whole-archive allocation forbidden on renderer/Live path (document + assert in harness policy)
- Corruption of accelerator must not lose archive SoT

### Test plan

- Synthetic small corpus: FTS vs exact matrix metrics deterministic
- Gate evaluate exit 0 with selected profiles PASS and ANN/sqlite-vec DEFER/BLOCKED as decided
- typecheck / lint / npm test

### Scope cuts

- Production ingest (VRS-269), hybrid search service (VRS-270), UI (VRS-271)
- Cloud vector services
- Fabricated packaged OS PASS

## Progress

- Design review recorded; ticket → In progress; implementation in one pass.
- Shipped harness + shared selected-profile record + gates; ticket → In review.

## Selected profile decision (2026-09-04)

| Profile                | Decision    | Approved sizes | Runtime / licence                                     |
| ---------------------- | ----------- | -------------- | ----------------------------------------------------- |
| `fts_lexical`          | **PASS**    | small, medium  | better-sqlite3 FTS5 (MIT) / SQLite public domain      |
| `exact_bounded_matrix` | **PASS**    | small, medium  | `exactCosineTopK` + hash-32 CI (in-tree); int8 matrix |
| `sqlite_vector`        | **BLOCKED** | —              | sqlite-vec **not present**; native packaging risk     |
| `sidecar_ann`          | **DEFER**   | —              | No ANN dep selected; unjustified while exact PASSes   |

**Default small/medium:** `fts_lexical` + `exact_bounded_matrix`  
**Semantic unavailable:** fall back to `fts_lexical`  
**Persistence:** vectors rebuildable from text + model hashes; accelerators disposable with `generation`, `checksum`, `modelId`, `dimension`, `quantization`, `builtAt`  
**Allocation:** `exactMatrixMaxRows = 5000`; forbid unbounded whole-archive load on renderer / Live  
**CI model pin:** `hash-32` @ 32-d int8 (`nodejs-tsx-offline`)

### Synthetic harness snapshot (linux)

| Profile              | Size   | Status      | R@1   | MRR   | p95 ms |
| -------------------- | ------ | ----------- | ----- | ----- | ------ |
| fts_lexical          | small  | ok          | 1.000 | 1.000 | ~0.7   |
| exact_bounded_matrix | small  | ok          | 0.882 | 0.941 | ~1.1   |
| sqlite_vector        | small  | UNAVAILABLE | —     | —     | —      |
| sidecar_ann          | small  | UNAVAILABLE | —     | —     | —      |
| fts_lexical          | medium | ok          | 1.000 | 1.000 | ~0.2   |
| exact_bounded_matrix | medium | ok          | 0.765 | 0.779 | ~2.0   |

Gate evaluate: `exitNonZero=false`; procedural packaged OS / large / ANN soak remain **DEFER**; `sqliteVecPackaging` **BLOCKED**.

## DEFER / BLOCKED items

- Packaged Windows / macOS / Linux archive-search checklist — DEFER (do not fabricate PASS).
- Large archive soak (`--include-large` or consented corpus) — DEFER.
- ANN packaging soak — DEFER until a candidate is justified.
- sqlite-vec packaging — BLOCKED (no dependency added).

## Implementation review (iteration 1)

**Bugbot** — CHANGES_REQUIRED → fixed:

- Exact-matrix adapter now filters the candidate set **before** `exactCosineTopK` (aligned with FTS SQL filters); corpus gold IDs respect the same filter; regression test added.

**Security review** — PASS (no medium+ findings). No new native ANN/sqlite-vec deps; no renderer/Live path; synthetic-only corpora; reports gitignored.

## Completion summary

Merged via [PR #185](https://github.com/aoaye/versai-electron/pull/185) (`cf7a5d1`). Selected default archive retrieval profile: FTS lexical + exact bounded matrix for small/medium; sqlite-vec BLOCKED; ANN DEFER. Bugbot filter-before-top-k fix included.
