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
